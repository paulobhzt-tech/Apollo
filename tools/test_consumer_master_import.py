import copy
import os
import unittest
from uuid import uuid4
from consumer_master_import import plan, execute, COLLECTIONS

def fixture():
    return {"format":"apollo_consumer_master_review_v1","collections":{
        "contacts":[{"source_id":1,"nome":"Cliente ficticio","tipo":"CF","datadelete":"","foneprincipal":"","email":"","balance":999}],
        "suppliers":[{"source_id":1,"nome":"Fornecedor ficticio","datadelete":""}],
        "payment_methods":[{"source_id":1,"descricao":"Metodo ficticio","ativo":"1","datadelete":""}],
        "account_categories":[{"source_id":1,"descricao":"Despesa ficticia","tipo":"P","excluidaem":""}]
    }}
def approvals():
    return {k:[1] for k in fixture()["collections"]}

class Planning(unittest.TestCase):
    def test_deterministic_and_safe_defaults(self):
        p=plan(fixture(),approvals(),"test")
        self.assertEqual(p,plan(fixture(),approvals(),"test"))
        d=p["plan"]["documents"]
        self.assertEqual(d["fiado_customers"][0]["balance"],0)
        self.assertFalse(d["payment_methods"][0]["active"])
        self.assertEqual(d["account_categories"][0]["kind"],"pagar")
    def test_invalid_selection(self):
        for key,value in [("tipo","AA"),("datadelete","2026-01-01")]:
            s=fixture()
            s["collections"]["contacts"][0][key]=value
            with self.assertRaises(ValueError): plan(s,approvals(),"test")
        a=approvals()
        a["contacts"]=[1,1]
        with self.assertRaises(ValueError): plan(fixture(),a,"test")
    def test_refuse_operational_target(self):
        with self.assertRaises(ValueError): execute(plan(fixture(),approvals(),"test"),27017,"apollo_gestao","apply")

@unittest.skipUnless(os.getenv("APOLLO_CONSUMER_TEST_PORT"),"Disposable replica required")
class Mongo(unittest.TestCase):
    def setUp(self):
        from pymongo import MongoClient
        self.port=int(os.environ["APOLLO_CONSUMER_TEST_PORT"])
        self.name="apollo_consumer_master_lab_"+uuid4().hex
        self.client=MongoClient(f"mongodb://127.0.0.1:{self.port}/?directConnection=true")
        self.db=self.client[self.name]
        self.wrapper=plan(fixture(),approvals(),"test")
    def tearDown(self):
        self.client.drop_database(self.name)
        self.client.close()
    def action(self,a):
        return execute(self.wrapper,self.port,self.name,a)
    def test_apply_replay_rollback(self):
        self.assertEqual(sum(self.action("apply")["created"].values()),4)
        self.assertEqual(sum(self.action("apply")["created"].values()),0)
        self.assertEqual(sum(self.action("rollback")["removed"].values()),4)
        self.assertTrue(all(self.db[k].count_documents({})==0 for k in COLLECTIONS))
    def test_atomic_conflict(self):
        self.db.account_categories.insert_one({"id":"existing","name":"Despesa ficticia","kind":"pagar"})
        with self.assertRaises(ValueError): self.action("apply")
        self.assertEqual(self.db.account_categories.count_documents({}),1)
        self.assertTrue(all(self.db[k].count_documents({})==0 for k in COLLECTIONS if k!="account_categories"))
    def test_modified_record_refuses_rollback(self):
        self.action("apply")
        self.db.account_categories.update_one({},{"$set":{"name":"Alterado"}})
        with self.assertRaises(ValueError): self.action("rollback")
        self.assertTrue(all(self.db[k].count_documents({})==1 for k in COLLECTIONS))
    def test_operational_collection_refused(self):
        self.db.orders.insert_one({"synthetic":True})
        with self.assertRaises(ValueError): self.action("apply")
        self.assertEqual(self.db.orders.count_documents({}),1)

if __name__=="__main__":
    unittest.main()
