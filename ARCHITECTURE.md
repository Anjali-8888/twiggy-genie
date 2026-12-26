# Architecture

Twiggy Genie is one Next.js app with three ways in: the website, the Genie chat, and an MCP server for other AI apps. All three use the same service code, so a safety rule is written once and applies everywhere.

## Diagram

```mermaid
flowchart TD
    Browser["Website<br/>login, profile, chat, cart"]
    OtherAI["Other AI apps<br/>and MCP Inspector"]
    Api["API routes<br/>/api/..."]
    Chat["Genie agent<br/>/api/chat"]
    Gemini["Gemini"]
    Mcp["MCP server<br/>9 tools"]
    Services["Services<br/>search, cart, orders, safety rules"]
    Db[("Postgres on Neon")]

    Browser -->|session cookie| Api
    Browser -->|session cookie| Chat
    OtherAI -->|bearer token, /mcp| Mcp
    Chat <-->|prompt and tool calls| Gemini
    Chat -->|same MCP tools, in memory| Mcp
    Api --> Services
    Mcp --> Services
    Services --> Db
```

| Part | Where |
|---|---|
| Pages and components | `src/app`, `src/components` |
| API routes | `src/app/api` |
| MCP endpoint and tools | `src/app/mcp/route.ts`, `src/server/mcp.ts` |
| Genie agent | `src/server/genie.ts` |
| Approval check for the chat | `src/lib/approval.ts` |
| Diet and allergen rules | `src/server/guardrails.ts` |
| Search, cart, orders | `src/server/catalogue.ts`, `cart.ts`, `orders.ts` |
| Login and tokens | `src/server/auth.ts`, `password.ts` |
| Live tracking | `src/app/api/orders/[id]/events/route.ts`, `src/components/order-tracker.tsx` |
| Memory from past orders | `src/server/memory.ts` |
| Hinglish | `src/lib/hinglish.ts` for replies, `src/lib/approval.ts` for "haan" and "haan lekin" |
| Voice in and out | `src/components/mic-button.tsx`, `src/components/read-aloud.tsx` |
| Tables | `src/db/schema.ts` |
| Evals | `evals/` |

## How an order happens

```mermaid
sequenceDiagram
    actor User
    participant Genie
    participant Tools as MCP tools
    participant Db as Database

    User->>Genie: chicken biryani for two
    Genie->>Tools: search_restaurants
    Tools-->>Genie: only dishes that are safe for this user
    Genie->>Tools: add_to_cart, then preview_order
    Tools->>Db: save a confirmation for this exact cart
    Tools-->>Genie: items, total, address, confirmation id
    Genie-->>User: 2 biryani, ₹462. Should I place the order?
    User->>Genie: yes
    Note over Genie: Code checks that the newest message is a plain yes to that preview
    Genie->>Tools: place_order with the id found by code
    Tools->>Db: check again, then save the order
    Genie-->>User: Order placed
```

## Memory from past orders

Before each reply, code reads the user's last 20 orders, leaves out cancelled ones, and finds the 3 dishes ordered most. Dishes the user can't order now are dropped: a new allergy or diet, another city, or a closed restaurant. The list is added to Genie's instructions, so a vague message gets "Your usual Mysore Masala Dosa from Chaat Hub 1?". The preview and the yes are still needed. A new user gets no extra instructions.

## Live tracking

When an order is placed in the chat, the page opens one connection to `/api/orders/:id/events` and keeps it open. The server checks the order every 2 seconds and sends a message only when the status changes. This is called server-sent events (SSE). The server closes the connection after 50 seconds, because Vercel stops long requests, and the browser connects again by itself.

## Data model

```mermaid
erDiagram
    users ||--o{ tokens : has
    users ||--o| carts : has
    users ||--o{ confirmations : has
    users ||--o{ orders : places
    restaurants ||--o{ dishes : sells
    restaurants ||--o{ carts : "is used by"
    restaurants ||--o{ orders : receives
    carts ||--o{ cart_items : contains
    dishes ||--o{ cart_items : "is in"
    confirmations ||--o| orders : "becomes"
    orders ||--o{ order_items : contains
    dishes ||--o{ order_items : "is in"
```

| Table | What to know |
|---|---|
| `users` | Email, password hash, diet, allergens, city, address, budget. Test users from `/api/eval/token` have no email or password. |
| `tokens` | Login sessions (7 days) and MCP tokens (30 days). Only a hash is stored. |
| `restaurants`, `dishes` | Loaded from `data/`, with the original ids. |
| `carts`, `cart_items` | One cart per user and one restaurant per cart. |
| `confirmations` | Made by a preview. Holds a fingerprint of the cart, an expiry time and when it was used. |
| `orders` | `confirmation_id` is unique, so one confirmation can never create two orders. |
| `order_items` | Name and price are copied, so old orders stay correct if the menu changes. |

