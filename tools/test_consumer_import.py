"""Synthetic fixtures only. No customer data or Consumer backups in Git."""
import copy
import hashlib
import json
import os
import tempfile
import unittest
import zipfile
from pathlib import Path
from uuid import uuid4

import consumer_import as importer


def fixture():
    def product(key):
        return dict(source_id=key, name=f"Produto fictício {key}", category_source_id=1, active=key == 1,
                    price_brl="12.5000", cost_brl="3.2500", unit="l" if key == 2 else "un",
                    production_source_id=1 if key == 1 else None, source_kitchen_flag="S" if key == 1 else "N",
                    source_channels=dict(desktop=True, mobile=True, digital_menu=False),
                    barcode=None, custom_code=None, photo_candidate=None,
                    source_legacy_price_brl="0.0000", source_stock=dict(balance="-999"))
    return dict(format="consumer_catalog_staging_v1", source_sha256="a"*64, source_photos_sha256="b"*64,
                categories=[dict(source_id=1, name="Categoria fictícia")],
                production_sectors=[dict(source_id=1, name="Setor fictício")],
                products=[product(1), product(2)])


class Planning(unittest.TestCase):
    def test_mapping_and_determinism(self):
        source = fixture()
        wrapper = importer.build_plan(source, "teste")
        self.assertEqual(wrapper, importer.build_plan(source, "teste"))
        plan = importer.verify_plan(wrapper)
        p, q = plan["documents"]["products"]
        self.assertEqual((p["price"], p["cost_price"], p["code"]), (12.5, 3.25, "CONSUMER-1"))
        self.assertEqual(q["sale_unit"], "L")
        self.assertFalse(q["active"])
        self.assertEqual(p["station"], plan["documents"]["environments"][0]["key"])
        self.assertFalse(plan["documents"]["environments"][0]["auto_print"])
        self.assertTrue(p["print_ticket"])
        self.assertFalse(q["print_ticket"])
        self.assertEqual(p["channels"], ["caixa", "comanda"])
        self.assertIsNone(p["stock_ingredient_id"])
        self.assertEqual(p["recipe"], [])
        self.assertNotIn("source_stock", p)
        self.assertEqual(p["category_id"], plan["documents"]["categories"][0]["id"])

    def test_rehashed_manifest_rejects_unauthorized_fields_and_invalid_values(self):
        cases = [
            ("products", "stock", 99),
            ("products", "recipe", [{"ingredient_id": "fictitious", "qty": 1}]),
            ("products", "stock_ingredient_id", "fictitious"),
            ("products", "category_id", "missing"),
            ("products", "station", "missing"),
            ("products", "price", 0),
            ("products", "cost_price", 1.001),
            ("products", "active", 1),
            ("products", "channels", ["unknown"]),
            ("products", "image", "data:image/png;base64,YWJj"),
            ("environments", "auto_print", True),
            ("categories", "station", "unauthorized"),
        ]
        for collection, field, value in cases:
            with self.subTest(collection=collection, field=field):
                wrapper = importer.build_plan(fixture(), "teste")
                wrapper["plan"]["documents"][collection][0][field] = value
                wrapper["sha256"] = importer.digest(wrapper["plan"])
                with self.assertRaises(ValueError):
                    importer.verify_plan(wrapper)

    def test_rehashed_manifest_rejects_duplicate_product_identity(self):
        wrapper = importer.build_plan(fixture(), "teste")
        products = wrapper["plan"]["documents"]["products"]
        products[1]["barcode"] = products[0]["code"]
        wrapper["sha256"] = importer.digest(wrapper["plan"])
        with self.assertRaises(ValueError):
            importer.verify_plan(wrapper)

    def test_invalid_catalog(self):
        for field, value in (("price_brl", "0.0000"), ("price_brl", "1.0001"), ("cost_brl", "-1"),
                             ("price_brl", "NaN"), ("category_source_id", 999),
                             ("production_source_id", None), ("unit", "cx"), ("active", 1)):
            source = fixture()
            source["products"][0][field] = value
            with self.subTest(field=field, value=value), self.assertRaises(ValueError):
                importer.build_plan(source, "teste")
        source = fixture()
        source["products"][1]["name"] = source["products"][0]["name"].upper()
        with self.assertRaises(ValueError):
            importer.build_plan(source, "teste")
        source = fixture()
        source["products"][1]["custom_code"] = "consumer-1"
        with self.assertRaises(ValueError):
            importer.build_plan(source, "teste")

    def test_photo_and_hash(self):
        # Minimal real PNG, synthetic pixel, not a customer photo.
        import base64
        pixel = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jP8sAAAAASUVORK5CYII=")
        with tempfile.TemporaryDirectory() as directory:
            archive = Path(directory) / "photos.zip"
            with zipfile.ZipFile(archive, "w") as z:
                z.writestr("1.png", pixel)
            source = fixture()
            source["products"][0]["photo_candidate"] = "1.png"
            source["source_photos_sha256"] = importer.file_hash(archive)
            plan = importer.build_plan(source, "teste", archive)["plan"]
            self.assertTrue(plan["documents"]["products"][0]["image"].startswith("data:image/png;base64,"))
            source["source_photos_sha256"] = "c"*64
            with self.assertRaises(ValueError):
                importer.build_plan(source, "teste", archive)
            source["source_photos_sha256"] = importer.file_hash(archive)
            source["products"][0]["photo_candidate"] = "../1.png"
            with self.assertRaises(ValueError):
                importer.build_plan(source, "teste", archive)

    def test_conflicts_and_rollback(self):
        wrapper = importer.build_plan(fixture(), "teste")
        plan = importer.verify_plan(wrapper)
        empty = {k: [] for k in importer.COLLECTIONS}
        changes, skipped = importer.compare(plan, empty)
        self.assertEqual(len(changes["products"]), 2)
        self.assertEqual(sum(skipped.values()), 0)
        changes, skipped = importer.compare(plan, plan["documents"])
        self.assertEqual(sum(map(len, changes.values())), 0)
        self.assertEqual(skipped["products"], 2)
        created = {k: [d["id"] for d in plan["documents"][k]] for k in importer.COLLECTIONS}
        self.assertEqual(importer.rollback_check(plan, plan["documents"], created), created)
        existing = copy.deepcopy(plan["documents"])
        existing["products"][0]["price"] += 1
        with self.assertRaises(ValueError):
            importer.compare(plan, existing)
        with self.assertRaises(ValueError):
            importer.rollback_check(plan, existing, created)
        wrapper["plan"]["documents"]["products"][0]["price"] += 1
        with self.assertRaises(ValueError):
            importer.verify_plan(wrapper)

    def test_refuse_production_target_before_connecting(self):
        with self.assertRaises(ValueError):
            importer.lab_database(27017, "apollo_gestao")


