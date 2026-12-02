"""P45 real HTTP acceptance: fixed loopback server and fictitious CI database only."""
import concurrent.futures as futures
import json, os, ssl, time, uuid
from pathlib import Path
import httpx
import pyotp
from pymongo import MongoClient
assert os.environ["DB_NAME"] == "apollo_p40_browser_fictitious"
assert os.environ["MONGO_URL"].startswith("mongodb://127.0.0.1:")
db=MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
port = int(os.environ.get("APOLLO_LOAD_PORT", "8001"))
base = f"https://127.0.0.1:{port}"
tls=ssl.create_default_context(cafile="/tmp/apollo-p41-tls/apollo-local-ca.crt")
clients=[]
measurements=[]
def connect(name):
    c=httpx.Client(base_url=base,verify=tls,headers={"Origin":base},timeout=60)
    login = c.post("/api/auth/login", json={"username": name, "password": "P40-Fictitious-Password!"})
    login.raise_for_status()
    if login.json().get("mfa") == "enroll":
        enrollment = c.post("/api/auth/mfa/enrollment")
        enrollment.raise_for_status()
        c.post("/api/auth/mfa/confirm", json={"code": pyotp.TOTP(enrollment.json()["secret"]).now()}).raise_for_status()
    clients.append(c)
    return c
def call(c,path,payload=None):
    started=time.perf_counter()
    r=c.get("/api"+path) if payload is None else c.post("/api"+path,json=payload)
    measurements.append(time.perf_counter()-started)
    assert r.is_success,(r.status_code,r.text)
    return r.json()
