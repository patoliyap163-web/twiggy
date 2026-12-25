from contextlib import asynccontextmanager

from fastapi import FastAPI
from starlette.routing import Route
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.database import Base, engine, ensure_schema_compatibility
import app.models  # noqa: F401 - registers SQLAlchemy models
from app.api.auth import router as auth_router
from app.api.commerce import router as commerce_router
from app.api.chat import router as chat_router
from app.mcp_server import create_mcp_asgi_app, mcp_lifespan


@asynccontextmanager
async def lifespan(_: FastAPI):
    secret = get_settings().jwt_secret_key
    if len(secret.encode("utf-8")) < 32:
        raise RuntimeError(
            "JWT_SECRET_KEY must contain at least 32 bytes before starting the API"
        )
    ensure_schema_compatibility()
    Base.metadata.create_all(bind=engine)
    async with mcp_lifespan():
        yield


app = FastAPI(title="Twiggy Genie API", version="0.2.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        origin.strip()
        for origin in get_settings().cors_allowed_origins.split(",")
        if origin.strip()
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(auth_router)
app.include_router(commerce_router)
app.include_router(chat_router)
mcp_app = create_mcp_asgi_app()


class MCPDirectRoute:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        child_scope = dict(scope)
        child_scope["path"] = "/mcp/"
        child_scope["raw_path"] = b"/mcp/"
        child_scope["root_path"] = "/mcp"
        await self.app(child_scope, receive, send)


app.router.routes.insert(
    0,
    Route(
        "/mcp",
        endpoint=MCPDirectRoute(mcp_app),
        methods=["GET", "POST", "DELETE", "PATCH"],
    ),
)
app.mount("/mcp", mcp_app)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
