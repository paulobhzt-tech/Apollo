"""P45: 50 authenticated HTTP sessions, 30s sustained reads and 50 concurrent financial requests.
Only the fixed fictitious CI database and loopback TLS server are allowed.
"""
import concurrent.futures as futures
import json, os, re, ssl, time
from pathlib import Path
import httpx
import pyotp
from pymongo import MongoClient

database_name = os.environ["DB_NAME"]
assert database_name == "apollo_p40_browser_fictitious" or re.fullmatch(
    r"apollo_p40_browser_load_p6414_[a-z0-9]+", database_name
)
assert os.environ["MONGO_URL"].startswith("mongodb://127.0.0.1:")
read_sessions = int(os.environ.get("APOLLO_LOAD_MAX_SESSIONS", "50"))
if read_sessions not in (50, 100):
    raise SystemExit("APOLLO_LOAD_MAX_SESSIONS deve ser 50 ou 100 em laboratório.")
port = int(os.environ.get("APOLLO_LOAD_PORT", "8001"))
base = f"https://127.0.0.1:{port}"
db=MongoClient(os.environ["MONGO_URL"])[database_name]
template=db.employees.find_one({"id":"p40admin"})
assert template and template["username"]=="p40admin"
for i in range(read_sessions):
    user={k:v for k,v in template.items() if k not in {"_id", "mfa"}}
    user.update(id=f"p43load{i}",username=f"p43load{i}",name=f"Fictitious load {i}")
    db.employees.insert_one(user)
tls=ssl.create_default_context(cafile=os.environ.get("APOLLO_TEST_CA_PATH", "/tmp/apollo-p41-tls/apollo-local-ca.crt"))
def connect(i):
    client=httpx.Client(base_url=base,verify=tls,headers={"Origin":base},timeout=30)
    r=client.post("/api/auth/login",json={"username":f"p43load{i}","password":"P40-Fictitious-Password!"})
    r.raise_for_status()
    if r.json().get("mfa") == "enroll":
        enrollment = client.post("/api/auth/mfa/enrollment")
        enrollment.raise_for_status()
        client.post("/api/auth/mfa/confirm", json={
            "code": pyotp.TOTP(enrollment.json()["secret"]).now()}).raise_for_status()
    return client
def post(c,path,data):
    r=c.post("/api"+path,json=data)
    assert r.is_success, (r.status_code, r.text)
    return r.json()
