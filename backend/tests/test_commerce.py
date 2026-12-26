import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import app
from app.models.dish import Dish
from app.models.order import Order
from app.models.restaurant import Restaurant
from app.models.user import User
from app.services.commerce_service import cancel_order, transition_order_status
from app.services.commerce_service import preview_confirmed_order


@pytest.fixture
def commerce_client(monkeypatch):
    monkeypatch.setenv("JWT_SECRET_KEY", "test-only-commerce-signing-secret")
    from app.config import get_settings

    get_settings.cache_clear()
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    test_session = sessionmaker(bind=engine, expire_on_commit=False)
    with test_session.begin() as db:
        db.add_all(
            [
                Restaurant(
                    id="RTEST",
                    name="Test Kitchen",
                    city="Bengaluru",
                    cuisine="South Indian",
                    description="Test restaurant",
                    lat=12.1,
                    lng=77.1,
                    rating=4.5,
                    open_hours="10:00-22:00",
                    is_open=True,
                    price_band=2,
                ),
                Restaurant(
                    id="ROTHER",
                    name="Other Kitchen",
                    city="Mumbai",
                    cuisine="North Indian",
                    description="Other test restaurant",
                    lat=19.1,
                    lng=72.1,
                    rating=4.1,
                    open_hours="09:00-21:00",
                    is_open=True,
                    price_band=3,
                ),
                Restaurant(
                    id="RCLOSED",
                    name="Closed Kitchen",
                    city="Delhi",
                    cuisine="Fast Food",
                    description="Closed test restaurant",
                    lat=28.1,
                    lng=77.2,
                    rating=3.8,
                    open_hours="10:00-20:00",
                    is_open=False,
                    price_band=1,
                ),
                Dish(
                    id="DTEST",
                    restaurant_id="RTEST",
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
                    id="DOTHER",
                    restaurant_id="ROTHER",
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
                Dish(
                    id="DCLOSED",
                    restaurant_id="RCLOSED",
                    name="Test Burger",
                    veg_type="veg",
                    jain_friendly=False,
                    spice_level=1,
                    allergens=[],
                    price=180,
                    prep_minutes=10,
                    rating=3.5,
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


def signup(client: TestClient, email: str) -> dict:
    response = client.post(
        "/api/auth/signup",
        json={
            "name": "Commerce User",
            "email": email,
            "password": "SecurePassword123",
            "address": "42 Test Street",
            "city": "Bengaluru",
            "diet": "veg",
            "allergens": [],
            "budget": 500,
        },
    )
    assert response.status_code == 201
    return response.json()


def headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_restaurant_search_filters_and_detail(commerce_client: TestClient):
    found = commerce_client.get("/api/restaurants", params={"search": "Test", "city": "Bengaluru", "cuisine": "South", "rating": 4, "vegetarian": True, "min_price": 2, "max_price": 2})
    assert found.status_code == 200
    assert found.json()["total"] == 1
    assert found.json()["items"][0]["id"] == "RTEST"
    assert found.json()["items"][0]["is_open"] is True
    assert commerce_client.get("/api/restaurants/RTEST").status_code == 200


def test_menu_filters_and_dish_validation(commerce_client: TestClient):
    menu = commerce_client.get("/api/restaurants/RTEST/menu", params={"veg_type": "veg", "category": "Dosa"})
    assert menu.status_code == 200
    assert menu.json()["total"] == 1
    assert commerce_client.get("/api/restaurants/RTEST/menu/DTEST").status_code == 200
    assert commerce_client.get("/api/restaurants/ROTHER/menu/DTEST").status_code == 404


def test_cart_add_update_remove_clear_and_invalid_quantity(commerce_client: TestClient):
    auth = signup(commerce_client, "cart@example.com")
    h = headers(auth["access_token"])
    assert commerce_client.post("/api/cart/items", headers=h, json={"dish_id": "DTEST", "quantity": 2}).status_code == 200
    updated = commerce_client.patch("/api/cart/items/DTEST", headers=h, json={"quantity": 3})
    assert updated.status_code == 200
    assert updated.json()["subtotal"] == 750
    assert commerce_client.patch("/api/cart/items/DTEST", headers=h, json={"quantity": 0}).status_code == 422
    assert commerce_client.delete("/api/cart/items/DTEST", headers=h).status_code == 200
    assert commerce_client.post("/api/cart/items", headers=h, json={"dish_id": "DTEST", "quantity": 1}).status_code == 200
    cleared = commerce_client.delete("/api/cart", headers=h)
    assert cleared.status_code == 200
    assert cleared.json()["items"] == []


def test_invalid_dish_mixed_restaurant_and_ownership(commerce_client: TestClient):
    first = signup(commerce_client, "first-cart@example.com")
    second = signup(commerce_client, "second-cart@example.com")
    h1 = headers(first["access_token"])
    h2 = headers(second["access_token"])
    assert commerce_client.post("/api/cart/items", headers=h1, json={"dish_id": "missing", "quantity": 1}).status_code == 404
    assert commerce_client.post("/api/cart/items", headers=h1, json={"dish_id": "DTEST", "quantity": 1}).status_code == 200
    assert commerce_client.post("/api/cart/items", headers=h1, json={"dish_id": "DOTHER", "quantity": 1}).status_code == 409
    second_cart = commerce_client.get("/api/cart", headers=h2)
    assert second_cart.status_code == 200
    assert second_cart.json()["items"] == []


def test_empty_closed_and_failed_checkout_keep_cart(commerce_client: TestClient):
    auth = signup(commerce_client, "order@example.com")
    h = headers(auth["access_token"])
    assert commerce_client.post("/api/orders/preview", headers=h).status_code == 400
    assert commerce_client.post("/api/orders", headers=h).status_code == 422
    commerce_client.post("/api/cart/items", headers=h, json={"dish_id": "DCLOSED", "quantity": 1})
    assert commerce_client.post("/api/orders/preview", headers=h).status_code == 409
    assert commerce_client.post("/api/orders", headers=h).status_code == 422
    assert commerce_client.get("/api/cart", headers=h).json()["items"]


def test_successful_order_snapshot_cart_clear_and_ownership(commerce_client: TestClient):
    first = signup(commerce_client, "first-order@example.com")
    second = signup(commerce_client, "second-order@example.com")
    h1 = headers(first["access_token"])
    h2 = headers(second["access_token"])
    commerce_client.post("/api/cart/items", headers=h1, json={"dish_id": "DTEST", "quantity": 2})
    preview = commerce_client.post("/api/orders/preview", headers=h1)
    assert preview.status_code == 200
    assert preview.json()["item_subtotal"] == 500
    assert preview.json()["final_total"] == 500
    confirmation_id = preview.json()["confirmation_id"]
    placed = commerce_client.post(
        "/api/orders",
        headers=h1,
        json={"confirmation_id": confirmation_id, "confirmed": True},
    )
    assert placed.status_code == 201
    order_id = placed.json()["id"]
    assert placed.json()["items"][0]["dish_name"] == "Masala Dosa"
    assert placed.json()["items"][0]["unit_price"] == 250
    assert commerce_client.get("/api/cart", headers=h1).json()["items"] == []

    with commerce_client.app.state.test_session() as db:
        dish = db.get(Dish, "DTEST")
        dish.price = 999
        db.commit()
        order = db.get(Order, order_id)
        assert order.items[0].unit_price == 250
        assert order.items[0].subtotal == 500
    assert commerce_client.get(f"/api/orders/{order_id}", headers=h2).status_code == 404
    assert commerce_client.post(f"/api/orders/{order_id}/cancel", headers=h2).status_code == 404


def test_saved_budget_requires_separate_acknowledgment(commerce_client: TestClient):
    auth = signup(commerce_client, "high-value@example.com")
    h = headers(auth["access_token"])
    commerce_client.post(
        "/api/cart/items",
        headers=h,
        json={"dish_id": "DTEST", "quantity": 3},
    )

    preview = commerce_client.post("/api/orders/preview", headers=h).json()
    assert preview["final_total"] == 750
    assert preview["requires_high_value_confirmation"] is True
    assert "saved budget" in preview["high_value_warning"]

    rejected = commerce_client.post(
        "/api/orders",
        headers=h,
        json={"confirmation_id": preview["confirmation_id"], "confirmed": True},
    )
    assert rejected.status_code == 409
    assert "HIGH_VALUE_CONFIRMATION_REQUIRED" in rejected.json()["detail"]
    assert commerce_client.get("/api/cart", headers=h).json()["items"]

    acknowledgment = commerce_client.post(
        "/api/orders/acknowledge-high-value",
        headers=h,
        json={
            "confirmation_id": preview["confirmation_id"],
            "acknowledged": True,
        },
    )
    assert acknowledgment.status_code == 200
    assert acknowledgment.json()["acknowledged"] is True

    placed = commerce_client.post(
        "/api/orders",
        headers=h,
        json={"confirmation_id": preview["confirmation_id"], "confirmed": True},
    )
    assert placed.status_code == 201
    assert commerce_client.get("/api/cart", headers=h).json()["items"] == []


def test_status_transitions_and_cancel_rules(commerce_client: TestClient):
    auth = signup(commerce_client, "status@example.com")
    h = headers(auth["access_token"])
    commerce_client.post("/api/cart/items", headers=h, json={"dish_id": "DTEST", "quantity": 1})
    with commerce_client.app.state.test_session() as db:
        user = db.get(User, auth["user"]["id"])
        _, confirmation_id = preview_confirmed_order(db, user)
        db.commit()
    placed = commerce_client.post(
        "/api/orders",
        headers=h,
        json={"confirmation_id": confirmation_id, "confirmed": True},
    )
    order_id = placed.json()["id"]
    assert commerce_client.get(f"/api/orders/{order_id}/status", headers=h).json()["status"] == "PLACED"

    with commerce_client.app.state.test_session() as db:
        order = db.get(Order, order_id)
        with pytest.raises(Exception):
            transition_order_status(db, order, "DELIVERED")
        transition_order_status(db, order, "ACCEPTED")
        transition_order_status(db, order, "PREPARING")
        transition_order_status(db, order, "OUT_FOR_DELIVERY")
        transition_order_status(db, order, "DELIVERED")
        with pytest.raises(Exception):
            cancel_order(db, order)
