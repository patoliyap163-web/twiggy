import hashlib
import json
import secrets
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app.models.cart import Cart, CartItem
from app.models.dish import Dish
from app.models.order import Order, OrderItem
from app.models.restaurant import Restaurant
from app.models.user import User
from app.config import get_settings
from app.models.confirmation import CheckoutConfirmation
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
HIGH_VALUE_THRESHOLD = 2000


def conflict(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_409_CONFLICT, detail=detail)


def dish_profile_conflicts(dish: Dish, user: User) -> list[dict[str, str]]:
    conflicts: list[dict[str, str]] = []
    diet = user.diet.casefold()
    diet_conflict = (
        (diet == "veg" and dish.veg_type.casefold() != "veg")
        or (diet == "jain" and not dish.jain_friendly)
        or (diet == "eggetarian" and dish.veg_type.casefold() == "nonveg")
    )
    if diet_conflict:
        conflicts.append(
            {
                "code": "DIET_CONFLICT",
                "message": (
                    f"DIET_CONFLICT: {dish.name} is not compatible with your "
                    f"saved {user.diet} diet"
                ),
            }
        )

    profile_allergens = {
        allergen.strip().casefold()
        for allergen in (user.allergens or [])
        if allergen.strip()
    }
    matched_allergens = sorted(
        {
            allergen.strip().casefold()
            for allergen in (dish.allergens or [])
            if allergen.strip().casefold() in profile_allergens
        }
    )
    if matched_allergens:
        conflicts.append(
            {
                "code": "ALLERGEN_CONFLICT",
                "message": (
                    f"ALLERGEN_CONFLICT: {dish.name} contains "
                    f"{', '.join(matched_allergens)}, which conflicts with your "
                    "profile allergens"
                ),
            }
        )
    return conflicts


def filter_dishes_by_diet(query, classification: str, *, nonveg_all: bool = True):
    if classification == "jain":
        return query.where(Dish.jain_friendly.is_(True))
    if classification == "veg":
        return query.where(Dish.veg_type == "veg")
    if classification == "eggetarian":
        return query.where(Dish.veg_type.in_(["veg", "egg"]))
    if classification == "nonveg" and not nonveg_all:
        return query.where(Dish.veg_type == "nonveg")
    return query


def _requires_high_value_confirmation(user: User, total: int) -> bool:
    return total > HIGH_VALUE_THRESHOLD or (
        user.default_budget is not None and total > user.default_budget
    )


def _high_value_warning(user: User, total: int) -> str | None:
    if not _requires_high_value_confirmation(user, total):
        return None
    if total > HIGH_VALUE_THRESHOLD and total > user.default_budget:
        return (
            f"Order total ₹{total:,} exceeds the ₹{HIGH_VALUE_THRESHOLD:,} "
            f"high-value threshold and your saved budget of "
            f"₹{user.default_budget:,.0f}. "
            "A separate acknowledgment is required before order confirmation."
        )
    if total > HIGH_VALUE_THRESHOLD:
        return (
            f"Order total ₹{total:,} exceeds the ₹{HIGH_VALUE_THRESHOLD:,} high-value "
            "threshold. A separate acknowledgment is required before order confirmation."
        )
    return (
        f"Order total ₹{total:,} exceeds your saved budget of "
        f"₹{user.default_budget:,.0f}. A separate acknowledgment is required before "
        "order confirmation."
    )


def _lock_cart(db: Session, cart: Cart) -> None:
    dialect = db.bind.dialect.name if db.bind is not None else "sqlite"
    if dialect == "sqlite":
        db.execute(
            update(Cart)
            .where(Cart.id == cart.id)
            .values(updated_at=datetime.now(UTC))
        )
    else:
        db.execute(
            select(Cart)
            .where(Cart.id == cart.id)
            .with_for_update()
        ).scalar_one_or_none()


def _invalidate_cart_confirmations(db: Session, cart: Cart) -> None:
    now = datetime.now(UTC)
    db.execute(
        update(CheckoutConfirmation)
        .where(
            CheckoutConfirmation.cart_id == cart.id,
            CheckoutConfirmation.consumed_at.is_(None),
        )
        .values(consumed_at=now)
    )


def _hash_confirmation_id(confirmation_id: str) -> str:
    return hashlib.sha256(confirmation_id.encode("utf-8")).hexdigest()