prefix="p45-"+uuid.uuid4().hex
try:
    a,b,w=connect("p40caixa1"),connect("p40caixa2"),connect("p40garcom")
    with futures.ThreadPoolExecutor(2) as pool:
        ca,cb=list(pool.map(lambda row:call(*row),[(a,"/cash/open",{"opening_amount":100}),(b,"/cash/open",{"opening_amount":50})]))
    assert ca["id"]!=cb["id"]
    assert ca["opened_by_id"]=="p40caixa1" and cb["opened_by_id"]=="p40caixa2"
    before=db.ingredients.find_one({"id":"p40ing"})["stock"]
    identity=call(a,"/auth/sync-context")
    def sale(i):
        c=a if i%2==0 else b
        payload={"client_ref":prefix+"-sale-"+str(i//2)+"-"+str(i%2),
            "items":[{"product_id":"p40product","qty":1}],
            "payments":[{"method":"dinheiro","amount":8},{"method":"pix","amount":4,
                         "details":{"reference":prefix+"-sale-"+str(i//2)+"-"+str(i%2),"pix_received":True}}],
            "emit_invoice":False,"send_to_kitchen":False}
        result=call(c,"/pdv/sale",payload)
        assert result["order"]["change"]==2
        assert result["order"]["cash_session_id"]==(ca if i%2==0 else cb)["id"]
        replay=call(c,"/pdv/sale",payload)
        assert replay["order"]["id"]==result["order"]["id"]
        return result["order"]["id"]
    table=call(a,"/tables",{"number":9750})
    table=call(w,"/tables/"+table["id"]+"/open",{"people":2,"customer_name":"P45 ficticio"})
    def waiter():
        return call(w,"/tables/"+table["id"]+"/items",{"order_id":table["order_id"],
            "client_ref":prefix+"-waiter","items":[{"product_id":"p40product","qty":1}]})
    with futures.ThreadPoolExecutor(11) as pool:
        jobs=[pool.submit(sale,i) for i in range(10)]
        waiter_job=pool.submit(waiter)
        ids=[job.result() for job in jobs]
        waiter_job.result()
    assert len(set(ids))==10
    # Reconnection replay uses the same reference and cannot deduct stock twice.
    assert db.orders.count_documents({"client_ref":{"$regex":"^"+prefix+"-sale-"}})==10
    call(b,"/tables/"+table["id"]+"/pay",{"payments":[{"method":"credito","brand":"visa","amount":10}],"emit_invoice":False})
    for c,cash,supply,withdraw in [(a,ca,20,10),(b,cb,15,5)]:
        call(c,"/cash/movement",{"type":"suprimento","amount":supply,"note":"P45 ficticio","expected_session_id":cash["id"],"client_ref":prefix+"-"+cash["id"]+"-supply"})
        call(c,"/cash/movement",{"type":"sangria","amount":withdraw,"note":"P45 ficticio","expected_session_id":cash["id"],"client_ref":prefix+"-"+cash["id"]+"-withdraw"})
    cross=a.post("/api/cash/movement",json={"type":"suprimento","amount":1,"note":"P45 must reject","expected_session_id":cb["id"],"client_ref":prefix+"-cross"})
    assert cross.status_code==409,cross.text
    # Lost-response retry is accepted exactly once; altered replay is rejected.
    movement={"type":"suprimento","amount":20,"note":"P45 ficticio",
        "expected_session_id":ca["id"],"client_ref":prefix+"-"+ca["id"]+"-supply"}
    call(a,"/cash/movement",movement)
    changed=a.post("/api/cash/movement",json={**movement,"amount":21})
    assert changed.status_code==409,changed.text
    other=b.post("/api/pdv/sale",json={"client_ref":prefix+"-sale-0-0",
        "items":[{"product_id":"p40product","qty":1}],
        "payments":[{"method":"dinheiro","amount":8},{"method":"pix","amount":4,
                         "details":{"reference":prefix+"-sale-0-0","pix_received":True}}],
        "emit_invoice":False,"send_to_kitchen":False})
    assert other.status_code==403,other.text
    admin=connect("p40admin")
    customer=call(a,"/customers",{"name":"P45 cliente ficticio","credit_limit":100})
    call(admin,"/customers/"+customer["id"]+"/debts",{"amount":10,"reason":"P45 divida ficticia","client_ref":prefix+"-debt"})
    receipt={"amount":3,"method":"pix","client_ref":prefix+"-receive-a"}
    call(a,"/customers/"+customer["id"]+"/receive",receipt)
    call(a,"/customers/"+customer["id"]+"/receive",receipt)
    call(b,"/customers/"+customer["id"]+"/receive",{"amount":7,"method":"pix","client_ref":prefix+"-receive-b"})
    sa,sb=call(a,"/cash/current"),call(b,"/cash/current")
    assert sa["expected_cash"]==140 and sb["expected_cash"]==90,(sa,sb)
    assert sa["totals_by_method"]=={"dinheiro":30,"pix":23},sa
    assert sb["totals_by_method"]=={"dinheiro":30,"pix":27,"credito:visa":10},sb
    assert db.ingredients.find_one({"id":"p40ing"})["stock"]==before-11
    assert len(sa["movements"])==len(sb["movements"])==2
    closed_a=call(a,"/cash/close",{"counted_amount":140,"expected_session_id":ca["id"]})
    assert call(b,"/cash/current")["id"]==cb["id"]
    closed_b=call(b,"/cash/close",{"counted_amount":90,"expected_session_id":cb["id"]})
    assert closed_a["difference"]==closed_b["difference"]==0
    replay_after_close=call(a,"/cash/movement",movement)
    assert len(replay_after_close["movements"])==2
    ha,hb=call(a,"/cash/history"),call(b,"/cash/history")
    assert all(x["opened_by_id"]=="p40caixa1" for x in ha)
    assert all(x["opened_by_id"]=="p40caixa2" for x in hb)
    closed_refund=admin.post("/api/orders/"+ids[0]+"/cancel",json={"reason":"P45 must reject closed-shift refund"})
    assert closed_refund.status_code==409,closed_refund.text
    assert db.orders.find_one({"id":ids[0]})["status"]=="pago"
    # Devolutions from closed shifts use the receiving operator's active cash ledger.
    refund_cash=call(admin,"/cash/open",{"opening_amount":100})
    call(admin,"/orders/"+ids[0]+"/cancel",{"reason":"P45 devolucao de turno anterior"})
    historical=db.orders.find_one({"id":ids[1]})
    call(admin,"/orders/"+ids[1]+"/items/"+historical["items"][0]["id"]+"/refund",
        {"reason":"P45 estorno de item de turno anterior"})
    refund_summary=call(admin,"/cash/current")
    # Each R$10 receipt applied R$6 cash (R$8 tendered less R$2 change) and R$4 PIX.
    # Reversing two receipts withdraws R$12 from the drawer and reverses R$8 PIX.
    assert refund_summary["expected_cash"]==88,refund_summary
    assert refund_summary["totals_by_method"]=={"dinheiro":-12,"pix":-8},refund_summary
    assert len(refund_summary["refund_adjustments"])==2,refund_summary
    assert db.cash_sessions.find_one({"id":ca["id"]})["expected_cash"]==140
    assert db.cash_sessions.find_one({"id":cb["id"]})["expected_cash"]==90
    refund_closed=call(admin,"/cash/close",{"counted_amount":88,"expected_session_id":refund_cash["id"],
        "expected_financial_revision":refund_summary["financial_revision"]})
    assert refund_closed["difference"]==0
    # Refunding the last item reverses the net amounts applied by both methods.
    last_cash=call(a,"/cash/open",{"opening_amount":100})
    stale_payload={"client_ref":prefix+"-stale-shift","sync_context":identity,"expected_cash_session_id":ca["id"],
        "items":[{"product_id":"p40product","qty":1}],"payments":[{"method":"dinheiro","amount":10}],
        "emit_invoice":False,"send_to_kitchen":False}
    stale=a.post("/api/pdv/sale",json=stale_payload)
    assert stale.status_code==409,stale.text
    unbound={k:v for k,v in stale_payload.items() if k!="expected_cash_session_id"}
    unbound["client_ref"]=prefix+"-unbound-shift"
    unbound_response=a.post("/api/pdv/sale",json=unbound)
    assert unbound_response.status_code==422,unbound_response.text
    assert db.orders.count_documents({"client_ref":{"$in":[stale_payload["client_ref"],unbound["client_ref"]]}})==0
    last_sale=call(a,"/pdv/sale",{"client_ref":prefix+"-last-item","items":[{"product_id":"p40product","qty":1}],
        "payments":[{"method":"dinheiro","amount":8},{"method":"pix","amount":4,
                         "details":{"reference":prefix+"-last-item","pix_received":True}}],
        "emit_invoice":False,"send_to_kitchen":False})["order"]
    call(admin,"/orders/"+last_sale["id"]+"/items/"+last_sale["items"][0]["id"]+"/refund",
        {"reason":"P45 ultimo item de pagamento misto"})
    last_summary=call(a,"/cash/current")
    assert last_summary["expected_cash"]==100,last_summary
    assert last_summary["totals_by_method"]=={"dinheiro":0,"pix":0},last_summary
    last_closed=call(a,"/cash/close",{"counted_amount":100,"expected_session_id":last_cash["id"],
        "expected_financial_revision":last_summary["financial_revision"]})
    assert last_closed["difference"]==0
    # A new sale racing a reviewed closing is either rolled back or forces a recount.
    race_cash=call(a,"/cash/open",{"opening_amount":0})
    race_stock=db.ingredients.find_one({"id":"p40ing"})["stock"]
    race_payload={"client_ref":prefix+"-close-race","items":[{"product_id":"p40product","qty":1}],
        "payments":[{"method":"dinheiro","amount":10}],"emit_invoice":False,"send_to_kitchen":False}
    with futures.ThreadPoolExecutor(2) as pool:
        sale_future=pool.submit(a.post,"/api/pdv/sale",json=race_payload)
        close_future=pool.submit(a.post,"/api/cash/close",json={"counted_amount":0,
            "expected_session_id":race_cash["id"],"expected_financial_revision":0})
        race_sale,race_close=sale_future.result(),close_future.result()
    assert race_sale.status_code in (200,400),race_sale.text
    assert race_close.status_code in (200,409),race_close.text
    if race_sale.status_code==200:
        assert race_close.status_code==409,race_close.text
        reviewed=call(a,"/cash/current")
        race_closed=call(a,"/cash/close",{"counted_amount":10,"expected_session_id":race_cash["id"],
            "expected_financial_revision":reviewed["financial_revision"]})
        assert db.ingredients.find_one({"id":"p40ing"})["stock"]==race_stock-1
    else:
        assert race_close.status_code==200,race_close.text
        race_closed=race_close.json()
        assert db.ingredients.find_one({"id":"p40ing"})["stock"]==race_stock
        assert db.orders.count_documents({"client_ref":race_payload["client_ref"]})==0
    assert race_closed["difference"]==0
    exported=call(admin,"/backup")
    assert len(exported["data"]["cash_adjustments"])==2
    Path("evidence/p45-ledger-backup.json").write_text(json.dumps(exported,indent=2))
    latencies=sorted(measurements)
    result={"measured_http_requests":len(latencies),"http_p95_seconds":latencies[int(.95*(len(latencies)-1))],
        "unexpected_http_errors":0,"close_race":{"sale_status":race_sale.status_code,"close_status":race_close.status_code,
        "difference":race_closed["difference"]},"unique_sales":10,"sale_replays":10,"waiter_orders":1,"stock_delta":11,
        "cash_a":{"id":ca["id"],"expected":140,"difference":closed_a["difference"]},
        "cash_b":{"id":cb["id"],"expected":90,"difference":closed_b["difference"]},
        "stale_offline_shift_status":stale.status_code,"unbound_offline_shift_status":unbound_response.status_code,
        "closed_shift_refund_without_open_cash_status":closed_refund.status_code,
        "active_last_item_mixed_refund_difference":last_closed["difference"],"historical_refunds":2,"historical_refund_cash_difference":refund_closed["difference"],"cross_register_movement_status":cross.status_code,"changed_replay_status":changed.status_code,
        "cross_register_sale_replay_status":other.status_code,"fiado_receipts":2,"fiado_replays":1,"mode":"operator","physical_devices":False}
    Path("evidence/p45-two-cashiers.json").write_text(json.dumps(result,indent=2))
    print(json.dumps(result),flush=True)
finally:
    for c in clients:
        c.close()
