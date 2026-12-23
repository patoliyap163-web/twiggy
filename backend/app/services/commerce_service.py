from fastapi import HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models.cart import Cart, CartItem
from app.models.dish import Dish
from app.models.order import Order, OrderItem
from app.models.restaurant import Restaurant
from app.models.user import User
from app.schemas.commerce import (
    CartItemRead,
    CartRead,
    CheckoutLine,
    CheckoutPreview,
)


LIFECYCLE = {
    "PLACED": "ACCEPTED",
    "ACCEPTED": "PREPARING",
    "PREPARING": "OUT_FOR_DELIVERY",
    "OUT_FOR_DELIVERY": "DELIVERED",
}
CANCELLABLE = {"PLACED", "ACCEPTED", "PREPARING"}


def conflict(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_409_CONFLICT, detail=detail)


def get_or_create_cart(db: Session, user: User) -> Cart:
    cart = db.scalar(select(Cart).where(Cart.user_id == user.id))
    if cart is None:
        cart = Cart(user_id=user.id)
        db.add(cart)
        db.flush()
    return cart


def cart_snapshot(db: Session, cart: Cart) -> tuple[str | None, list[tuple[CartItem, Dish]], int]:
    restaurant_id: str | None = None
    lines: list[tuple[CartItem, Dish]] = []
    subtotal = 0
    for item in list(cart.items):
        dish = db.get(Dish, item.dish_id)
        if dish is None:
            raise HTTPException(status_code=404, detail="Dish no longer exists")
        lines.append((item, dish))
        subtotal += dish.price * item.quantity
        if restaurant_id is None:
            restaurant_id = dish.restaurant_id
        elif restaurant_id != dish.restaurant_id:
            raise conflict("Cart contains dishes from multiple restaurants")
    return restaurant_id, lines, subtotal


def read_cart(db: Session, user: User) -> CartRead:
    cart = get_or_create_cart(db, user)
    restaurant_id, lines, subtotal = cart_snapshot(db, cart)
    items = [
        CartItemRead(
            id=item.id,
            dish_id=dish.id,
            dish_name=dish.name,
            restaurant_id=dish.restaurant_id,
            quantity=item.quantity,
            unit_price=dish.price,
            subtotal=dish.price * item.quantity,
        )
        for item, dish in lines
    ]
    return CartRead(id=cart.id, restaurant_id=restaurant_id, items=items, subtotal=subtotal)


def add_cart_item(db: Session, user: User, dish_id: str, quantity: int) -> CartRead:
    if quantity <= 0:
        raise HTTPException(status_code=422, detail="Quantity must be greater than zero")
    dish = db.get(Dish, dish_id)
    if dish is None:
        raise HTTPException(status_code=404, detail="Dish not found")
    if not dish.is_available:
        raise conflict("Dish is unavailable")
    restaurant = db.get(Restaurant, dish.restaurant_id)
    if restaurant is None:
        raise HTTPException(status_code=404, detail="Restaurant not found")

    cart = get_or_create_cart(db, user)
    current_restaurant, _, _ = cart_snapshot(db, cart)
    if current_restaurant is not None and current_restaurant != dish.restaurant_id:
        raise conflict("Cart already contains dishes from another restaurant")

    existing = db.scalar(
        select(CartItem).where(CartItem.cart_id == cart.id, CartItem.dish_id == dish_id)
    )
    if existing:
        existing.quantity += quantity
    else:
        db.add(CartItem(cart_id=cart.id, dish_id=dish_id, quantity=quantity))
    db.commit()
    db.refresh(cart)
    return read_cart(db, user)


def update_cart_item(db: Session, user: User, item_id: str, quantity: int) -> CartRead:
    if quantity <= 0:
        raise HTTPException(status_code=422, detail="Quantity must be greater than zero")
    cart = get_or_create_cart(db, user)
    item = db.scalar(
        select(CartItem).where(
            CartItem.cart_id == cart.id,
            (CartItem.id == item_id) | (CartItem.dish_id == item_id),
        )
    )
    if item is None:
        raise HTTPException(status_code=404, detail="Cart item not found")
    dish = db.get(Dish, item.dish_id)
    if dish is None or not dish.is_available:
        raise conflict("Dish is unavailable")
    item.quantity = quantity
    db.commit()
    db.refresh(cart)
    return read_cart(db, user)


