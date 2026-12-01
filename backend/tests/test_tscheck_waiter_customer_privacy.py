from contextlib import closing
from uuid import uuid4

from .conftest import seeded_operator_client


def test_waiter_can_find_customer_for_table_without_access_to_fiado():
    name = f"Cliente fictício {uuid4().hex}"
    with closing(seeded_operator_client("p40caixa1")) as cashier:
        created = cashier.post("/customers", json={"name": name, "credit_limit": 150})
        assert created.status_code == 200
        customer_id = created.json()["id"]
        try:
            with closing(seeded_operator_client("p40garcom")) as waiter:
                assert waiter.get("/customers").status_code == 403
                assert waiter.get(f"/customers/{customer_id}/moves").status_code == 403
                found = waiter.get("/tables/customer-search", params={"q": name})
                assert found.status_code == 200
                assert found.json() == [{"id": customer_id, "name": name}]
        finally:
            assert cashier.delete(f"/customers/{customer_id}").status_code == 200