clients=[]
sale_latencies=[]
try:
    with futures.ThreadPoolExecutor(max_workers=10) as pool:
        clients=list(pool.map(connect,range(read_sessions)))
    cash=post(clients[0],"/cash/open",{"opening_amount":0,"note":"P43 50-session fictitious load"})
    durability_seconds = int(os.environ.get("APOLLO_LOAD_DURABILITY_SECONDS", "0"))
    phases = [(count, 30) for count in (10, 30, 50)]
    if read_sessions == 100:
        phases.append((100, 30))
    if durability_seconds:
        assert durability_seconds >= 3600
        phases.append((50, durability_seconds))
    thresholds_failed = []
    for session_count, duration in phases:
        heartbeat_samples = []
        started = time.monotonic()
        deadline = started + duration
        def reader(i):
            durations=[]
            failures=[]
            while time.monotonic()<deadline:
                start=time.monotonic()
                try:
                    heartbeat = bool(durability_seconds and duration == durability_seconds and len(durations) % 300 == 0)
                    if heartbeat:
                        r = clients[i].post("/api/smart-sync/heartbeat", json={})
                        heartbeat_samples.append(time.monotonic() - start)
                    else:
                        r=clients[i].get("/api/tables" if len(durations)%2 else "/api/products")
                    r.raise_for_status()
                except Exception as exc:
                    failures.append((type(exc).__name__, str(exc)))
                durations.append(time.monotonic()-start)
                time.sleep(.1)
            return durations,failures
        with futures.ThreadPoolExecutor(max_workers=session_count) as pool:
            results=list(pool.map(reader,range(session_count)))
        durations=sorted(x for times,_ in results for x in times)
        failures = [failure for _, errors in results for failure in errors]
        disconnects = {"ConnectError", "ReadError", "WriteError", "RemoteProtocolError"}
        errors = [message for _, message in failures]
        read={"sessions":session_count,"duration_seconds":duration,"requests":len(durations),
              "throughput_rps":len(durations)/(time.monotonic()-started), "p50_seconds":durations[int(.50*(len(durations)-1))], "p99_seconds":durations[int(.99*(len(durations)-1))],
              "p95_seconds":durations[int(.95*(len(durations)-1))],"max_seconds":max(durations),"errors":errors,
              "error_rate":len(errors)/len(durations),
              "disconnects":sum(kind in disconnects for kind, _ in failures)}
        label = f"p6413-durability-{session_count}" if duration > 30 else f"p44-sustained-{session_count}"
        if heartbeat_samples:
            heartbeat_samples.sort()
            read["heartbeat_samples"] = len(heartbeat_samples)
            read["heartbeat_p95_seconds"] = heartbeat_samples[int(.95 * (len(heartbeat_samples) - 1))]
        Path(f"evidence/{label}.json").write_text(json.dumps(read,indent=2))
        print(json.dumps(read),flush=True)
        if errors or read["p95_seconds"] > 1:
            thresholds_failed.append(label)
    stock=db.ingredients.find_one({"id":"p40ing"})["stock"]
    def sale(i):
        payload={"client_ref":f"p43-financial-{i//2}","items":[{"product_id":"p40product","qty":1}],
                 "payments":[{"method":"dinheiro","amount":5},{"method":"pix","amount":5,
                              "details":{"reference":f"p43-financial-{i//2}","pix_received":True}}],
                 "emit_invoice":False,"send_to_kitchen":False}
        started=time.monotonic()
        order_id=post(clients[0],"/pdv/sale",payload)["order"]["id"]
        sale_latencies.append(time.monotonic()-started)
        return order_id
    # Distinct connections with the SAME authenticated operator: duplicate pairs must
    # return the same sale. A shared Client is thread safe and its pool has 100 slots.
    with futures.ThreadPoolExecutor(max_workers=50) as pool:
        orders=list(pool.map(sale,range(50)))
    assert len(set(orders))==25,orders
    for i in range(25):
        assert orders[2*i]==orders[2*i+1]
        assert db.orders.count_documents({"client_ref":f"p43-financial-{i}"})==1
    after=db.ingredients.find_one({"id":"p40ing"})["stock"]
    assert after==stock-25,(stock,after)
    summary=clients[0].get("/api/cash/current").json()
    assert summary["expected_cash"]==125,summary
    closed=post(clients[0],"/cash/close",{"expected_session_id":cash["id"],"counted_amount":125,"note":"P43 financial reconciliation"})
    assert closed["difference"]==0,closed
    sale_latencies.sort()
    financial_p95 = sale_latencies[int(.95*(len(sale_latencies)-1))]
    result={"financial_p95_seconds":financial_p95,
            "financial_p50_seconds":sale_latencies[int(.50*(len(sale_latencies)-1))],
            "financial_p99_seconds":sale_latencies[int(.99*(len(sale_latencies)-1))],
            "replays":len(orders)-len(set(orders)),
            "financial_http_errors":0,"concurrent_requests":50,"unique_sales":25,"stock_before":stock,"stock_after":after,
            "cash_expected":125,"cash_difference":closed["difference"],"order_ids":orders}
    Path("evidence/p43-financial-load.json").write_text(json.dumps(result,indent=2))
    print(json.dumps(result),flush=True)
    assert financial_p95 <= 2, financial_p95
    assert not thresholds_failed, f"Fases acima do limite ou com erros: {thresholds_failed}"
finally:
    if clients:
        r=clients[0].get("/api/cash/current")
        cash=r.json() if r.is_success else None
        if cash and cash.get("id"):
            post(clients[0],"/cash/close",{"expected_session_id":cash["id"],
                "counted_amount":cash["expected_cash"],"note":"P43 disposable load cleanup"})
    for client in clients: client.close()