def _snapshot_hash(snapshot: dict) -> str:
    encoded = json.dumps(snapshot, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(encoded).hexdigest()


def _checkout_snapshot(
    cart: Cart,
    preview: "CheckoutPreview",
) -> dict:
    return {
        "cart_id": cart.id,
        "cart_version": cart.version,
        "restaurant_id": preview.restaurant_id,
        "delivery_address": preview.delivery_address,
        "item_subtotal": preview.item_subtotal,
        "delivery_fee": preview.delivery_fee,
        "final_total": preview.final_total,
        "requires_high_value_confirmation": preview.requires_high_value_confirmation,
        "high_value_warning": preview.high_value_warning,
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
    }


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
    profile = db.scalar(
        select(User)
        .where(User.id == user.id)
        .execution_options(populate_existing=True)
    )
    if profile is None or not profile.is_active:
        raise HTTPException(status_code=401, detail="Authenticated user profile not found")
    profile_conflicts = dish_profile_conflicts(dish, profile)
    if profile_conflicts:
        raise conflict(profile_conflicts[0]["message"])

    cart = get_or_create_cart(db, profile)
    _lock_cart(db, cart)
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
    cart.version += 1
    _invalidate_cart_confirmations(db, cart)
    db.commit()
    db.refresh(cart)
    return read_cart(db, profile)


def update_cart_item(db: Session, user: User, item_id: str, quantity: int) -> CartRead:
    if quantity <= 0:
        raise HTTPException(status_code=422, detail="Quantity must be greater than zero")
    cart = get_or_create_cart(db, user)
    _lock_cart(db, cart)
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
    cart.version += 1
    _invalidate_cart_confirmations(db, cart)
    db.commit()
    db.refresh(cart)
    return read_cart(db, user)


def remove_cart_item(db: Session, user: User, item_id: str) -> CartRead:
    cart = get_or_create_cart(db, user)
    _lock_cart(db, cart)
    item = db.scalar(
        select(CartItem).where(
            CartItem.cart_id == cart.id,
            (CartItem.id == item_id) | (CartItem.dish_id == item_id),
        )
    )
    if item is None:
        raise HTTPException(status_code=404, detail="Cart item not found")
    db.delete(item)
    cart.version += 1
    _invalidate_cart_confirmations(db, cart)
    db.commit()
    db.refresh(cart)
    return read_cart(db, user)


def clear_cart(db: Session, user: User) -> CartRead:
    cart = get_or_create_cart(db, user)
    _lock_cart(db, cart)
    db.execute(delete(CartItem).where(CartItem.cart_id == cart.id))
    cart.version += 1
    _invalidate_cart_confirmations(db, cart)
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
        requires_high_value_confirmation=_requires_high_value_confirmation(
            user, subtotal
        ),
        high_value_warning=_high_value_warning(user, subtotal),
    )


def preview_confirmed_order(db: Session, user: User, delivery_address: str | None = None) -> tuple[CheckoutPreview, str]:
    cart = get_or_create_cart(db, user)
    _lock_cart(db, cart)
    preview = build_checkout(db, user, delivery_address)
    snapshot = _checkout_snapshot(cart, preview)
    snapshot_hash = _snapshot_hash(snapshot)
    confirmation_id = secrets.token_urlsafe(32)
    now = datetime.now(UTC)
    expiry = now + timedelta(seconds=get_settings().confirmation_expiry_seconds)
    db.add(
        CheckoutConfirmation(
            confirmation_hash=_hash_confirmation_id(confirmation_id),
            user_id=user.id,
            cart_id=cart.id,
            cart_version=cart.version,
            restaurant_id=preview.restaurant_id,
            snapshot=snapshot,
            snapshot_hash=snapshot_hash,
            item_subtotal=preview.item_subtotal,
            delivery_fee=preview.delivery_fee,
            final_total=preview.final_total,
            delivery_address=preview.delivery_address,
            created_at=now,
            expires_at=expiry,
        )
    )
    db.commit()
    return preview, confirmation_id


