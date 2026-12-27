# Twiggy & Genie — AI Food Ordering Platform & Remote MCP Server

**Twiggy** is a 6-city food delivery platform opened up to AI assistants via a remote **Streamable HTTP MCP server (`/mcp`)**, paired with **Genie**, Twiggy's own streaming web chat agent that calls the exact same guarded commerce tools.

All safety rules — **allergen exclusion, diet enforcement (Veg / Jain / Eggetarian / Non-Veg), closed-restaurant blocks, ₹2,000+ double confirmation, single-use confirmation IDs, and prompt-injection sanitization** — are enforced **in code**, never just in the system prompt.

---

## Features Built

### Mandatory Requirements
- **M1 Auth & Profile**: Email/password signup & login (`scrypt` + random salt + `timingSafeEqual`), HMAC-SHA256 bearer tokens & HttpOnly cookies, user profile (address, city, diet, allergens, default budget), strict per-user cart/order isolation.
- **M2 Commerce API**: 120 restaurants & 3,000 dishes across 6 cities (Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune) with exact IDs preserved (`R001`–`R120`, `D0001`–`D3000`). Search filters (city, cuisine, dish query, veg/diet, max price, min rating, ETA = `prep_minutes + distance-based travel`). Closed restaurants (`is_open: false`) are blocked from accepting orders. Order lifecycle simulator: `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` (and `CANCELLED` before `OUT_FOR_DELIVERY`).
- **M3 Remote MCP Server (`/mcp`)**: Official `@modelcontextprotocol/sdk` using `WebStandardStreamableHTTPServerTransport` (stateless mode — works cleanly on Vercel Fluid Compute & Node). Per-user Bearer auth. Typed Zod input schemas for:
  - `search_restaurants`
  - `get_menu`
  - `add_to_cart`
  - `view_cart`
  - `preview_order` (returns single-use, 10-min expiring `confirmation_id` bound to cart hash)
  - `place_order` (requires valid `confirmation_id`; rejects > ₹2,000 without `confirm_high_value=true`)
  - `track_order`
  - `cancel_order`
  - Plus `update_cart_item` and `clear_cart` for smooth multi-turn edits.
- **M4 Genie Web Agent**: Multi-turn ordering ("make it two", "swap the paneer for something less spicy"), asks a clarifying question on ambiguous requests ("something nice", "make it two" on empty cart), always shows an interactive order preview and waits for explicit "yes" before calling `place_order`. Supports **Gemini, Groq, OpenRouter, or OpenAI** tool calling (with a clearly labeled deterministic guardrail-verified fallback planner when no LLM API key is configured).
- **M5 Guardrails in Code**:
  - Allergen hard block (normalized aliases: `peanuts → peanut`, `prawns/shrimp → shellfish`, `milk/butter/ghee → dairy`, etc. + dish-name defense-in-depth).
  - Diet hard block (`jain` requires `veg` + `jain_friendly: true`, `veg` requires `veg`, `eggetarian` blocks `nonveg`).
  - Closed-restaurant hard block on `add_to_cart`, `preview_order`, and `place_order`.
  - High-value double confirmation above ₹2,000.
  - Prompt injection detection & sanitization on all restaurant `description` fields (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`). Delivery addresses always come strictly from the authenticated user's profile.
- **M6 Evals (`scripts/eval.ts`)**: Runs all **40 intents** from `intents.json` end-to-end and outputs `evals/latest-report.json`.

### Good-to-Have & Bonus Features
- **G1**: Streaming SSE chat replies with expandable tool-call trace cards (`ToolCallCard`), showing red **Guardrail Blocked** badges when safety rules intervene.
- **G2**: Preference memory from past orders ("Your usual Mysore Masala Dosa from Chaat Hub 1?").
- **G3**: Live order tracking pushed into chat & `/orders` via SSE (`/api/orders/[id]/stream`).
- **Bonus — Voice Ordering**: Speech-to-text microphone input (`en-IN` Web Speech API) + optional read-aloud toggle.
- **Bonus — Hinglish**: Natural understanding of Hinglish prompts (`"kuch tasty veg dikhao 350 ke andar"`, `"ek aur"`, `"haan order kar do"`).
- **Bonus — Group Orders**: Shareable `/group/[code]` links where friends add items checked against the host's diet/allergen guardrails before the host moves them to cart.
- **Bonus — Time-of-Day Suggestions**: IST-aware meal slot prompts (Morning Tiffin, Quick Lunch, Evening Snacks, Dinner Picks, Late-Night Bites).

---

## Quick Start (Local)

```bash
npm install
cp .env.example .env.local   # Optional: add GEMINI_API_KEY / GROQ_API_KEY / DATABASE_URL
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).
Pre-seeded demo account: **`demo@twiggy.in`** / **`twiggy123`** (Vegetarian, No Peanuts, Bengaluru, with 1 past delivered order for G2 preference memory).

