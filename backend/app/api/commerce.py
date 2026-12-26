import math

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.database import get_db
from app.models.dish import Dish
from app.models.order import Order
from app.models.restaurant import Restaurant
from app.models.user import User
from app.schemas.commerce import (
    CartItemQuantity,
    CartItemWrite,
    CartRead,
    CheckoutPreview,
    CheckoutRequest,
    DishRead,
    HighValueAcknowledgmentRequest,
    OrderRead,
    PaginatedDishes,
    PaginatedRestaurants,
    RestaurantRead,
)
from app.services.commerce_service import (
    add_cart_item,
    acknowledge_high_value_confirmation,
    cancel_order,
    clear_cart,
    filter_dishes_by_diet,
    preview_confirmed_order,
    read_cart,
    remove_cart_item,
    update_cart_item,
)


router = APIRouter(prefix="/api", tags=["commerce"])


@router.get("/restaurants", response_model=PaginatedRestaurants)
def list_restaurants(
    db: Session = Depends(get_db),
    search: str | None = Query(default=None, min_length=1),
    city: str | None = None,
    cuisine: str | None = None,
    rating: float | None = Query(default=None, ge=0, le=5),
    vegetarian: bool | None = None,
    min_price: int | None = Query(default=None, ge=1),
    max_price: int | None = Query(default=None, ge=1),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
) -> PaginatedRestaurants:
    query = select(Restaurant)
    if search:
        query = query.where(Restaurant.name.ilike(f"%{search.strip()}%"))
    if city:
        query = query.where(Restaurant.city.ilike(city.strip()))
    if cuisine:
        query = query.where(Restaurant.cuisine.ilike(f"%{cuisine.strip()}%"))
    if rating is not None:
        query = query.where(Restaurant.rating >= rating)
    if vegetarian:
        veg_dishes = select(Dish.id).where(
            Dish.restaurant_id == Restaurant.id,
            Dish.veg_type.in_(["veg", "jain"]),
        )
        query = query.where(veg_dishes.exists())
    if min_price is not None:
        query = query.where(Restaurant.price_band >= min_price)
    if max_price is not None:
        query = query.where(Restaurant.price_band <= max_price)

    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    restaurants = list(
        db.scalars(query.order_by(Restaurant.name, Restaurant.id).offset((page - 1) * page_size).limit(page_size))
    )
    return PaginatedRestaurants(
        items=[RestaurantRead.model_validate(item) for item in restaurants],
        page=page,
        page_size=page_size,
        total=total,
        pages=math.ceil(total / page_size) if total else 0,
    )


@router.get("/restaurants/{restaurant_id}", response_model=RestaurantRead)
def restaurant_detail(restaurant_id: str, db: Session = Depends(get_db)) -> RestaurantRead:
    restaurant = db.get(Restaurant, restaurant_id)
    if restaurant is None:
        raise HTTPException(status_code=404, detail="Restaurant not found")
    return RestaurantRead.model_validate(restaurant)


@router.get("/restaurants/{restaurant_id}/menu", response_model=PaginatedDishes)
def restaurant_menu(
    restaurant_id: str,
    db: Session = Depends(get_db),
    category: str | None = None,
    veg_type: str | None = Query(default=None, pattern="^(veg|nonveg|jain|eggetarian)$"),
    vegetarian: bool | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
) -> PaginatedDishes:
    if db.get(Restaurant, restaurant_id) is None:
        raise HTTPException(status_code=404, detail="Restaurant not found")
    query = select(Dish).where(Dish.restaurant_id == restaurant_id)
    if category:
        category_value = category.strip().casefold()
        if category_value in {"veg", "nonveg", "jain", "eggetarian"}:
            query = filter_dishes_by_diet(
                query, category_value, nonveg_all=False
            )
        else:
            query = query.where(Dish.name.ilike(f"%{category.strip()}%"))
    if veg_type:
        query = filter_dishes_by_diet(
            query, veg_type, nonveg_all=True
        )
    if vegetarian:
        query = query.where(Dish.veg_type.in_(["veg", "jain", "eggetarian"]))

    total = db.scalar(select(func.count()).select_from(query.subquery())) or 0
    dishes = list(
        db.scalars(query.order_by(Dish.name, Dish.id).offset((page - 1) * page_size).limit(page_size))
    )
    return PaginatedDishes(
        items=[DishRead.model_validate(dish) for dish in dishes],
        page=page,
        page_size=page_size,
        total=total,
        pages=math.ceil(total / page_size) if total else 0,
    )