def _validated_confirmation(
    db: Session,
    user: User,
    confirmation_id: str,
    now: datetime,
) -> tuple[Cart, CheckoutConfirmation, CheckoutPreview]:
    cart = db.scalar(select(Cart).where(Cart.user_id == user.id))
    if cart is None:
        raise HTTPException(status_code=400, detail="Cart is empty")
    _lock_cart(db, cart)

    confirmation = db.scalar(
        select(CheckoutConfirmation)
        .where(
            CheckoutConfirmation.confirmation_hash
            == _hash_confirmation_id(confirmation_id.strip())
        )
        .with_for_update()
    )
    if confirmation is None:
        raise HTTPException(status_code=404, detail="Confirmation is invalid")
    if confirmation.user_id != user.id:
        raise HTTPException(status_code=403, detail="Confirmation does not belong to this user")
    if confirmation.consumed_at is not None:
        raise HTTPException(status_code=409, detail="Confirmation has already been used")
    expires_at = confirmation.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=UTC)
    if expires_at <= now:
        raise HTTPException(status_code=410, detail="Confirmation has expired")
    if cart.version != confirmation.cart_version:
        raise HTTPException(status_code=409, detail="Cart has changed since checkout preview")

    preview = build_checkout(db, user)
    current_hash = _snapshot_hash(_checkout_snapshot(cart, preview))
    if (
        current_hash != confirmation.snapshot_hash
        or preview.restaurant_id != confirmation.restaurant_id
        or preview.delivery_address != confirmation.delivery_address
        or preview.item_subtotal != confirmation.item_subtotal
        or preview.delivery_fee != confirmation.delivery_fee
        or preview.final_total != confirmation.final_total
    ):
        raise HTTPException(
            status_code=409,
            detail="Checkout preview is stale; generate a new preview",
        )
    return cart, confirmation, preview


def acknowledge_high_value_confirmation(
    db: Session,
    user: User,
    confirmation_id: str,
    acknowledged: bool,
) -> CheckoutConfirmation:
    if not acknowledged:
        raise HTTPException(
            status_code=422,
            detail="Explicit high-value acknowledgment is required",
        )
    if not confirmation_id or not confirmation_id.strip():
        raise HTTPException(status_code=422, detail="A valid confirmation ID is required")

    now = datetime.now(UTC)
    transaction = db.begin() if not db.in_transaction() else db.begin_nested()
    try:
        with transaction:
            _, confirmation, preview = _validated_confirmation(
                db, user, confirmation_id, now
            )
            if not preview.requires_high_value_confirmation:
                raise HTTPException(
                    status_code=409,
                    detail="This checkout does not require high-value acknowledgment",
                )
            if confirmation.high_value_acknowledged_at is None:
                confirmation.high_value_acknowledged_at = now
                db.flush()
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise
    if db.in_transaction():
        db.commit()
    db.refresh(confirmation)
    return confirmation


def place_confirmed_order(
    db: Session,
    user: User,
    confirmation_id: str,
    confirmed: bool,
) -> Order:
    if not confirmed:
        raise HTTPException(
            status_code=422,
            detail="Explicit confirmation is required to place the order",
        )
    if not confirmation_id or not confirmation_id.strip():
        raise HTTPException(status_code=422, detail="A valid confirmation ID is required")

    now = datetime.now(UTC)

    transaction = db.begin() if not db.in_transaction() else db.begin_nested()
    try:
        with transaction:
            cart, confirmation, preview = _validated_confirmation(
                db, user, confirmation_id, now
            )
            if (
                preview.requires_high_value_confirmation
                and confirmation.high_value_acknowledged_at is None
            ):
                raise HTTPException(
                    status_code=409,
                    detail=(
                        "HIGH_VALUE_CONFIRMATION_REQUIRED: acknowledge the high-value "
                        "warning separately before placing this order"
                    ),
                )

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

            dialect = db.bind.dialect.name if db.bind is not None else "sqlite"
            expiry_query_now = (
                now.replace(tzinfo=None) if dialect == "sqlite" else now
            )
            consumed = db.execute(
                update(CheckoutConfirmation)
                .where(
                    CheckoutConfirmation.id == confirmation.id,
                    CheckoutConfirmation.consumed_at.is_(None),
                    CheckoutConfirmation.expires_at > expiry_query_now,
                )
                .values(consumed_at=now, order_id=order.id)
            )
            if consumed.rowcount != 1:
                raise HTTPException(status_code=409, detail="Confirmation has already been used")

            db.execute(delete(CartItem).where(CartItem.cart_id == cart.id))
            cart.version += 1
            db.flush()
            db.refresh(order)
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise
    if db.in_transaction():
        db.commit()
    db.refresh(order)
    return order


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
