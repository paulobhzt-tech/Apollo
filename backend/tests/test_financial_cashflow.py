"""Operational cashflow calculations are deterministic and exclude fiado from cash sales."""
from datetime import datetime, timezone
from routers.reports import summarize_cashflow


def test_cashflow_groups_entries_and_outflows_without_fiado():
    orders = [{"paid_at": datetime(2026, 11, 5, 15, tzinfo=timezone.utc),
               "payments": [{"method": "pix", "amount": 80}, {"method": "fiado", "amount": 20}]}]
    bills = [{"kind": "receber", "paid_date": "2026-11-05", "paid_amount": 30},
             {"kind": "pagar", "paid_date": "2026-11-05", "paid_amount": 15}]
    expenses = [{"date": "2026-11-05", "amount": 10}]
    result = summarize_cashflow(orders, bills, expenses, "2026-11-01", "2026-11-30")
    assert result["totals"] == {"sales": 80, "receivables": 30, "payables": 15, "expenses": 10, "balance": 85}
    assert len(result["days"]) == 1


def test_cashflow_ignores_movements_outside_period_and_empty_dates():
    orders = [{"paid_at": datetime(2026, 10, 31, 12, tzinfo=timezone.utc),
               "payments": [{"method": "dinheiro", "amount": 40}]}]
    bills = [{"kind": "pagar", "paid_date": None, "paid_amount": 9}]
    expenses = [{"date": "2026-12-01", "amount": 20}]
    result = summarize_cashflow(orders, bills, expenses, "2026-11-01", "2026-11-30")
    assert result["days"] == []
    assert result["totals"]["balance"] == 0


def test_cashflow_does_not_mutate_input():
    expenses = [{"date": "2026-11-05", "amount": 1.235}]
    result = summarize_cashflow([], [], expenses, "2026-11-01", "2026-11-30")
    assert result["totals"]["expenses"] == 1.24
    assert expenses[0]["amount"] == 1.235


def test_menu_abc_exact_boundaries_and_zero():
    from routers.reports import revenue_abc
    rows = [{"product_id": k, "name": k, "revenue": v}
            for k, v in [("a", 80), ("b", 15), ("c", 5), ("d", 0)]]
    result = revenue_abc(rows)
    assert [result[k]["abc_class"] for k in ("a", "b", "c", "d")] == ["A", "B", "C", None]
    assert result["b"]["cumulative_revenue_pct"] == 95
    assert result["c"]["cumulative_revenue_pct"] == 100
    assert result["d"]["revenue_share_pct"] == 0


def test_menu_abc_crossing_threshold_and_stable_ties():
    from routers.reports import revenue_abc
    rows = [{"product_id": k, "name": "Produto", "revenue": v}
            for k, v in [("z", 5), ("b", 10), ("a", 10), ("main", 75)]]
    result = revenue_abc(rows)
    assert result["main"]["abc_class"] == "A"
    assert result["a"]["abc_class"] == "A"
    assert result["a"]["revenue_rank"] == 2
    assert result["b"]["abc_class"] == "B"
    assert result["z"]["abc_class"] == "C"
    assert result == revenue_abc(list(reversed(rows)))


def test_menu_abc_empty_and_negative_revenue():
    from routers.reports import revenue_abc
    assert revenue_abc([]) == {}
    result = revenue_abc([{"product_id": "negative", "name": "Teste", "revenue": -1}])
    assert result["negative"]["abc_class"] is None
    assert result["negative"]["cumulative_revenue_pct"] is None


def test_paid_report_rejects_overflow_instead_of_truncation(monkeypatch):
    import asyncio
    from types import SimpleNamespace
    from unittest.mock import Mock, AsyncMock
    import pytest
    from fastapi import HTTPException
    from routers import reports
    start = datetime(2026, 11, 1, tzinfo=timezone.utc)
    end = datetime(2026, 12, 1, tzinfo=timezone.utc)
    rows = [{"id": str(i)} for i in range(4)]
    cursor = Mock()
    cursor.limit.return_value = cursor
    cursor.to_list = AsyncMock(return_value=rows)
    find = Mock(return_value=cursor)
    monkeypatch.setattr(reports, "db", SimpleNamespace(orders=SimpleNamespace(find=find)))
    monkeypatch.setattr(reports, "REPORT_ORDER_LIMIT", 3)
    with pytest.raises(HTTPException) as error:
        asyncio.run(reports.paid_between(start, end))
    assert error.value.status_code == 422
    cursor.limit.assert_called_once_with(4)
    cursor.to_list.assert_awaited_once_with(4)
    find.assert_called_once_with({"status": "pago", "paid_at": {"$gte": start, "$lt": end}}, {"_id": 0})
    cursor.to_list.return_value = rows[:3]
    assert asyncio.run(reports.paid_between(start, end)) == rows[:3]


def test_paid_item_stream_projects_items_and_closes_cursor(monkeypatch):
    import asyncio
    from types import SimpleNamespace
    from unittest.mock import Mock, AsyncMock
    from routers import reports
    start = datetime(2026, 11, 1, tzinfo=timezone.utc)
    end = datetime(2026, 12, 1, tzinfo=timezone.utc)
    rows = [{"items": [{"qty": i}]} for i in range(257)]
    class Cursor:
        def __init__(self):
            self.batch_size = Mock(return_value=self)
            self.close = AsyncMock()
        async def __aiter__(self):
            for row in rows:
                yield row
    cursor = Cursor()
    find = Mock(return_value=cursor)
    monkeypatch.setattr(reports, "db", SimpleNamespace(orders=SimpleNamespace(find=find)))
    async def collect():
        return [row async for row in reports.iter_paid_items(start, end)]
    assert asyncio.run(collect()) == rows
    find.assert_called_once_with({"status": "pago", "paid_at": {"$gte": start, "$lt": end}}, {"_id": 0, "items": 1})
    cursor.batch_size.assert_called_once_with(128)
    cursor.close.assert_awaited_once()
