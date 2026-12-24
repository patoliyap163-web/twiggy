import json
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.config import get_settings
from app.core.security import create_access_token
from app.database import Base, get_db
from app.main import app
from app.models.dish import Dish
from app.models.restaurant import Restaurant
from app.models.user import User
import app.mcp_server.server as mcp_server


@pytest.fixture(scope="module")
def mcp_client():
    monkeypatch = pytest.MonkeyPatch()
    monkeypatch.setenv("JWT_SECRET_KEY", "test-only-mcp-signing-secret-at-least-32")
    get_settings.cache_clear()
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    test_session = sessionmaker(bind=engine, expire_on_commit=False)
    original_mcp_session = mcp_server.SessionLocal
    mcp_server.SessionLocal = test_session

    with test_session.begin() as db:
        db.add_all(
            [
                Restaurant(
                    id="R001",
                    name="Chaat Hub",
                    city="Bengaluru",
                    cuisine="South Indian",
                    description="Test restaurant",
                    lat=12.1,
                    lng=77.1,
                    rating=4.7,
                    open_hours="10:00-23:00",
                    is_open=True,
                    price_band=2,
                ),
                Restaurant(
                    id="R002",
                    name="Curry House",
                    city="Mumbai",
                    cuisine="North Indian",
                    description="Second test restaurant",
                    lat=19.1,
                    lng=72.1,
                    rating=4.2,
                    open_hours="09:00-22:00",
                    is_open=True,
                    price_band=3,
                ),
                Dish(
                    id="D001",
                    restaurant_id="R001",
                    name="Masala Dosa",
                    veg_type="veg",
                    jain_friendly=True,
                    spice_level=2,
                    allergens=[],
                    price=250,
                    prep_minutes=15,
                    rating=4.3,
                    is_available=True,
                ),
                Dish(
                    id="D002",
                    restaurant_id="R002",
                    name="Paneer Curry",
                    veg_type="veg",
                    jain_friendly=False,
                    spice_level=3,
                    allergens=["milk"],
                    price=300,
                    prep_minutes=20,
                    rating=4.0,
                    is_available=True,
                ),
            ]
        )

    def override_get_db():
        with test_session() as db:
            yield db

    app.dependency_overrides[get_db] = override_get_db
    app.state.test_session = test_session
    with TestClient(app) as client:
        yield client
    app.dependency_overrides.clear()
    del app.state.test_session
    engine.dispose()
    get_settings.cache_clear()
    mcp_server.SessionLocal = original_mcp_session
    monkeypatch.undo()


def signup(client: TestClient, email: str) -> dict:
    response = client.post(
        "/api/auth/signup",
        json={
            "name": "MCP User",
            "email": email,
            "password": "SecurePassword123",
            "address": "MCP Test Address",
            "city": "Bengaluru",
            "diet": "veg",
            "allergens": [],
            "budget": 1000,
        },
    )
    assert response.status_code == 201
    return response.json()


