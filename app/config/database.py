"""
MongoDB Atlas connection.

- `get_sync_db()`   -> pymongo, used by the seed script (simple, blocking, runs once)
- `get_async_db()`  -> motor, used by the agent/runtime pipeline (non-blocking)

Both point at the same Atlas cluster/database defined in .env.
"""
from pymongo import MongoClient
from pymongo.server_api import ServerApi
from motor.motor_asyncio import AsyncIOMotorClient

from app.config.settings import settings

_sync_client: MongoClient | None = None
_async_client: AsyncIOMotorClient | None = None


def get_sync_client() -> MongoClient:
    global _sync_client
    if _sync_client is None:
        settings.validate()
        _sync_client = MongoClient(settings.MONGODB_URI, server_api=ServerApi("1"))
    return _sync_client


def get_sync_db():
    return get_sync_client()[settings.MONGODB_DATABASE]


def get_async_client() -> AsyncIOMotorClient:
    global _async_client
    if _async_client is None:
        settings.validate()
        _async_client = AsyncIOMotorClient(settings.MONGODB_URI, server_api=ServerApi("1"))
    return _async_client


def get_async_db():
    return get_async_client()[settings.MONGODB_DATABASE]


def ping() -> bool:
    """Quick connectivity check, used at CLI startup."""
    try:
        get_sync_client().admin.command("ping")
        return True
    except Exception as e:
        print(f"[database] MongoDB Atlas connection failed: {e}")
        return False
