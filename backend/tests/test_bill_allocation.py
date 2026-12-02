import pytest

from lib.bill_allocation import allocate_cents


@pytest.mark.parametrize(("total", "mode", "values", "shares"), [
    (10000, "equal", [0, 0, 0], [3334, 3333, 3333]),
    (2800, "equal", [0, 0, 0, 0], [700, 700, 700, 700]),
    (10001, "percentage", [3333, 3333, 3334], [3333, 3333, 3335]),
    (2800, "amount", [650, 2150], [650, 2150]),
])
def test_allocation_reconciles_to_cent(total, mode, values, shares):
    assert allocate_cents(total, mode, values) == shares
    assert sum(shares) == total


@pytest.mark.parametrize(("total", "mode", "values"), [
    (1, "equal", [0, 0]),
    (100, "percentage", [4000, 5000]),
    (100, "percentage", [-10, 10010]),
    (100, "amount", [40, 59]),
])
def test_allocation_rejects_invalid_values(total, mode, values):
    with pytest.raises(ValueError):
        allocate_cents(total, mode, values)
