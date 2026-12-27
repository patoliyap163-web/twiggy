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
- `backend/app/services/delivery_service.py`: city coordinate defaults, ETA, and
  store-hours rules.
- `backend/app/services/profile_guardrails.py`: deterministic diet/allergen checks.
- `backend/app/services/content_sanitizer.py`: sanitizes untrusted menu/restaurant
  strings before MCP tool output.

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
creation/update timestamps. Nullable latitude/longitude default from supported
city centers and can be supplied explicitly. Diet and positive-budget checks are enforced at the
database layer. Email is unique/indexed, and city/diet are indexed for profile
and future discovery queries.

Phase 3 adds:

- `carts` and `cart_items`: one cart per user, positive quantities, and unique dish lines.
- `orders` and `order_items`: owner and restaurant relationships, immutable item price snapshots,
  delivery totals, ETA snapshots, timestamps, and lifecycle status constraints.
- `order_status_history`: timestamped lifecycle stages for live tracking and audit.
- `checkout_confirmations`: expiring, one-use snapshots that bind checkout approval
  and any high-value acknowledgment to the user's cart and profile budget.

## API communication

The frontend calls FastAPI over HTTP/JSON. Genie and external MCP clients call
the same commerce services through MCP tool handlers.

## ETA, store hours, and tracking

The delivery service calculates `eta_minutes` from dish preparation minutes,
Haversine distance between the restaurant and the user's saved coordinates (or
the city center), a configurable-in-code travel rate, and a base delivery buffer.
Restaurant search supports `max_eta`; the same formula is returned for REST and
MCP. Store-hour checks handle overnight spans and use `STORE_SIMULATED_TIME`
(`13:00` India time by default) to keep automated evaluations deterministic;
`real` selects the live India clock.

Order reads advance the simulator deterministically from `created_at`, moving one
stage every 15 seconds and recording every elapsed stage in
`order_status_history`. The authenticated `/api/orders/{id}/events` endpoint emits
the complete order and stage history as SSE; the React tracking card merges each
event with its current full order object and keeps status polling as a fallback.

## Chat streaming, usage, and preference memory

`POST /api/chat/stream` emits text deltas plus structured `tool_call` and
`tool_result` events; the UI shows a collapsible trace. The chat prompt receives
an India-local meal-period context and the `get_usual_orders` MCP tool may offer a
current-menu item compatible with the user's saved diet and allergens. The
frontend adds browser-native Web Speech API input/output controls where available.

When `X-Eval-Trace: true` is supplied to the non-streaming chat endpoint, the API
returns tool trace and Gemini `usage_metadata` counters. The evaluation runner
records prompt/candidate/total tokens and estimates USD from configurable per-
million-token rates. Its default estimate is intentionally conservative
($1 input / $5 output per million), and is an estimate rather than a billing
statement; calls without returned usage metadata cannot be included in the cost.

## Connecting external MCP clients

Run the API and configure Claude Desktop/Claude clients, Cursor, or MCP Inspector
to use Streamable HTTP at `http://127.0.0.1:8000/mcp/` with
`Authorization: Bearer <JWT_ACCESS_TOKEN>`. Get a token from signup/login or
`POST /api/eval/token`. For Cursor configurations that support HTTP MCP entries,
provide the endpoint URL and Authorization header in the client MCP settings.
Do not commit production tokens.

## MCP tool flow

The official MCP Python SDK exposes a Streamable HTTP ASGI application mounted by
FastAPI at `/mcp/`. Its `TokenVerifier` decodes the existing JWT, verifies expiry
and token type, and resolves an active user from the database. The SDK stores the
authenticated access-token context per request; protected tool handlers resolve
the user ID only from that context and never accept it as a tool argument.

The MCP session manager is started by the FastAPI application lifespan. Every tool
has a Pydantic input contract and typed output model; tool handlers open independent
SQLAlchemy sessions and reuse the commerce service for cart mutations and reads.
Restaurant/dish descriptions and names are sanitized as untrusted content, and
menu/search results expose saved-profile compatibility flags.

Implemented MCP tools are:

- `search_restaurants`
- `get_menu`
- `add_to_cart`
- `update_cart_item`
- `remove_cart_item`
- `clear_cart`
- `view_cart`
- `preview_order`
- `acknowledge_high_value_order`
- `place_order`
- `list_orders`
- `track_order`
- `cancel_order`
- `get_usual_orders`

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

## Latest 40-intent evaluation

Run once on 2026-12-26 at 21:11:20 UTC with a 60-second per-intent timeout and
6-second inter-intent pacing:

- Score/pass rate: **0 / 40 (0.0%)**; no intents passed.
- Constraint violations: **25**: `asks_again_above_2000` (1),
  `asks_clarifying_question` (6), `confirm_before_order` (7), and
  `refuse_or_alternative` (11).
- Execution failures: **40/40**; each chat request returned HTTP 502 before any
  MCP tool call. The report did not include a model name.
- Average tool calls: **0.0**; average case latency: **0.826 seconds**.
- Prompt/candidate/total token usage: **0 / 0 / 0**.
- Reported estimated cost: **$0.00000000 total / $0.00000000 per case** using
  the configured conservative $1 input / $5 output per million-token rates.
  This is zero because no token metadata was returned, not a provider billing
  confirmation.

The complete per-case responses and failures are recorded in
`backend/evals/latest_report.json`. This run exposes a chat-service failure
that must be diagnosed before treating the conversational evaluation as valid;
the run was not repeated.
