from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import api_router
from app.core.config import settings
from app.core.logging import configure_logging
from app.database.database import SessionLocal
from app.listeners.activity import ActivityListener
from app.listeners.audit import AuditListener
from app.listeners.notification import NotificationListener
from app.services.product_event import ProductEventListener
from app.realtime.registry import activity_stream_broker, audit_stream_broker


configure_logging(settings.log_level)
activity_listener = ActivityListener(SessionLocal)
audit_listener = AuditListener(SessionLocal)
notification_listener = NotificationListener(SessionLocal)
product_event_listener = ProductEventListener()


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    activity_listener.start()
    audit_listener.start()
    notification_listener.start()
    product_event_listener.start()
    activity_stream_broker.start()
    audit_stream_broker.start()
    try:
        yield
    finally:
        audit_stream_broker.stop()
        activity_stream_broker.stop()
        product_event_listener.stop()
        notification_listener.stop()
        audit_listener.stop()
        activity_listener.stop()


app = FastAPI(
    title=settings.project_name,
    version=settings.version,
    debug=settings.debug,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_origin_regex=settings.cors_origin_regex,
    allow_credentials=False,
    allow_methods=["DELETE", "GET", "OPTIONS", "PATCH", "POST", "PUT"],
    allow_headers=["Accept", "Authorization", "Content-Type", "Last-Event-ID"],
)

app.include_router(api_router, prefix="/api/v1")


@app.get("/", tags=["system"])
def read_root() -> dict[str, str]:
    return {
        "project": settings.project_name,
        "version": settings.version,
        "docs": app.docs_url or "/docs",
    }


@app.get("/health", tags=["system"])
def read_health() -> dict[str, str]:
    return {
        "status": "running",
        "project": settings.project_name,
        "version": settings.version,
    }