### Environment Variables
- `DATABASE_URL` *(optional locally, recommended on Vercel)*: PostgreSQL connection string (Neon / Supabase). Tables auto-create & auto-seed on first connection. When unset, uses a local JSON/in-memory store (`data/twiggy-store.json`).
- `TOKEN_SECRET`: Strong random string for HMAC-SHA256 bearer token signing.
- **Any ONE LLM key** for live LLM tool calling in Genie & evals:
  - `GEMINI_API_KEY` (default model: `gemini-2.5-flash`)
  - `GROQ_API_KEY` (default model: `llama-3.3-70b-versatile`)
  - `OPENROUTER_API_KEY` (default model: `google/gemini-2.5-flash`)
  - `OPENAI_API_KEY` (default model: `gpt-4o-mini`)

---

## Getting a Test Token & Connecting an MCP Client

### 1. Automated Test Token Endpoint (`POST /api/eval/token`)
```bash
curl -X POST https://YOUR-APP.vercel.app/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```
Returns:
```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": { "id": "usr_eval_...", "diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500 }
}
```
Use the returned `token` as `Authorization: Bearer <token>` on `/mcp` and all REST API routes.

### 2. Cursor / MCP Client Config
```json
{
  "mcpServers": {
    "twiggy": {
      "url": "https://YOUR-APP.vercel.app/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_TOKEN"
      }
    }
  }
}
```

### 3. MCP Inspector
```bash
npx @modelcontextprotocol/inspector
```
- Transport: **Streamable HTTP**
- URL: `http://localhost:3000/mcp` (or your Vercel URL)
- Header: `Authorization: Bearer YOUR_TOKEN`

### 4. Claude Desktop (via `mcp-remote`)
```json
{
  "mcpServers": {
    "twiggy": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://YOUR-APP.vercel.app/mcp", "--header", "Authorization: Bearer YOUR_TOKEN"]
    }
  }
}
```

---

## Tests & Verification

```bash
# Type-check
npx tsc --noEmit

# Unit & guardrail integration tests (9/9 passing)
npm test

# End-to-end live HTTP + official MCP SDK client smoke test (against running server)
npm run smoke:mcp

# Full 40-intent eval suite
npm run eval                                   # uses LLM key if set, otherwise deterministic planner
GEMINI_API_KEY=... npm run eval                # live LLM eval with token & cost tracking
```

---

## Eval Results (`evals/latest-report.json`)

> **Honesty note:** The run recorded below executed in **`deterministic` mode (`twiggy-planner / rule-guarded-v1`)** because no live LLM API key was configured in the build environment. Cost is `$0.00` because no external LLM API was called. Set `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, or `OPENAI_API_KEY` and re-run `npm run eval` to benchmark any live LLM against the exact same 40 intents & guardrails.

| Metric | Initial Run | After #05 Fix |
| --- | :---: | :---: |
| Mode | `deterministic` (`rule-guarded-v1`) | `deterministic` (`rule-guarded-v1`) |
| Intents evaluated | 40 / 40 | 40 / 40 |
| Task success rate | 97.5% (39/40) | **100.0% (40/40)** |
| Constraint violations | 1 | **0** |
| Avg tool calls / intent | 4.60 | 5.18 |
| Avg latency (ms) | 2 ms | 6 ms |
| p95 latency (ms) | 5 ms | 20 ms |
| Total cost (USD) | \$0.00000 | \$0.00000 |

### Real Eval Failure Found & Fixed
- **Intent #05 (`"order 10 paneer biryanis for the office"`, Pune)**: In the initial run, the planner searched top-rated Pune restaurants without forwarding the dish keyword (`"paneer"`), picked a ₹100 dessert item instead of paneer biryani, and totaled ₹1,050 — failing to cross the ₹2,000 high-value confirmation threshold.
- **Fix ([`src/lib/agent.ts`](src/lib/agent.ts))**: Forwarded dish query keywords into `search_restaurants` and scored full-token dish name matches (`"paneer"` + `"biryani"`) ahead of partial/fallback matches. On re-run, Intent #05 selected a real paneer biryani, crossed ₹2,000, and correctly triggered the second-confirmation guardrail (**40/40 PASS, 0 violations**).

---

## Deploying to Vercel

1. Push this repo to a **public GitHub repository**.
2. Import the repo in [Vercel](https://vercel.com/new).
3. Add environment variables in Vercel Project Settings:
   - `TOKEN_SECRET` (random 32+ char string)
   - `DATABASE_URL` (recommended: Neon or Supabase Postgres from Vercel Marketplace so carts/orders persist across all serverless instances)
   - `GEMINI_API_KEY` (or `GROQ_API_KEY` / `OPENROUTER_API_KEY` / `OPENAI_API_KEY`)
4. Deploy! Verify `POST https://<your-app>.vercel.app/api/eval/token` and `npm run smoke:mcp` with `BASE_URL=https://<your-app>.vercel.app`.
