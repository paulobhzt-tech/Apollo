"""Process-local admission control; MongoDB transactions remain authoritative.

Each worker serializes payment and ledger mutations for the selected register.
Independent registers proceed concurrently. Weak values release idle locks.
"""
import asyncio
from contextlib import asynccontextmanager
from weakref import WeakValueDictionary

from lib.cash_scope import independent_cash

_locks = WeakValueDictionary()

@asynccontextmanager
async def cash_register_gate(operator_id):
    register = operator_id if independent_cash() else "apollo:cash:shared"
    # No await between lookup and insertion: creation is atomic on this event loop.
    lock = _locks.get(register)
    if lock is None:
        lock = asyncio.Lock()
        _locks[register] = lock
    async with lock:
        yield
