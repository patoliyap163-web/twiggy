# Twiggy Genie

## Project overview

Twiggy Genie is an AI-powered food ordering platform with a FastAPI commerce API,
SQLAlchemy/PostgreSQL persistence, a Gemini conversational agent, and an official
MCP Python server using streamable HTTP.

## Implemented features

- Official dataset inspection and validation
- 120-restaurants / 3,000-dishes SQLAlchemy foundation
- Reproducible SQLite/PostgreSQL seed script
- FastAPI health endpoint
- User signup, login, and authenticated profile management
- Argon2id password hashing and expiring JWT access tokens
- Fresh evaluation users from `POST /api/eval/token`
- Restaurant discovery and menu filtering
- Authenticated carts, checkout previews, orders, and lifecycle tracking
- Deterministic diet/allergen cart guardrails and high-value checkout acknowledgment
- Authenticated MCP server foundation with Streamable HTTP at `/mcp`
- MCP tools for discovery, menus, carts, checkout, tracking, and cancellation
- Gemini-powered authenticated chat with persisted, user-owned conversations

## Planned features

- Further frontend integration

## Technology stack

- React, Vite, JavaScript, Tailwind CSS
- Python, FastAPI, SQLAlchemy, Pydantic
- Google Gemini via `google-genai`
- Official MCP Python SDK with streamable HTTP
- SQLite locally and PostgreSQL in production
- Pytest and Python evaluation scripts

## Local setup

```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy ..\.env.example ..\.env
python seed_database.py --reset
uvicorn app.main:app --reload
```

## Environment variables

See `.env.example`. Never commit real API keys or secrets.

## Database seeding

The seeder reads the official JSON dataset preserved in `dataset/`:

```powershell
cd backend
python seed_database.py --reset
```

The seeding is reproducible and retains the official ids, including `R001` and
`D0001`.

## Test instructions

```powershell
cd backend
pytest -q
```

## Authentication API

Configure a strong JWT signing secret in `.env` before issuing tokens:

```powershell
python -c "import secrets; print(secrets.token_urlsafe(32))"
```

Set the printed value as `JWT_SECRET_KEY`. Access tokens expire after 60 minutes.
Passwords are hashed with Argon2id and never stored as plaintext.

### Sign up

`POST /api/auth/signup`

```json
{
  "name": "Test User",
  "email": "test@example.com",
  "password": "SecurePassword123",
  "address": "Example address",
  "city": "Bengaluru",
  "diet": "veg",
  "allergens": ["peanuts"],
  "budget": 500
}
```

Returns `201` with `access_token`, `token_type`, and basic `user` profile data.
Duplicate email addresses return `409`.

### Log in

`POST /api/auth/login` accepts `{"email":"test@example.com","password":"..."}`.
Invalid credentials return `401`.

### Read and update profile

- `GET /api/auth/me` returns the profile for the bearer-token owner.
- `PUT /api/auth/me` accepts profile fields to update, such as
  `{"diet":"jain","allergens":["peanuts"],"budget":700}`.

Send the token as `Authorization: Bearer <access_token>`. Profiles are selected
from the token's subject; clients cannot choose another user's profile id.

### Obtain an evaluation token

`POST /api/eval/token` accepts the competition profile format:

```json
{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}
```

All fields are optional. Defaults are `diet="veg"`, `allergens=[]`,
`city="Bengaluru"`, and `budget=2000`; explicit `null` city/budget values use
the same defaults because persisted profiles require both values. The endpoint
creates a new, distinct user for every request and returns exactly
`{"token":"JWT_ACCESS_TOKEN"}`. This standard access token works with authenticated
API, chat, and MCP operations. The generated user has no public signup credentials.

## MCP client configuration

The official MCP SDK server is mounted in FastAPI at `/mcp/`. The endpoint requires
`Authorization: Bearer <JWT_ACCESS_TOKEN>` and resolves the active user from the
existing JWT subject. Missing, malformed, expired, or inactive-user credentials
are rejected.

Start the server locally:

```powershell
cd backend
$env:JWT_SECRET_KEY="replace-with-at-least-32-random-bytes"
python -m uvicorn app.main:app --reload
```

Connect an MCP client to `http://127.0.0.1:8000/mcp/` with the access token from
signup, login, or `/api/eval/token`.

Available MCP tools:

- `search_restaurants`: search and filter restaurants.
- `get_menu`: retrieve a restaurant menu and dish dietary details.
- `add_to_cart`: add a dish to the current user's cart.
- `view_cart`: view the current user's cart.
- `preview_order`: calculate and persist an expiring checkout preview.
- `acknowledge_high_value_order`: separately acknowledge a high-value checkout warning.
- `place_order`: place an order only with the returned confirmation ID and `confirmed=true`.
- `track_order`: retrieve an owned order and its status.
- `cancel_order`: cancel an eligible owned order.
- `list_orders`: list orders owned by the authenticated user.

Checkout previews are persistent database confirmations and expire after
`CONFIRMATION_EXPIRY_SECONDS` (15 minutes by default). The raw confirmation ID
is returned once to the preview caller (REST or MCP); only a SHA-256 hash is stored. `place_order`
requires explicit `confirmed=true` and a valid, unconsumed, unexpired preview.
If the total exceeds ₹2,000 or the user's saved budget, the preview also requires a
separate acknowledgment through `acknowledge_high_value_order` before the user can
confirm placement. The user must then separately approve the same preview through
`place_order`. The REST API exposes the equivalent
`POST /api/orders/acknowledge-high-value` step. Cart, price, restaurant, address,
and total changes invalidate stale previews; changes to the saved budget that
alter the preview warning or high-value requirement also invalidate it.
Local concurrency and replay protection are verified against SQLite. Live PostgreSQL integration testing remains outstanding for production deployment verification.

Set `CHECKOUT_CONFIRMATION_ENCRYPTION_KEY` to a Fernet key generated with:

```powershell
python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

The key must remain server-side and stable across application restarts. Do not reuse
the JWT or Gemini keys. Keep it in the deployment secret manager and back up the key
with its database. Legacy `pending_checkouts` rows containing plaintext
`confirmation_id` in preview JSON are not interpreted as encrypted and are invalidated
rather than accepted. Pending previews created with this implementation store the
encrypted ID separately and store a sanitized preview JSON for chat/Gemini.
Key rotation requires re-encrypting existing pending rows before changing the key;
otherwise pending placements fail safely because encrypted IDs cannot be decrypted.

At startup, PostgreSQL also runs an idempotent compatibility migration that adds
`pending_checkouts.encrypted_confirmation_id` if the table exists and the column is
missing. It invalidates legacy rows whose JSON preview still contains
`confirmation_id`. It does not delete users, restaurants, dishes, carts, orders,
conversations, or unrelated pending-checkout records. No live PostgreSQL server
was available in the test environment, so PostgreSQL migration coverage is
simulated and structural rather than a live database integration test.

## Gemini chat API

Configure `GEMINI_API_KEY`, `GEMINI_MODEL`, and `MCP_URL` before using the agent.
`GEMINI_MODEL` defaults to `gemini-2.5-flash` and `MCP_URL` defaults to
`http://127.0.0.1:8000/mcp`.

Send an authenticated request:

```json
POST /api/chat
Authorization: Bearer <JWT_ACCESS_TOKEN>
{
  "conversation_id": null,
  "message": "Find vegetarian restaurants in Bengaluru"
}
```

The response contains `conversation_id`, assistant `response`, and optional
`confirmation_required`, `preview`, `cart`, and `order` fields.

The agent uses the existing authenticated MCP endpoint and forwards the caller's
bearer token. Conversations and pending previews are stored by user and
conversation ID. A pending preview is only placed after a later explicit
approval referring to that preview; ambiguous language and `maybe later` do not
place the order. High-value previews require a distinct natural-language
acknowledgment first, followed by a separate order approval.
Gemini HTTP 429 and `RESOURCE_EXHAUSTED` responses are retried up to three times
with 5-, 10-, and 20-second backoffs.

## Deployment

Set `DATABASE_URL` to a PostgreSQL URL, provide secrets through the deployment
environment, run `python seed_database.py --reset`, and start with:

```sh
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

## Actual evaluation results

- Score: **3 / 40 passed**.
- Passed intent IDs: 1, 3, 4.
- Failed intent IDs: 2, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40.
- Average tool calls: 0.2.
- Average latency: 36.324 seconds.

Run from `backend/` with `python scripts/run_eval.py`. The harness uses a 60-second per-intent timeout and defaults to a 3.5-second delay between intents; configure the delay with `EVAL_PACING_DELAY_SECONDS` or `--pacing-delay`.
- Full per-intent diagnostics: `backend/evals/latest_report.json`.

## AI usage log

No AI calls have been made by the application yet.

