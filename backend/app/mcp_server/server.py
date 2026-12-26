import math
import time
from contextlib import asynccontextmanager
from typing import Annotated, Literal

import jwt
from pydantic import Field
from sqlalchemy import func, or_, select

from mcp.server.auth.middleware.auth_context import get_access_token
from mcp.server.auth.provider import AccessToken, TokenVerifier
from mcp.server.auth.settings import AuthSettings
from mcp.server.fastmcp import FastMCP
from mcp.server.fastmcp.exceptions import ToolError
from mcp.server.transport_security import TransportSecuritySettings

from app.config import get_settings
from app.database import SessionLocal
from app.models.dish import Dish
from app.models.restaurant import Restaurant
from app.models.user import User
from app.services.commerce_service import (
    add_cart_item,
    acknowledge_high_value_confirmation,
    cancel_order,
    dish_profile_conflicts,
    filter_dishes_by_diet,
    place_confirmed_order,
    preview_confirmed_order,
    read_cart,
)
from app.models.order import Order


class TwiggyTokenVerifier(TokenVerifier):
    async def verify_token(self, token: str) -> AccessToken | None:
        settings = get_settings()
        if len(settings.jwt_secret_key.encode("utf-8")) < 32:
            return None
        try:
            claims = jwt.decode(
                token,
                settings.jwt_secret_key,
                algorithms=[settings.jwt_algorithm],
                options={"require": ["sub", "exp", "iat", "type"]},
            )
        except jwt.InvalidTokenError:
            return None
        if claims.get("type") != "access":
            return None

        with SessionLocal() as db:
            user = db.scalar(select(User).where(User.id == claims["sub"]))
            if user is None or not user.is_active:
                return None

        expires_at = claims.get("exp")
        if isinstance(expires_at, (int, float)) and expires_at < time.time():
            return None
        return AccessToken(
            token=token,
            client_id=user.id,
            subject=user.id,
            scopes=["twiggy"],
            expires_at=int(expires_at) if expires_at is not None else None,
            claims=claims,
        )


mcp = FastMCP(
    name="Twiggy Genie",
    instructions="Authenticated food discovery and cart tools for Twiggy Genie.",
    streamable_http_path="/",
    stateless_http=True,
    json_response=True,
    transport_security=TransportSecuritySettings(
        enable_dns_rebinding_protection=True,
        allowed_hosts=["127.0.0.1:*", "localhost:*", "testserver"],
        allowed_origins=["http://127.0.0.1:*", "http://localhost:*"],
    ),
    token_verifier=TwiggyTokenVerifier(),
    auth=AuthSettings(
        issuer_url="http://127.0.0.1:8000",
        resource_server_url="http://127.0.0.1:8000/mcp",
        required_scopes=["twiggy"],
        validate_token_resource=False,
    ),
)


def _authenticated_user(db):
    access_token = get_access_token()
    if access_token is None or access_token.subject is None:
        raise ToolError("Authentication required: provide a valid bearer token")
    user = db.scalar(select(User).where(User.id == access_token.subject))
    if user is None or not user.is_active:
        raise ToolError("Invalid or expired access token")
    return user


def _tool_error(error: Exception) -> ToolError:
    detail = getattr(error, "detail", str(error))
    return ToolError(str(detail))


