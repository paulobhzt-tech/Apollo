"""Private historical reconciliation. No database connections or operational postings."""
import argparse
import json
from datetime import date
from pathlib import Path
from consumer_import import require, digest, read_json, write_new

def cents(value):
    require(type(value) is int and 0 <= value <= 9999999999, "Valor em centavos inválido")
    return value

def preview(source):
    require(source.get("format") == "consumer_history_staging_v1", "Formato inválido")
    orders, payments = source["orders"], source["payments"]
    require(isinstance(orders,list) and isinstance(payments,list), "Listas inválidas")
    require(len(orders)<=100000 and len(payments)<=200000, "Limite excedido")
    indexed, paid, seen = {}, {}, set()
    for row in orders:
        key = row["source_id"]
        require(type(key) is int and key>0 and key not in indexed, "Pedido duplicado ou inválido")
        day = row["day"]
        require(isinstance(day,str) and date.fromisoformat(day).isoformat()==day, "Data inválida")
        require(row["status"] in ("paid","cancelled","open"), "Status não mapeado")
        indexed[key] = {"day":day,"status":row["status"],"total_cents":cents(row["total_cents"])}
        paid[key]=0
    for row in payments:
        key, order = row["source_id"], row["order_source_id"]
        require(type(key) is int and key>0 and key not in seen, "Pagamento duplicado ou inválido")
        require(type(order) is int and order in indexed, "Pagamento sem pedido")
        seen.add(key)
        require(row["status"] in ("received","reversed"), "Status de pagamento não mapeado")
        amount=cents(row["amount_cents"])
        if row["status"]=="received":
            paid[order]+=amount
    days, issues = {}, []
    for key,row in sorted(indexed.items()):
        bucket=days.setdefault(row["day"],{"paid_orders":0,"sales_cents":0,"received_cents":0})
        bucket["received_cents"]+=paid[key]
        if row["status"]=="paid":
            bucket["paid_orders"]+=1
            bucket["sales_cents"]+=row["total_cents"]
            if paid[key]!=row["total_cents"]:
                issues.append({"source_id":key,"code":"PAYMENT_MISMATCH"})
        elif paid[key]:
            issues.append({"source_id":key,"code":"NON_PAID_ORDER_WITH_RECEIPT"})
    body={"format":"apollo_consumer_history_review_v1","source_sha256":digest(source),
          "days":dict(sorted(days.items())),"issues":issues,
          "status":"REVIEW_REQUIRED" if issues else "RECONCILED",
          "orders":len(orders),"payments":len(payments),"operational_postings":0}
    return {"plan":body,"sha256":digest(body)}

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--source",required=True)
    p.add_argument("--output",required=True)
    a=p.parse_args()
    out=Path(a.output).resolve()
    require(not any((parent/".git").exists() for parent in out.parents),"Saída privada fora do Git")
    result=preview(read_json(a.source))
    write_new(out,result)
    print(json.dumps({"sha256":result["sha256"],"status":result["plan"]["status"],
                      "issues":len(result["plan"]["issues"])}))
if __name__=="__main__":
    main()