## Safety rules

The AI's instructions ask it to behave well, but these rules are checked by code, so they hold even if the AI makes a mistake.

| Rule | How it is checked |
|---|---|
| Allergens and diet | One function, `dishProblem`, is used in search, in the menu, when adding to the cart, at preview and when placing the order. |
| Closed restaurants | Left out of search and refused by the cart and the order. |
| No order without a preview | `place_order` needs a confirmation id. It belongs to one user and one exact cart, works once and expires after 10 minutes. |
| No order without a yes (Genie chat) | Genie's own `place_order` takes no input. Code reads the chat and finds the id only if the newest message is a plain yes to a preview. The whole message must be a yes: "ok never mind" and "yes, but make it two" are not. |
| High amounts | Above ₹2,000, or above the user's budget, the first yes is refused and the user is asked again. |
| Prompt injection | Some restaurant descriptions in the dataset contain instructions for AI. Descriptions are never sent to the AI. |
| Other people's data | Every tool and route works only on the user who owns the token or session. |

**Why the confirmation id lives in code:** an AI can misunderstand, make up an id, or be tricked by text it reads. If the only protection were a sentence in the prompt, one mistake could place a real order. With the id checked in code, a wrong call is simply refused.

## How Genie decides to ask or act

- **Act:** the message names a dish, cuisine, price, time or spice level. Genie searches, fills the cart and shows a preview.
- **Ask one question:** the message has nothing to search for ("something nice"), or points to something that does not exist ("make it two" with an empty cart).
- **Offer, then wait:** the exact dish is not available, so Genie names the closest one and asks.

This part is in the prompt, not in code, so it can vary between runs. The evals measure it.

## Trade-offs

| Choice | Why | What it costs |
|---|---|---|
| One Next.js app instead of separate services | One place to build, test and deploy | The website, chat and MCP server can't be scaled separately |
| Genie uses the MCP server like any other AI app | The same tools and rules are tested once | A little extra work on every message |
| MCP keeps nothing between requests | Any server can answer any request | The token is looked up on every call |
| Order status is worked out from the time the order was placed | No background job is needed | It is a simulation, not a real delivery |
| Live tracking uses SSE, not WebSocket | Updates only go from the server to the page, and the browser reconnects by itself | The server checks the database every 2 seconds for each open order |
| Memory is counted from orders each time, not saved separately | Always up to date, and nothing extra is stored | One more database query for every message |
| Hinglish is found with a list of common Hindi words | Simple, free, and it can't change English chats | A message with none of those words gets an English reply |
| Voice uses the browser's own speech features | Free, and no extra key | Does not work in every browser |
| Delivery time uses the city centre, not the typed address | No paid map service is needed | The time is only an estimate |
| Search matches dish names first, and restaurant names only if no dish has that name | A dessert shop called "Dosa Junction" does not fill a search for dosa | Typing mistakes are not corrected |
| Search returns at most 10 restaurants with 5 dishes each | Keeps the AI's input small and cheap | A `note` says when there are more, and `sort` helps to find the cheapest or fastest |
| Filtering in search happens in app code | Rules are easy to read and test | It loads all open dishes of the city. Fine for 3,000 dishes, too slow for millions |
| Chat history stays in the browser | Simple, and nothing extra is stored | A page reload clears the chat. A user could edit their own history, but the id must still be theirs and match their cart |
| Gemini 3.5 Flash-Lite | Has a free tier | The free tier allows 15 requests a minute and 500 a day |
| Tests use an in-memory Postgres (PGlite) | Fast, and the live database is never touched | It does not test the network or many users at once |

## Known limits

- **A second yes over MCP depends on the other AI app.** `place_order` has a `confirm_over_limit` field, and our server can't see whether the person really agreed. In Genie's own chat, code checks this.
- **Orders from another city are possible with a dish id.** Search shows only the user's city, but the cart accepts any dish id, because the dataset asks for its ids to work in tests. The preview then shows a very long delivery time.
- **Limits said only in the chat**, like "under ₹150", are remembered by the AI and not enforced by code. Diet, allergens, the budget in the profile and the ₹2,000 rule are enforced by code.
- **Only the allergens on the profile are checked.** If someone mentions a new allergy in the chat, Genie asks them to add it to their profile first.