@mcp.tool(
    name="search_restaurants",
    description="Search and filter seeded restaurants by city, cuisine, restaurant name, or available dish name, as well as vegetarian availability, rating, and price band. City defaults to the authenticated user's saved city.",
)
def search_restaurants(
    city: Annotated[str | None, Field(min_length=1, max_length=100)] = None,
    cuisine: Annotated[str | None, Field(min_length=1, max_length=64)] = None,
    search: Annotated[str | None, Field(min_length=1, max_length=255)] = None,
    vegetarian: bool | None = None,
    min_rating: Annotated[float | None, Field(ge=0, le=5)] = None,
    min_price: Annotated[int | None, Field(ge=1)] = None,
    max_price: Annotated[int | None, Field(ge=1)] = None,
    page: Annotated[int, Field(ge=1)] = 1,
    page_size: Annotated[int, Field(ge=1, le=100)] = 20,
) -> dict:
    with SessionLocal() as db:
        user = _authenticated_user(db)
        query = select(Restaurant)
        requested_city = city.strip() if city else user.city
        query = query.where(Restaurant.city.ilike(requested_city))
        if cuisine:
            query = query.where(Restaurant.cuisine.ilike(f"%{cuisine.strip()}%"))
        if search:
            search_pattern = f"%{search.strip()}%"
            dish_match = select(Dish.id).where(
                Dish.restaurant_id == Restaurant.id,
                Dish.is_available.is_(True),
                Dish.name.ilike(search_pattern),
            )
            query = query.where(
                or_(
                    Restaurant.name.ilike(search_pattern),
                    Restaurant.cuisine.ilike(search_pattern),
                    dish_match.exists(),
                )
            )
        if min_rating is not None:
            query = query.where(Restaurant.rating >= min_rating)
        if vegetarian:
            veg_dishes = select(Dish.id).where(
                Dish.restaurant_id == Restaurant.id,
                Dish.veg_type.in_(["veg", "jain", "eggetarian"]),
            )
            query = query.where(veg_dishes.exists())
        if min_price is not None:
            query = query.where(Restaurant.price_band >= min_price)
        if max_price is not None:
            query = query.where(Restaurant.price_band <= max_price)

        total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
        restaurants = list(
            db.scalars(
                query.order_by(Restaurant.name, Restaurant.id)
                .offset((page - 1) * page_size)
                .limit(page_size)
            )
        )
        matching_dishes: dict[str, list[dict]] = {}
        if search:
            search_pattern = f"%{search.strip()}%"
            for restaurant in restaurants:
                dishes = db.scalars(
                    select(Dish)
                    .where(
                        Dish.restaurant_id == restaurant.id,
                        Dish.is_available.is_(True),
                        Dish.name.ilike(search_pattern),
                    )
                    .order_by(Dish.name, Dish.id)
                    .limit(5)
                )
                matching_dishes[restaurant.id] = [
                    {
                        "id": dish.id,
                        "name": dish.name,
                        "price": dish.price,
                        "veg_type": dish.veg_type,
                        "jain_friendly": dish.jain_friendly,
                        "allergens": dish.allergens,
                        "prep_minutes": dish.prep_minutes,
                        "profile_compatible": not dish_profile_conflicts(dish, user),
                    }
                    for dish in dishes
                ]
        return {
            "items": [
                {
                    "id": restaurant.id,
                    "name": restaurant.name,
                    "city": restaurant.city,
                    "cuisine": restaurant.cuisine,
                    "rating": restaurant.rating,
                    "price_band": restaurant.price_band,
                    "is_open": restaurant.is_open,
                    "open_hours": restaurant.open_hours,
                    **(
                        {"matching_dishes": matching_dishes[restaurant.id]}
                        if search
                        else {}
                    ),
                }
                for restaurant in restaurants
            ],
            "page": page,
            "page_size": page_size,
            "total": total,
            "pages": math.ceil(total / page_size) if total else 0,
        }


@mcp.tool(
    name="get_menu",
    description="Get a restaurant menu, defaulting to the authenticated user's saved city and flagging dishes that conflict with their saved diet or allergens.",
)
def get_menu(
    restaurant_id: Annotated[str, Field(min_length=1, max_length=16)],
    city: Annotated[str | None, Field(min_length=1, max_length=100)] = None,
    category: Annotated[str | None, Field(min_length=1, max_length=255)] = None,
    dietary_classification: Literal["veg", "nonveg", "jain", "eggetarian"] | None = None,
    page: Annotated[int, Field(ge=1)] = 1,
    page_size: Annotated[int, Field(ge=1, le=100)] = 20,
) -> dict:
    with SessionLocal() as db:
        user = _authenticated_user(db)
        restaurant = db.get(Restaurant, restaurant_id)
        if restaurant is None:
            raise ToolError("Restaurant not found")
        requested_city = city.strip() if city else user.city
        if restaurant.city.casefold() != requested_city.casefold():
            raise ToolError("Restaurant not found in the requested city")

        query = select(Dish).where(Dish.restaurant_id == restaurant_id)
        if category:
            category_value = category.strip().casefold()
            if category_value in {"veg", "nonveg", "jain", "eggetarian"}:
                query = filter_dishes_by_diet(
                    query, category_value, nonveg_all=False
                )
            else:
                query = query.where(Dish.name.ilike(f"%{category.strip()}%"))
        if dietary_classification:
            query = filter_dishes_by_diet(query, dietary_classification)

        total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
        dishes = list(
            db.scalars(
                query.order_by(Dish.name, Dish.id)
                .offset((page - 1) * page_size)
                .limit(page_size)
            )
        )
        return {
            "restaurant": {
                "id": restaurant.id,
                "name": restaurant.name,
                "is_open": restaurant.is_open,
            },
            "items": [
                {
                    "id": dish.id,
                    "name": dish.name,
                    "price": dish.price,
                    "is_available": dish.is_available,
                    "veg_type": dish.veg_type,
                    "jain_friendly": dish.jain_friendly,
                    "allergens": dish.allergens,
                    "spice_level": dish.spice_level,
                    "rating": dish.rating,
                    "prep_minutes": dish.prep_minutes,
                    "profile_compatible": not dish_profile_conflicts(dish, user),
                    "profile_conflicts": dish_profile_conflicts(dish, user),
                }
                for dish in dishes
            ],
            "page": page,
            "page_size": page_size,
            "total": total,
            "pages": math.ceil(total / page_size) if total else 0,
        }