def remove_cart_item(db: Session, user: User, item_id: str) -> CartRead:
    cart = get_or_create_cart(db, user)
    item = db.scalar(
        select(CartItem).where(
            CartItem.cart_id == cart.id,
            (CartItem.id == item_id) | (CartItem.dish_id == item_id),
        )
    )
    if item is None:
        raise HTTPException(status_code=404, detail="Cart item not found")
    db.delete(item)
    db.commit()
    db.refresh(cart)
    return read_cart(db, user)


def clear_cart(db: Session, user: User) -> CartRead:
    cart = get_or_create_cart(db, user)
    db.execute(delete(CartItem).where(CartItem.cart_id == cart.id))
    db.commit()
    db.refresh(cart)
    return read_cart(db, user)


def build_checkout(db: Session, user: User, delivery_address: str | None = None) -> CheckoutPreview:
    cart = get_or_create_cart(db, user)
    restaurant_id, lines, subtotal = cart_snapshot(db, cart)
    if not lines:
        raise HTTPException(status_code=400, detail="Cart is empty")
    if restaurant_id is None:
        raise HTTPException(status_code=400, detail="Cart is empty")

    restaurant = db.get(Restaurant, restaurant_id)
    if restaurant is None:
        raise HTTPException(status_code=404, detail="Restaurant not found")
    if not restaurant.is_open:
        raise conflict("Restaurant is closed and cannot accept orders")

    checkout_lines = []
    for item, dish in lines:
        if not dish.is_available:
            raise conflict(f"Dish '{dish.name}' is unavailable")
        checkout_lines.append(
            CheckoutLine(
                dish_id=dish.id,
                dish_name=dish.name,
                quantity=item.quantity,
                unit_price=dish.price,
                subtotal=dish.price * item.quantity,
            )
        )
    address = (delivery_address or user.address).strip()
    if not address:
        raise HTTPException(status_code=422, detail="A delivery address is required")

    return CheckoutPreview(
        restaurant_id=restaurant.id,
        restaurant_name=restaurant.name,
        delivery_address=address,
        items=checkout_lines,
        item_subtotal=subtotal,
        delivery_fee=0,
        final_total=subtotal,
    )


def place_order(db: Session, user: User, delivery_address: str | None = None) -> Order:
    preview = build_checkout(db, user, delivery_address)
    cart = get_or_create_cart(db, user)

    order = Order(
        user_id=user.id,
        restaurant_id=preview.restaurant_id,
        status="PLACED",
        item_subtotal=preview.item_subtotal,
        delivery_fee=preview.delivery_fee,
        final_total=preview.final_total,
        delivery_address=preview.delivery_address,
    )
    db.add(order)
    db.flush()
    for line in preview.items:
        db.add(
            OrderItem(
                order_id=order.id,
                dish_id=line.dish_id,
                dish_name=line.dish_name,
                unit_price=line.unit_price,
                quantity=line.quantity,
                subtotal=line.subtotal,
            )
        )
    db.execute(delete(CartItem).where(CartItem.cart_id == cart.id))
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(order)
    return order


def transition_order_status(db: Session, order: Order, new_status: str) -> Order:
    if order.status == "DELIVERED":
        raise conflict("Delivered orders cannot change status")
    if order.status == "CANCELLED":
        raise conflict("Cancelled orders cannot change status")
    if new_status not in {"ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"}:
        raise HTTPException(status_code=422, detail="Invalid order status transition")
    if LIFECYCLE.get(order.status) != new_status:
        raise conflict(
            f"Invalid transition from {order.status} to {new_status}; lifecycle stages cannot be skipped"
        )
    order.status = new_status
    db.commit()
    db.refresh(order)
    return order


def cancel_order(db: Session, order: Order) -> Order:
    if order.status == "DELIVERED":
        raise conflict("Delivered orders cannot be cancelled")
    if order.status == "CANCELLED":
        raise conflict("Order is already cancelled")
    if order.status not in CANCELLABLE:
        raise conflict(f"Order in status {order.status} cannot be cancelled")
    order.status = "CANCELLED"
    db.commit()
    db.refresh(order)
    return order