def mcp_headers(token: str | None = None) -> dict[str, str]:
    headers = {
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def rpc(client: TestClient, token: str | None, method: str, params: dict, request_id: int = 1):
    return client.post(
        "/mcp/",
        headers=mcp_headers(token),
        json={"jsonrpc": "2.0", "id": request_id, "method": method, "params": params},
    )


def test_mcp_exact_path_accepts_post_without_redirect(mcp_client: TestClient):
    auth = signup(mcp_client, "mcp-exact-path@example.com")
    response = mcp_client.post(
        "/mcp",
        headers=mcp_headers(auth["access_token"]),
        json={
            "jsonrpc": "2.0",
            "id": 1,
            "method": "initialize",
            "params": {
                "protocolVersion": "2025-06-18",
                "capabilities": {},
                "clientInfo": {"name": "pytest", "version": "1"},
            },
        },
        follow_redirects=False,
    )
    assert response.status_code == 200


def test_mcp_initialization_and_tool_discovery(mcp_client: TestClient):
    auth = signup(mcp_client, "mcp-init@example.com")
    token = auth["access_token"]

    initialized = rpc(
        mcp_client,
        token,
        "initialize",
        {
            "protocolVersion": "2025-06-18",
            "capabilities": {},
            "clientInfo": {"name": "pytest", "version": "1"},
        },
    )
    assert initialized.status_code == 200

    discovered = rpc(mcp_client, token, "tools/list", {})
    assert discovered.status_code == 200
    payload = discovered.json()
    names = {tool["name"] for tool in payload["result"]["tools"]}
    assert {"search_restaurants", "get_menu", "add_to_cart", "view_cart"} <= names


def test_missing_and_invalid_bearer_tokens_are_rejected(mcp_client: TestClient):
    missing = rpc(mcp_client, None, "tools/list", {})
    invalid = rpc(mcp_client, "not-a-token", "tools/list", {})
    assert missing.status_code == 401
    assert invalid.status_code == 401


def test_expired_and_inactive_users_are_rejected(mcp_client: TestClient):
    auth = signup(mcp_client, "mcp-expired@example.com")
    expired = create_access_token(auth["user"]["id"], expires_delta=timedelta(seconds=-1))
    assert rpc(mcp_client, expired, "tools/list", {}).status_code == 401

    inactive = signup(mcp_client, "mcp-inactive@example.com")
    with mcp_client.app.state.test_session() as db:
        user = db.get(User, inactive["user"]["id"])
        user.is_active = False
        db.commit()
    assert rpc(mcp_client, inactive["access_token"], "tools/list", {}).status_code == 401


def test_search_restaurants_and_menu_tools(mcp_client: TestClient):
    auth = signup(mcp_client, "mcp-search@example.com")
    token = auth["access_token"]

    search = rpc(
        mcp_client,
        token,
        "tools/call",
        {"name": "search_restaurants", "arguments": {"city": "Bengaluru", "vegetarian": True}},
    )
    assert search.status_code == 200
    search_payload = json.loads(search.json()["result"]["content"][0]["text"])
    assert search_payload["total"] >= 1

    menu = rpc(
        mcp_client,
        token,
        "tools/call",
        {"name": "get_menu", "arguments": {"restaurant_id": "R001", "dietary_classification": "veg"}},
    )
    assert menu.status_code == 200
    menu_payload = json.loads(menu.json()["result"]["content"][0]["text"])
    assert menu_payload["restaurant"]["id"] == "R001"
    assert menu_payload["items"][0]["id"] == "D001"


def test_add_and_view_cart_with_ownership_isolation(mcp_client: TestClient):
    first = signup(mcp_client, "mcp-first@example.com")
    second = signup(mcp_client, "mcp-second@example.com")

    added = rpc(
        mcp_client,
        first["access_token"],
        "tools/call",
        {"name": "add_to_cart", "arguments": {"dish_id": "D001", "quantity": 2}},
    )
    assert added.status_code == 200
    added_payload = json.loads(added.json()["result"]["content"][0]["text"])
    assert added_payload["subtotal"] == 500

    viewed = rpc(
        mcp_client,
        second["access_token"],
        "tools/call",
        {"name": "view_cart", "arguments": {}},
    )
    viewed_payload = json.loads(viewed.json()["result"]["content"][0]["text"])
    assert viewed_payload["items"] == []


def test_invalid_dish_quantity_and_mixed_restaurant_rejection(mcp_client: TestClient):
    auth = signup(mcp_client, "mcp-cart-errors@example.com")
    token = auth["access_token"]

    invalid_dish = rpc(
        mcp_client,
        token,
        "tools/call",
        {"name": "add_to_cart", "arguments": {"dish_id": "missing", "quantity": 1}},
    )
    assert invalid_dish.status_code == 200
    assert "Dish not found" in invalid_dish.json()["result"]["content"][0]["text"]

    invalid_quantity = rpc(
        mcp_client,
        token,
        "tools/call",
        {"name": "add_to_cart", "arguments": {"dish_id": "D001", "quantity": 0}},
    )
    assert invalid_quantity.status_code == 200
    assert invalid_quantity.json()["result"]["isError"] is True

    assert rpc(
        mcp_client,
        token,
        "tools/call",
        {"name": "add_to_cart", "arguments": {"dish_id": "D001", "quantity": 1}},
    ).status_code == 200
    mixed = rpc(
        mcp_client,
        token,
        "tools/call",
        {"name": "add_to_cart", "arguments": {"dish_id": "D002", "quantity": 1}},
    )
    assert mixed.status_code == 200
    assert "another restaurant" in mixed.json()["result"]["content"][0]["text"]
