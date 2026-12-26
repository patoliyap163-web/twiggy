# Twiggy Genie Architecture

## Architecture diagram

```text
React Frontend
     |
     v
FastAPI Commerce API <---- Gemini Genie Agent
     |                           |
     |                           v
     +----------------------> MCP tool handlers
                                    |
                                    v
                              Commerce services
                                    |
                                    v
                          SQLAlchemy / SQLite or PostgreSQL
```

## Component responsibilities

- `frontend`: React UI and user-facing streaming chat.
- `backend/app/api`: authenticated HTTP endpoints.
- `backend/app/services`: shared commerce business rules and transactions.
- `backend/app/models`: SQLAlchemy persistence.
- `backend/app/schemas`: Pydantic API contracts.
- `backend/app/agent`: Gemini conversation and MCP tool orchestration.
- `backend/app/mcp_server`: MCP tools and streamable HTTP transport.
- `backend/app/guardrails`: allergen, diet, ownership, restaurant, and confirmation checks.

## Gemini agent architecture

`POST /api/chat` resolves the authenticated user and bearer token, creates or
loads a user-owned conversation, and delegates reasoning to Gemini. Gemini only
receives MCP-discovered function declarations and may call only the allowlisted
MCP tools. The MCP client forwards the current user's bearer token and closes each
Streamable HTTP session after use.

Conversation messages and pending checkout previews are stored in SQLAlchemy
tables. Pending checkout state is bound to both user and conversation, stores a
confirmation ID hash, and contains the preview snapshot and expiry. A pending
preview is only placed after deterministic backend approval detection and a direct
MCP `place_order` call with `confirmed=true`. High-value previews require a separate
acknowledgment turn before the final approval turn. Cart or address changes
invalidate the existing pending preview, and the secure commerce confirmation
remains the final authority.

## Database schema

Phase 1 defines:

- `restaurants`: official restaurant fields and one-to-many dishes.
- `dishes`: official dish fields, JSON allergen list, restaurant foreign key.

`users` stores a UUID id, normalized unique email, Argon2id password hash,
address/city, diet, JSON allergens, default budget, active state, and UTC
creation/update timestamps. Diet and positive-budget checks are enforced at the
database layer. Email is unique/indexed, and city/diet are indexed for profile
and future discovery queries.

Phase 3 adds:

- `carts` and `cart_items`: one cart per user, positive quantities, and unique dish lines.
- `orders` and `order_items`: owner and restaurant relationships, immutable item price snapshots,
  delivery totals, timestamps, and lifecycle status constraints.
- `checkout_confirmations`: expiring, one-use snapshots that bind checkout approval
  and any high-value acknowledgment to the user's cart and profile budget.

## API communication

The frontend calls FastAPI over HTTP/JSON. Genie and external MCP clients call
the same commerce services through MCP tool handlers.

## MCP tool flow

The official MCP Python SDK exposes a Streamable HTTP ASGI application mounted by
FastAPI at `/mcp/`. Its `TokenVerifier` decodes the existing JWT, verifies expiry
and token type, and resolves an active user from the database. The SDK stores the
authenticated access-token context per request; protected tool handlers resolve
the user ID only from that context and never accept it as a tool argument.

The MCP session manager is started by the FastAPI application lifespan. MCP tools
open independent SQLAlchemy sessions and reuse the commerce service for cart
mutations and reads.

Implemented MCP tools are:

- `search_restaurants`
- `get_menu`
- `add_to_cart`
- `view_cart`
- `preview_order`
- `acknowledge_high_value_order`
- `place_order`
- `list_orders`
- `track_order`
- `cancel_order`

`preview_order` creates a database-backed checkout confirmation containing a
hashed confirmation ID, owner, cart version, restaurant, exact snapshot, totals,
delivery address, creation time, and expiry. The cart and confirmation are
versioned and snapshot-hashed. Cart mutations invalidate outstanding confirmations.
Profile address changes invalidate outstanding confirmations. Placement rechecks
the full current checkout and re-locks or writes-locks the cart, so stale previews
cannot race past cart changes.

When a checkout total exceeds ₹2,000 or the user's saved budget, the preview
contains a warning and requires a separate acknowledgment recorded against that
confirmation. The order still requires a later explicit approval. Both steps
revalidate the preview and the current budget; a stale preview cannot reuse an
acknowledgment.

Order placement and confirmation consumption occur in one SQLAlchemy transaction.
An atomic conditional update consumes the confirmation only after the order and
items are created; replay attempts fail because `consumed_at` is set. If any
database operation fails, the transaction rolls back confirmation consumption,
order items, and cart clearing.

## Authentication design

Signup normalizes email, validates profile fields, hashes the password using
Argon2id, and stores the resulting digest. Login uses the same verification
routine and returns a JWT only for a valid active account. JWT signing uses the
environment-only `JWT_SECRET_KEY`; no secret is committed in the repository.
Tokens contain the user id as `sub`, an issued-at time, a 60-minute expiry, and
an access-token type. Auth dependencies verify the signature/expiry and resolve
an active user from the database.

Every `POST /api/eval/token` request generates a new UUID identity and unique
internal email, stores the supplied dietary profile, and returns a regular access
token in the competition's `{"token":"..."}` response shape. Evaluation users
receive an unexposed random password hash; no evaluator credentials are needed.
Authenticated profile endpoints operate only on the user resolved from the
bearer token.

## Confirmation flow

Preview creates a short-lived database-backed confirmation ID. Placement validates
ownership, expiry, restaurant, cart contents, totals, and any required high-value
acknowledgment before creating an order.

## Guardrail implementation

The backend enforces diet compatibility, allergen exclusions, Jain rules, closed
restaurants, order totals, high-value acknowledgment, confirmation ownership/expiry,
and cross-user access independently of model instructions. Menu discovery applies
correct Jain/eggetarian/vegetarian filtering and flags dishes that conflict with the
authenticated profile.

## Technical trade-offs

- SQLite enables a zero-service local setup; PostgreSQL is used for production.
- SQLite concurrent checkout and replay behavior has been tested locally. Live PostgreSQL integration testing remains outstanding; PostgreSQL placement uses row locking and the same conditional confirmation update.
- SQLAlchemy JSON fields preserve portable allergen lists and JSONB on PostgreSQL.
- Official dataset ids are retained as primary keys for competition compatibility.
