import unittest
from consumer_history_import import preview

def fixture():
    return {"format":"consumer_history_staging_v1",
            "orders":[{"source_id":1,"day":"2026-01-01","status":"paid","total_cents":1250}],
            "payments":[{"source_id":1,"order_source_id":1,"status":"received","amount_cents":1250}]}

class HistoryTests(unittest.TestCase):
    def test_exact_reconciliation(self):
        s=fixture()
        r=preview(s)
        self.assertEqual(r,preview(s))
        self.assertEqual(r["plan"]["status"],"RECONCILED")
        self.assertEqual(r["plan"]["operational_postings"],0)
        self.assertEqual(r["plan"]["days"]["2026-01-01"]["sales_cents"],1250)
    def test_mismatch(self):
        s=fixture()
        s["payments"][0]["amount_cents"]=1249
        self.assertEqual(preview(s)["plan"]["issues"],[{"source_id":1,"code":"PAYMENT_MISMATCH"}])
    def test_duplicate(self):
        s=fixture()
        s["payments"].append(dict(s["payments"][0]))
        with self.assertRaises(ValueError): preview(s)
    def test_orphan(self):
        s=fixture()
        s["payments"][0]["order_source_id"]=9
        with self.assertRaises(ValueError): preview(s)
    def test_cancelled_with_receipt(self):
        s=fixture()
        s["orders"][0]["status"]="cancelled"
        self.assertEqual(preview(s)["plan"]["issues"][0]["code"],"NON_PAID_ORDER_WITH_RECEIPT")
    def test_fractional_cents(self):
        s=fixture()
        s["payments"][0]["amount_cents"]=12.5
        with self.assertRaises(ValueError): preview(s)