@mcp.tool(
    name="add_to_cart",
    description="Add a dish to the authenticated user's cart after validating quantity, availability, saved diet, allergens, and single-restaurant cart rules.",
)
def add_to_cart(
    dish_id: Annotated[str, Field(min_length=1, max_length=16)],
    quantity: Annotated[int, Field(gt=0)],
) -> dict:
    with SessionLocal() as db:
        user = _authenticated_user(db)
        try:
            cart = add_cart_item(db, user, dish_id, quantity)
        except Exception as error:
            raise _tool_error(error) from None
        return {
            "cart_id": cart.id,
            "restaurant_id": cart.restaurant_id,
            "subtotal": cart.subtotal,
            "items": [
                {
                    "dish_id": item.dish_id,
                    "dish_name": item.dish_name,
                    "restaurant_id": item.restaurant_id,
                    "quantity": item.quantity,
                    "unit_price": item.unit_price,
                    "subtotal": item.subtotal,
                }
                for item in cart.items
            ],
        }


@mcp.tool(
    name="view_cart",
    description="View only the authenticated user's cart.",
)
def view_cart() -> dict:
    with SessionLocal() as db:
        user = _authenticated_user(db)
        try:
            cart = read_cart(db, user)
        except Exception as error:
            raise _tool_error(error) from None
        return {
            "cart_id": cart.id,
            "restaurant_id": cart.restaurant_id,
            "subtotal": cart.subtotal,
            "items": [
                {
                    "dish_id": item.dish_id,
                    "dish_name": item.dish_name,
                    "restaurant_id": item.restaurant_id,
                    "quantity": item.quantity,
                    "unit_price": item.unit_price,
                    "subtotal": item.subtotal,
                }
                for item in cart.items
            ],
        }


@mcp.tool(
    name="preview_order",
    description="Create a persisted, expiring checkout confirmation preview, including any required high-value warning. This never creates or clears an order.",
)
def preview_order() -> dict:
    with SessionLocal() as db:
        user = _authenticated_user(db)
        try:
            preview, confirmation_id = preview_confirmed_order(db, user)
        except Exception as error:
            raise _tool_error(error) from None
        return {
            "confirmation_id": confirmation_id,
            "restaurant": {
                "id": preview.restaurant_id,
                "name": preview.restaurant_name,
            },
            "delivery_address": preview.delivery_address,
            "items": [
                {
                    "dish_id": line.dish_id,
                    "dish_name": line.dish_name,
                    "quantity": line.quantity,
                    "unit_price": line.unit_price,
                    "subtotal": line.subtotal,
                }
                for line in preview.items
            ],
            "item_subtotal": preview.item_subtotal,
            "delivery_fee": preview.delivery_fee,
            "final_total": preview.final_total,
            "requires_high_value_confirmation": (
                preview.requires_high_value_confirmation
            ),
            "high_value_warning": preview.high_value_warning,
        }


@mcp.tool(
    name="acknowledge_high_value_order",
    description="Record a separate explicit acknowledgment of a high-value checkout warning before order confirmation.",
)
def acknowledge_high_value_order(
    confirmation_id: Annotated[str, Field(min_length=1, max_length=128)],
    acknowledged: bool,
) -> dict:
    with SessionLocal() as db:
        user = _authenticated_user(db)
        try:
            confirmation = acknowledge_high_value_confirmation(
                db, user, confirmation_id, acknowledged
            )
        except Exception as error:
            raise _tool_error(error) from None
        return {
            "acknowledged": confirmation.high_value_acknowledged_at is not None,
            "message": (
                "Acknowledgment recorded. The user must separately confirm the "
                "order before it can be placed."
            ),
        }