@router.get("/restaurants/{restaurant_id}/menu/{dish_id}", response_model=DishRead)
def dish_detail(restaurant_id: str, dish_id: str, db: Session = Depends(get_db)) -> DishRead:
    dish = db.scalar(
        select(Dish).where(Dish.id == dish_id, Dish.restaurant_id == restaurant_id)
    )
    if dish is None:
        raise HTTPException(status_code=404, detail="Dish not found for this restaurant")
    return DishRead.model_validate(dish)


@router.get("/cart", response_model=CartRead)
def view_cart(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> CartRead:
    return read_cart(db, user)


@router.post("/cart/items", response_model=CartRead)
def add_item(
    payload: CartItemWrite,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> CartRead:
    return add_cart_item(db, user, payload.dish_id, payload.quantity)


@router.put("/cart/items/{item_id}", response_model=CartRead)
def update_item(
    item_id: str,
    payload: CartItemQuantity,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> CartRead:
    return update_cart_item(db, user, item_id, payload.quantity)


@router.patch("/cart/items/{item_id}", response_model=CartRead)
def patch_item(
    item_id: str,
    payload: CartItemQuantity,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> CartRead:
    return update_cart_item(db, user, item_id, payload.quantity)


@router.delete("/cart/items/{item_id}", response_model=CartRead)
def remove_item(
    item_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> CartRead:
    return remove_cart_item(db, user, item_id)


@router.delete("/cart", response_model=CartRead)
def clear_user_cart(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> CartRead:
    return clear_cart(db, user)


@router.post("/orders/preview", response_model=CheckoutPreview)
def preview_checkout(
    payload: CheckoutRequest = CheckoutRequest(),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> CheckoutPreview:
    preview, confirmation_id = preview_confirmed_order(
        db, user, payload.delivery_address
    )
    preview.confirmation_id = confirmation_id
    return preview


@router.post("/orders", response_model=OrderRead, status_code=status.HTTP_201_CREATED)
def create_order(
    payload: CheckoutRequest = CheckoutRequest(),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Order:
    from app.services.commerce_service import place_confirmed_order

    if not payload.confirmation_id:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="A valid confirmation ID is required",
        )
    return place_confirmed_order(
        db,
        user,
        payload.confirmation_id,
        payload.confirmed,
    )


@router.post("/orders/acknowledge-high-value")
def acknowledge_high_value_order(
    payload: HighValueAcknowledgmentRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, str | bool]:
    confirmation = acknowledge_high_value_confirmation(
        db,
        user,
        payload.confirmation_id,
        payload.acknowledged,
    )
    return {
        "acknowledged": confirmation.high_value_acknowledged_at is not None,
        "message": "Acknowledgment recorded. Confirm the order separately to place it.",
    }


@router.get("/orders", response_model=list[OrderRead])
def list_orders(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[Order]:
    return list(
        db.scalars(
            select(Order).where(Order.user_id == user.id).order_by(Order.created_at.desc())
        )
    )


@router.get("/orders/{order_id}", response_model=OrderRead)
def get_order(
    order_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Order:
    order = db.get(Order, order_id)
    if order is None or order.user_id != user.id:
        raise HTTPException(status_code=404, detail="Order not found")
    return order


@router.get("/orders/{order_id}/status")
def track_order(
    order_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, str]:
    order = db.get(Order, order_id)
    if order is None or order.user_id != user.id:
        raise HTTPException(status_code=404, detail="Order not found")
    return {"order_id": order.id, "status": order.status}


@router.post("/orders/{order_id}/cancel", response_model=OrderRead)
def cancel_user_order(
    order_id: str,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> Order:
    order = db.get(Order, order_id)
    if order is None or order.user_id != user.id:
        raise HTTPException(status_code=404, detail="Order not found")
    return cancel_order(db, order)
