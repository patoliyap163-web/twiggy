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
- Authenticated carts, checkout previews, orders, and simulated lifecycle tracking
- City-defaulted user coordinates and distance/preparation-based delivery ETA
- Deterministic diet/allergen cart guardrails and high-value checkout acknowledgment
- Typed authenticated MCP tools for discovery, menus, cart edits, checkout, order
  tracking, and safe usual-order suggestions
- Gemini-powered streaming chat with live tool traces, voice input/output, and
  persisted, user-owned conversations

## Technology stack

- React, Vite, JavaScript, Tailwind CSS
- Python, FastAPI, SQLAlchemy, Pydantic
- Google Gemini via `google-genai` (model selected with `GEMINI_MODEL`)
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

Available MCP tools (all expose typed input and output schemas):

- `search_restaurants`: search and filter restaurants.
- `get_menu`: retrieve a restaurant menu and dish dietary details.
- `add_to_cart`: add a dish to the current user's cart.
- `update_cart_item`, `remove_cart_item`, and `clear_cart`: safely edit the user's
  single-restaurant cart.
- `view_cart`: view the current user's cart.
- `preview_order`: calculate and persist an expiring checkout preview.
- `acknowledge_high_value_order`: separately acknowledge a high-value checkout warning.
- `place_order`: place an order only with the returned confirmation ID and `confirmed=true`.
- `track_order`: retrieve an owned order and its status.
- `cancel_order`: cancel an eligible owned order.
- `list_orders`: list orders owned by the authenticated user.
- `get_usual_orders`: suggest a compatible dish from the user's order history.

Restaurant and menu discovery expose availability and an ETA derived from dish
preparation time, Haversine distance from the user's saved coordinates (or city
center), and a delivery buffer. `max_eta` is supported by REST and MCP search.
Coordinates default for Bengaluru, Mumbai, Delhi, Chennai, Hyderabad, and Pune.
The configurable `STORE_SIMULATED_TIME` defaults to `13:00` India time for
deterministic store-hours checks in tests/evaluations; set it to `real` to use
the current India local time. Overnight opening-hour ranges are supported.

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

Configure `GEMINI_API_KEYS` (comma-separated), `GEMINI_MODEL`, and `MCP_URL`
before using the agent. The optional `GEMINI_API_KEY` remains supported as a
backwards-compatible additional key.
`GEMINI_MODEL` defaults to `gemini-3.5-flash-lite` and `MCP_URL` defaults to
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
`confirmation_required`, `preview`, `cart`, `cart_action`, `order`, `orders`,
`tool_trace`, and (when `X-Eval-Trace: true`) Gemini `usage_metadata` fields.

The streaming endpoint, `POST /api/chat/stream`, emits `text`, `tool_call`,
`tool_result`, and `meta` server-sent events. The React chat displays a
collapsible tool trace, offers browser-native speech recognition and spoken
replies where supported, and keeps a meal-time suggestion and safe usual-order
shortcut on Home. Order detail tracking also listens to authenticated status
events at `/api/orders/{order_id}/events` and continues polling as a fallback.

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

- Score: **38 / 40 passed**.
- Pass rate: **95.0%**.
- Constraint violations: 1 ({'refuse_or_alternative': 1}).
- Passed intent IDs: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 32, 33, 35, 36, 37, 38, 39, 40.
- Failed intent IDs: 31, 34.
- Average tool calls: 1.9.
- Average latency: 18.362 seconds.
- Prompt/candidate/total tokens: 638371/4839/643213.
- Estimated Gemini cost: $0.66256600 total; $0.01656415 per case (input $1.0/M, output $5.0/M).

Run from `backend/` with `python scripts/run_eval.py`. The harness uses a 60-second per-intent timeout and defaults to a 6-second delay between intents; configure the delay with `EVAL_PACING_DELAY_SECONDS` or `--pacing-delay`.
- Full per-intent diagnostics: `backend/evals/latest_report.json`.

## AI usage log

The evaluation runner records Gemini prompt, candidate, and total token usage
when returned by the API. Its USD estimate uses configurable conservative
input/output rates (`EVAL_INPUT_USD_PER_1M` and `EVAL_OUTPUT_USD_PER_1M`, or
`--input-usd-per-million` / `--output-usd-per-million`); defaults are $1 and $5
per million tokens respectively and are assumptions, not a billing statement.
Only successful API responses that include usage metadata are costed, so
rate-limited requests without usage metadata may be omitted.

### Connect an external MCP client

Start the backend and obtain an access token from signup/login or
`POST /api/eval/token`. Configure the client for **Streamable HTTP** at
`http://127.0.0.1:8000/mcp/` and send the HTTP header
`Authorization: Bearer <JWT_ACCESS_TOKEN>`.

- **Claude Desktop / Claude clients:** Add a remote Streamable HTTP MCP server
  using that URL and configure the bearer token as an Authorization header in
  the client’s server authentication settings.
- **Cursor:** Add the server as an HTTP MCP server in Cursor’s MCP settings (or
  `.cursor/mcp.json` where supported), using the same URL and Authorization
  header.
- **MCP Inspector:** Select Streamable HTTP, connect to the URL, and provide the
  Authorization bearer header in the Inspector connection settings.

Tokens identify the active Twiggy user. Never put a real production token in a
shared repository or commit it to client configuration.