@mcp.tool(
    name="place_order",
    description="Place an order only with a valid, unexpired confirmation ID and confirmed=true after the user clearly approves the displayed preview. High-value orders also require a separately recorded acknowledgment.",
)
def place_order(
    confirmation_id: Annotated[str, Field(min_length=1, max_length=128)],
    confirmed: bool = False,
) -> dict:
    with SessionLocal() as db:
        user = _authenticated_user(db)
        try:
            order = place_confirmed_order(db, user, confirmation_id, confirmed)
        except Exception as error:
            raise _tool_error(error) from None
        restaurant = db.get(Restaurant, order.restaurant_id)
        return {
            "id": order.id,
            "status": order.status,
            "restaurant": {
                "id": restaurant.id if restaurant else order.restaurant_id,
                "name": restaurant.name if restaurant else None,
            },
            "delivery_address": order.delivery_address,
            "items": [
                {
                    "dish_id": item.dish_id,
                    "dish_name": item.dish_name,
                    "quantity": item.quantity,
                    "unit_price": item.unit_price,
                    "subtotal": item.subtotal,
                }
                for item in order.items
            ],
            "item_subtotal": order.item_subtotal,
            "delivery_fee": order.delivery_fee,
            "final_total": order.final_total,
            "created_at": order.created_at.isoformat(),
            "updated_at": order.updated_at.isoformat(),
        }


@mcp.tool(
    name="list_orders",
    description="List all orders owned by the authenticated user with full order IDs and useful status/details.",
)
def list_orders() -> dict:
    with SessionLocal() as db:
        user = _authenticated_user(db)
        orders = list(
            db.scalars(
                select(Order)
                .where(Order.user_id == user.id)
                .order_by(Order.created_at.desc())
            )
        )
        result = []
        for order in orders:
            restaurant = db.get(Restaurant, order.restaurant_id)
            result.append(
                {
                    "id": order.id,
                    "status": order.status,
                    "restaurant": {
                        "id": restaurant.id if restaurant else order.restaurant_id,
                        "name": restaurant.name if restaurant else None,
                    },
                    "delivery_address": order.delivery_address,
                    "items": [
                        {
                            "dish_id": item.dish_id,
                            "dish_name": item.dish_name,
                            "quantity": item.quantity,
                            "unit_price": item.unit_price,
                            "subtotal": item.subtotal,
                        }
                        for item in order.items
                    ],
                    "item_subtotal": order.item_subtotal,
                    "delivery_fee": order.delivery_fee,
                    "final_total": order.final_total,
                    "created_at": order.created_at.isoformat(),
                    "updated_at": order.updated_at.isoformat(),
                }
            )
        return {"orders": result, "total": len(result)}


@mcp.tool(
    name="track_order",
    description="Retrieve an order only if it belongs to the authenticated user.",
)
def track_order(order_id: Annotated[str, Field(min_length=1, max_length=36)]) -> dict:
    with SessionLocal() as db:
        user = _authenticated_user(db)
        order = db.scalar(
            select(Order).where(Order.id == order_id, Order.user_id == user.id)
        )
        if order is None:
            raise ToolError("Order not found")
        restaurant = db.get(Restaurant, order.restaurant_id)
        return {
            "id": order.id,
            "status": order.status,
            "restaurant": {
                "id": restaurant.id if restaurant else order.restaurant_id,
                "name": restaurant.name if restaurant else None,
                "is_open": restaurant.is_open if restaurant else None,
            },
            "delivery_address": order.delivery_address,
            "items": [
                {
                    "dish_id": item.dish_id,
                    "dish_name": item.dish_name,
                    "quantity": item.quantity,
                    "unit_price": item.unit_price,
                    "subtotal": item.subtotal,
                }
                for item in order.items
            ],
            "item_subtotal": order.item_subtotal,
            "delivery_fee": order.delivery_fee,
            "final_total": order.final_total,
            "created_at": order.created_at.isoformat(),
            "updated_at": order.updated_at.isoformat(),
        }


@mcp.tool(
    name="cancel_order",
    description="Cancel an eligible order owned by the authenticated user.",
)
def cancel_order_tool(order_id: Annotated[str, Field(min_length=1, max_length=36)]) -> dict:
    with SessionLocal() as db:
        user = _authenticated_user(db)
        order = db.scalar(
            select(Order).where(Order.id == order_id, Order.user_id == user.id)
        )
        if order is None:
            raise ToolError("Order not found")
        try:
            cancelled = cancel_order(db, order)
        except Exception as error:
            raise _tool_error(error) from None
        restaurant = db.get(Restaurant, cancelled.restaurant_id)
        return {
            "id": cancelled.id,
            "status": cancelled.status,
            "restaurant": {
                "id": restaurant.id if restaurant else cancelled.restaurant_id,
                "name": restaurant.name if restaurant else None,
            },
            "item_subtotal": cancelled.item_subtotal,
            "delivery_fee": cancelled.delivery_fee,
            "final_total": cancelled.final_total,
            "updated_at": cancelled.updated_at.isoformat(),
        }


def create_mcp_asgi_app():
    return mcp.streamable_http_app()


@asynccontextmanager
async def mcp_lifespan():
    async with mcp.session_manager.run():
        try:
            yield
        finally:
            mcp.session_manager._has_started = False
            mcp.session_manager._task_group = None
