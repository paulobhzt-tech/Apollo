"""Shared Mongo handle — import `client`/`db` from here (server.py, routers, seed.py)."""

import logging
import os
from pathlib import Path

from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import ASCENDING, DESCENDING, IndexModel

load_dotenv(Path(__file__).parent.parent / ".env")

mongo_url = os.environ["MONGO_URL"]
client = AsyncIOMotorClient(mongo_url, tz_aware=True)
db = client[os.environ["DB_NAME"]]

logger = logging.getLogger(__name__)
PIX_REFERENCE_INDEX = "manual_pix_reference"


def _id_idx() -> IndexModel:
    return IndexModel([("id", ASCENDING)], name="id", unique=True)


# One entry per collection: every field a route filters, sorts, or dedupes on. Applied by ensure_indexes() at startup.
INDEXES: dict[str, list[IndexModel]] = {
    "status_checks": [IndexModel([("timestamp", DESCENDING)], name="timestamp_desc")],
    "employees": [_id_idx(), IndexModel([("pin_hash", ASCENDING)], name="pin_hash"),
                  IndexModel([("access_recovery.protocol", ASCENDING)], name="access_recovery_protocol", unique=True, sparse=True),
                  IndexModel([("access_recovery.hash", ASCENDING)], name="access_recovery_proof", sparse=True)],
    "sessions": [IndexModel([("token_hash", ASCENDING)], name="token_hash", unique=True, partialFilterExpression={"token_hash": {"$type": "string"}}),
                 IndexModel([("token", ASCENDING)], name="token", unique=True),
                 IndexModel([("expires_at", ASCENDING)], name="expires_ttl", expireAfterSeconds=0)],
    "access_requests": [IndexModel([("at", DESCENDING)], name="submitted_at")],
    "mfa_challenges": [IndexModel([("expires_at", ASCENDING)], name="expires_ttl", expireAfterSeconds=0)],
    "smart_sync_devices": [_id_idx(), IndexModel([("proof_hash", ASCENDING)], name="device_proof", unique=True),
                           IndexModel([("server_id", ASCENDING), ("establishment_id", ASCENDING), ("created_at", DESCENDING)], name="device_scope")],
    "smart_sync_policy": [IndexModel([("server_id", ASCENDING), ("establishment_id", ASCENDING)], name="policy_scope", unique=True)],
    "operation_receipts": [IndexModel([("server_id", ASCENDING), ("establishment_id", ASCENDING),
                                       ("epoch", ASCENDING), ("confirmed_at", DESCENDING)], name="receipt_history")],
    "smart_sync_reviews": [IndexModel([("server_id", ASCENDING), ("establishment_id", ASCENDING), ("at", DESCENDING)], name="review_scope")],
    "operator_terminals": [IndexModel([("expires_at", ASCENDING)], name="expires_ttl", expireAfterSeconds=0)],
    "login_attempts": [IndexModel([("expires_at", ASCENDING)], name="login_attempts_ttl", expireAfterSeconds=0)],
    "public_qr_limits": [IndexModel([("expires_at", ASCENDING)], name="public_qr_limits_ttl", expireAfterSeconds=0)],
    "categories": [_id_idx()],
    "products": [_id_idx(), IndexModel([("category_id", ASCENDING)], name="category")],
    "ingredients": [_id_idx()],
    "stock_moves": [IndexModel([("created_at", DESCENDING)], name="created_desc")],
    "tables": [_id_idx(), IndexModel([("kind", ASCENDING), ("number", ASCENDING)], name="kind_number", unique=True)],
    "orders": [_id_idx(), IndexModel([("status", ASCENDING), ("created_at", DESCENDING)], name="status_created"),
               IndexModel([("paid_at", DESCENDING)], name="paid_at"),
               IndexModel([("channel", ASCENDING), ("created_at", DESCENDING)], name="channel_created"),
               IndexModel([("cash_session_id", ASCENDING)], name="cash_session"),
               IndexModel([("parent_order_id", ASCENDING)], name="partial_parent", sparse=True),
               IndexModel([("manual_pix_references", ASCENDING)], name=PIX_REFERENCE_INDEX, unique=True, sparse=True),
               IndexModel([("client_ref", ASCENDING)], name="client_ref", unique=True,
                          partialFilterExpression={"client_ref": {"$type": "string"}})],
    "kitchen_tickets": [_id_idx(), IndexModel([("order_id", ASCENDING), ("created_at", DESCENDING)], name="order_created"),
                        IndexModel([("status", ASCENDING), ("created_at", ASCENDING)], name="status_created")],
    "invoices": [_id_idx(), IndexModel([("emitted_at", DESCENDING)], name="emitted_desc")],
    "purchases": [_id_idx(), IndexModel([("ingredient_id", ASCENDING), ("expiry_date", ASCENDING)], name="ingredient_expiry")],
    "cash_sessions": [_id_idx(), IndexModel([("status", ASCENDING)], name="status"),
                      (IndexModel([("status", ASCENDING), ("opened_by_id", ASCENDING)],
                                 name="open_cash_per_operator", unique=True,
                                 partialFilterExpression={"status": "aberto"})
                       if os.environ.get("APOLLO_CASH_MODE", "operator") == "operator" else
                       IndexModel([("status", ASCENDING)], name="single_open_cash", unique=True,
                                  partialFilterExpression={"status": "aberto"}))],
    "cash_adjustments": [IndexModel([("cash_session_id", ASCENDING)], name="cash_session"),
                         IndexModel([("order_id", ASCENDING)], name="order")],
    "fiado_customers": [_id_idx()],
    "printers": [_id_idx()],
    "customer_moves": [IndexModel([("customer_id", ASCENDING), ("at", DESCENDING)], name="customer_at"),
                       IndexModel([("cash_session_id", ASCENDING)], name="cash_session")],
    "expenses": [_id_idx(), IndexModel([("date", DESCENDING)], name="date_desc")],
    "commercial_resellers": [_id_idx(), IndexModel([("email", ASCENDING)], name="reseller_email", unique=True)],
    "commercial_franchises": [_id_idx(), IndexModel([("reseller_id", ASCENDING)], name="reseller_id")],
    "commercial_locations": [_id_idx(), IndexModel([("franchise_id", ASCENDING), ("external_code", ASCENDING)],
                                                  name="franchise_external_code", unique=True,
                                                  partialFilterExpression={"external_code": {"$type": "string"}})],
}


async def ensure_indexes() -> bool:
    healthy = True
    for collection, models in INDEXES.items():
        for model in models:  # one at a time so a bad spec skips only itself
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:  # never block boot on an index; the log line names what to fix
                healthy = False
                logger.error("ensure_indexes(%s.%s): %s", collection, model.document["name"], exc)
    return healthy
