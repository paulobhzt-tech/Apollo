import asyncio
from contextlib import asynccontextmanager, suppress
from fastapi import FastAPI, APIRouter, Request
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from fastapi.exception_handlers import request_validation_exception_handler
from pymongo.errors import PyMongoError
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
import os
import logging
from pathlib import Path


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
from lib.demo_guard import delivery_simulation_enabled
from lib.db import client, db, ensure_indexes  # noqa: E402
from lib.csrf import CsrfOriginMiddleware  # noqa: E402
from lib.security_headers import SecurityHeadersMiddleware  # noqa: E402
from routers import access_recovery, assistant, assistant_openai, auth, beverages, bill_settlement, catalog, commercial, commercial_admin, platform_trials, config, drive, fiado, finance, mfa, operations, physical_homologation, print_agents, production, public, reports, serverbackup, smart_sync, supplier_quotes, system, tables  # noqa: E402


@asynccontextmanager
async def lifespan(app: FastAPI):
    from lib.cash_scope import prepare_cash_mode
    await prepare_cash_mode()
    app.state.index_task = asyncio.create_task(ensure_indexes())
    await production.ensure_environments()
    await finance.ensure_finance_defaults()
    yield
    app.state.index_task.cancel()
    with suppress(asyncio.CancelledError):
        await app.state.index_task
    client.close()


app = FastAPI(lifespan=lifespan)
api_router = APIRouter(prefix="/api")

@app.exception_handler(RequestValidationError)
async def validate_request(request: Request, error: RequestValidationError):
    if request.url.path.startswith("/api/auth/") or request.url.path.startswith("/api/employees"):
        return JSONResponse({"detail": "Dados inválidos. Verifique os campos."}, status_code=422,
                            headers={"Cache-Control": "no-store"})
    return await request_validation_exception_handler(request, error)



@api_router.get("/demo-status")
async def demo_status():
    return {"demo": os.environ.get("APOLLO_DEMO_MODE") == "true", "delivery_simulation": delivery_simulation_enabled()}


@app.get("/api", include_in_schema=False)
@api_router.get("/")
async def root():
    return {"message": "Apollo PDV API"}


@api_router.get("/health/live")
async def api_liveness():
    return {"status": "alive"}


@api_router.get("/health/ready")
async def api_readiness(request: Request):
    index_task = getattr(request.app.state, "index_task", None)
    if index_task is None or not index_task.done():
        indexes = "pending"
    elif index_task.cancelled() or index_task.exception() is not None or not index_task.result():
        indexes = "degraded"
    else:
        indexes = "healthy"

    try:
        await asyncio.wait_for(db.command("ping"), timeout=1)
        database = "reachable"
    except (TimeoutError, PyMongoError):
        database = "unavailable"

    ready = database == "reachable" and indexes == "healthy"
    return JSONResponse(
        {"status": "ready" if ready else "not_ready", "components": {"database": database, "indexes": indexes}},
        status_code=200 if ready else 503,
        headers={"Cache-Control": "no-store"},
    )


for r in (access_recovery, assistant, assistant_openai, auth, mfa, beverages, catalog, commercial, commercial_admin, platform_trials, tables, operations, bill_settlement, reports, public, fiado, config, production, physical_homologation, print_agents, drive, system, finance, serverbackup, smart_sync, supplier_quotes):
    api_router.include_router(r.router)

app.add_middleware(CsrfOriginMiddleware)
app.add_middleware(SecurityHeadersMiddleware)

# Do not use wildcard origins with credentialed CORS.
_allowed_origins = [o.strip() for o in os.environ.get('CORS_ORIGINS', '').split(',') if o.strip() and o.strip() != '*']
app.add_middleware(
    CORSMiddleware,
    allow_credentials=bool(_allowed_origins),
    allow_origins=_allowed_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)
_ = db

# Include the router in the main app — must stay last
app.include_router(api_router)

# Local store server (Windows, IP fixo): optionally serve the built screens from the same address.
# Unset in the cloud/preview, where the frontend is served separately.
_web = os.environ.get("SERVE_FRONTEND_DIR")
if _web and os.path.isdir(_web):
    from lib.web_assets import web_response

    web_root = Path(_web).resolve()

    @app.get("/{path:path}", include_in_schema=False)
    async def _spa(path: str):
        return web_response(web_root, path)
