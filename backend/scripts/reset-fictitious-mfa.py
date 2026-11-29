"""Prepare a fresh MFA enrollment for a seeded browser regression account."""
import os
import secrets
from urllib.parse import urlsplit

from pymongo import MongoClient


def reset_fixture_mfa(username: str) -> None:
    url = os.environ["MONGO_URL"]
    name = os.environ["DB_NAME"]
    parsed = urlsplit(url)
    if (parsed.scheme != "mongodb" or parsed.hostname != "127.0.0.1" or "," in parsed.netloc
            or not name.startswith("apollo_p40_browser_") or username != "p40admin"):
        raise RuntimeError("A redefinição de teste exige o banco de navegador descartável em loopback.")
    with MongoClient(url) as client:
        db = client[name]
        employee = db.employees.find_one({"id": username, "username": username, "role": "admin"})
        if employee:
            db.employees.update_one({"_id": employee["_id"]}, {"$unset": {"mfa": ""},
                                     "$set": {"credential_version": secrets.token_hex(16)}})
            db.login_attempts.delete_many({"_id": {"$regex": rf"^mfa:{username}:"}})


if __name__ == "__main__":
    reset_fixture_mfa("p40admin")