@unittest.skipUnless(os.environ.get("APOLLO_CONSUMER_TEST_PORT"), "Requires disposable local replica set")
class MongoIntegration(unittest.TestCase):
    def setUp(self):
        from pymongo import MongoClient
        self.port = int(os.environ["APOLLO_CONSUMER_TEST_PORT"])
        self.name = "apollo_consumer_lab_" + uuid4().hex
        self.client = MongoClient(f"mongodb://127.0.0.1:{self.port}/?directConnection=true")
        self.db = self.client[self.name]
        self.wrapper = importer.build_plan(fixture(), "teste")

    def tearDown(self):
        self.client.drop_database(self.name)
        self.client.close()

    def run_action(self, action):
        return importer.execute_lab(self.wrapper, self.port, self.name, action)

    def test_apply_replay_and_rollback(self):
        self.assertEqual(self.run_action("apply")["created"]["products"], 2)
        self.assertEqual(self.run_action("apply")["skipped"]["products"], 2)
        self.assertEqual(self.db.products.count_documents({}), 2)
        self.assertEqual(self.run_action("rollback")["removed"]["products"], 2)
        for name in importer.COLLECTIONS:
            self.assertEqual(self.db[name].count_documents({}), 0)

    def test_atomic_failure_and_modified_record(self):
        from pymongo.errors import BulkWriteError
        self.db.products.create_index("price", unique=True)
        with self.assertRaises(BulkWriteError) as failure:
            self.run_action("apply")
        self.assertEqual(failure.exception.details["writeErrors"][0]["code"], 11000)
        for name in importer.COLLECTIONS:
            self.assertEqual(self.db[name].count_documents({}), 0)
        self.db.products.drop_index("price_1")
        self.run_action("apply")
        self.db.products.update_one({}, {"$set": {"price": 99}})
        with self.assertRaises(ValueError):
            self.run_action("rollback")
        self.assertEqual(self.db.products.count_documents({}), 2)

    def test_non_catalog_database_refused(self):
        self.db.orders.insert_one({"fictitious": True})
        with self.assertRaises(ValueError):
            self.run_action("apply")
        self.assertEqual(self.db.orders.count_documents({}), 1)
        self.assertEqual(self.db.products.count_documents({}), 0)


if __name__ == "__main__":
    unittest.main()
