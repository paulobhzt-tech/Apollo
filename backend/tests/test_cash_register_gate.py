"""Verify admission control without replacing transactional integration tests."""
import asyncio
import pytest
from lib.cash_register_gate import cash_register_gate, _locks

@pytest.mark.asyncio
async def test_same_operator_waits_while_other_operator_proceeds(monkeypatch):
    monkeypatch.setenv("APOLLO_CASH_MODE", "operator")
    entered = asyncio.Event()
    release = asyncio.Event()
    second_entered = asyncio.Event()
    async def first():
        async with cash_register_gate("cashier-a"):
            entered.set()
            await release.wait()
    async def second():
        await entered.wait()
        async with cash_register_gate("cashier-a"):
            second_entered.set()
    first_task = asyncio.create_task(first())
    second_task = asyncio.create_task(second())
    await entered.wait()
    try:
        async with asyncio.timeout(1):
            async with cash_register_gate("cashier-b"):
                assert not second_entered.is_set()
    finally:
        release.set()
        await asyncio.gather(first_task, second_task)
    assert second_entered.is_set()
    assert "cashier-a" not in _locks and "cashier-b" not in _locks

@pytest.mark.asyncio
async def test_cancelled_waiter_does_not_block_following_receipt():
    async with cash_register_gate("cancelled-cashier"):
        async def wait():
            async with cash_register_gate("cancelled-cashier"):
                raise AssertionError("cancelled waiter entered")
        task = asyncio.create_task(wait())
        await asyncio.sleep(0)
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
    async with asyncio.timeout(1):
        async with cash_register_gate("cancelled-cashier"):
            pass


@pytest.mark.asyncio
async def test_shared_register_serializes_different_operators(monkeypatch):
    monkeypatch.setenv("APOLLO_CASH_MODE", "shared")
    waiting = asyncio.Event()

    async def second():
        waiting.set()
        async with cash_register_gate("cashier-b"):
            return "entered"

    async with cash_register_gate("cashier-a"):
        task = asyncio.create_task(second())
        await waiting.wait()
        assert not task.done()
    assert await asyncio.wait_for(task, timeout=1) == "entered"
