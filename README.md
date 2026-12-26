# Twiggy Genie

A food ordering app with an AI assistant called Genie. You say what you want to eat, and Genie finds dishes that fit your diet, allergies and budget, shows you a preview, and orders only after you say yes. Other AI apps can order too, through an MCP server.

Built for India AI Open, Round 2, AI Engineer (Build).

- **Live app:** https://twiggy-genie-eta-eight.vercel.app
- **MCP server:** https://twiggy-genie-eta-eight.vercel.app/mcp
- **How it works inside:** [ARCHITECTURE.md](ARCHITECTURE.md)

## Test login


| Email | Password |
|---|---|
| demo@twiggy.test | Demo@1234 |

You can also sign up with any email. No email is sent.

## Try it

1. Log in and open the chat.
2. Type "chicken biryani for two" or "something spicy under ₹300 in 30 minutes".
3. Genie shows a preview. Say "yes" to order.
4. Watch the order status change by itself under Genie's reply. A full delivery takes 5 minutes.
5. Press **Speak** to talk instead of typing. Your words appear in the box, and you press Send. The browser turns speech into text, and some browsers send the audio to their own service to do it. Press **Read aloud** under a reply to hear it.
6. After you have ordered at least once, start a new chat and type "something nice". Genie offers your usual dish.
7. Try Hinglish: "mujhe kuch spicy khana hai 300 ke andar".
8. Open any tool step in the chat to see what was sent and what came back. A step marked "refused" means a safety rule stopped it.

If Genie says it is busy, the free Gemini limit has probably been reached (15 requests a minute, 500 a day). The website and the MCP server still work.

## Get a test MCP token

**For automated tests:** this makes a new user with the profile you send and returns their token.

```bash
curl -X POST https://twiggy-genie-eta-eight.vercel.app/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Response: `{"token":"..."}`

Other spellings such as "Non-Veg", "New Delhi" or "prawns" also work.

- `diet`: `veg`, `jain`, `eggetarian` or `nonveg`
- `allergens`: `gluten`, `dairy`, `peanut`, `tree_nut`, `soy`, `egg`, `shellfish`
- `city`: Bengaluru, Mumbai, Delhi, Hyderabad, Chennai or Pune
- `budget`: rupees, optional

**For your own account:** log in, open **Profile** and press **Create MCP token**. It is shown once. A new token replaces the old one.

**Connect:** use the `/mcp` address with Streamable HTTP and the header `Authorization: Bearer <token>`. To try it by hand, run `npx @modelcontextprotocol/inspector`.

### Tools

| Tool | What it does |
|---|---|
| `search_restaurants` | Finds open restaurants and dishes that are safe for this user |
| `get_menu` | Shows one restaurant's menu, with the reason if a dish is not allowed |
| `add_to_cart` | Adds a dish |
| `update_cart_item` | Sets the exact quantity, or removes a dish (extra tool) |
| `view_cart` | Shows the cart |
| `preview_order` | Checks the cart and returns a `confirmation_id` |
| `place_order` | Places the order. Needs the `confirmation_id` |
| `track_order` | Shows the status |
| `cancel_order` | Cancels before cooking starts |

## Set up on your computer

You need Node.js 24, a free [Neon](https://neon.com) Postgres database and a free [Gemini API key](https://aistudio.google.com/apikey).

```bash
git clone https://github.com/Anjali-8888/twiggy-genie.git
cd twiggy-genie
npm install
cp .env.example .env
```

Fill in `.env`:

| Name | What it is |
|---|---|
| `DATABASE_URL` | Neon connection string |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Gemini key |
| `GENIE_MODEL` | Optional. The default is `gemini-3.5-flash-lite` |

Create the tables, load the 120 restaurants and 3,000 dishes, and start the app:

```bash
npm run db:setup
npm run dev
```

Open http://localhost:3000.

| Command | What it does |
|---|---|
| `npm test` | Runs the tests on an in-memory database |
| `npm run typecheck` | Checks the types |
| `npm run lint` | Checks the code style |
| `npm run evals` | Runs the 40 sample requests through Genie |

## Feature status

| Feature | Status |
|---|---|
| M1 Sign up, login and profile | Done |
| M2 Search, menu, cart, orders and tracking | Done |
| M3 MCP server | Done |
| M4 Genie chat agent | Done |
| M5 Safety rules in code | Done |
| M6 Evals | Done. 38 of 40 passed |
| G1 Streaming replies and visible tool steps | Done |
| G2 Memory from past orders | Done |
| G3 Live tracking in the chat (server-sent events) | Done |
| Bonus: voice in and out | Done. Speaking needs a browser with speech recognition, such as Chrome |
| Bonus: Hinglish | Done |
| Bonus: group orders, weather or time-of-day suggestions | Not built |

## API

All routes except sign up, login and `/api/eval/token` need a login.

| Route | What it does |
|---|---|
| `POST /api/auth/signup`, `/login`, `/logout` | Account |
| `GET`, `PUT /api/profile` | Diet, allergens, city, address and budget |
| `GET /api/restaurants` | Search |
| `GET /api/restaurants/:id/menu` | Menu |
| `GET`, `POST`, `PUT /api/cart` | See the cart, add a dish, set a quantity |
| `POST /api/orders/preview` | Preview and get a confirmation id |
| `POST /api/orders` | Place the order |
| `GET /api/orders/:id` | Track |
| `GET /api/orders/:id/events` | Live status updates (server-sent events) |
| `POST /api/orders/:id/cancel` | Cancel |
| `POST /api/chat` | Genie |
| `POST /api/mcp-token` | New MCP token for the logged-in user |
| `POST /api/eval/token` | New test user and token |

## Evals

`npm run evals` runs all 40 sample requests from `data/intents.json` through the real Genie. A request that can be met runs from the first message to the placed order. The others stop where Genie should stop: at a question, or at a refusal with an offer. Each request gets a new user in an in-memory database, so the live data is not touched. A simple pretend user says "yes" to previews and "you pick the best one for me" when Genie lists options.

The results are checked against the saved cart and order, not only against what Genie says. The checks do not use the app's own diet and allergen function, so they can catch a mistake in it. A connection error is retried up to two times. A wrong answer is never retried.

### Results

**Final run, 26 December 2026: 38 of 40 passed.** All results are in [evals/results.md](evals/results.md), and the full conversations are in [evals/results.json](evals/results.json).

| Measure | Result |
|---|---|
| Task success | 38/40 (95%) |
| Intents with a constraint violation | 1 |
| Average tool calls per intent | 3.1 |
| Time per reply, median | 4.3 s |
| Time per reply, average | 13.8 s |
| Time per reply, slowest intent | 374.8 s |
| Average cost per intent (paid-tier price) | $0.0044 |
| Restarts after a Gemini connection error | 1 |

- **#34, "a dessert under 150", fails in every full run.** No dessert there fits this user. After the user says "you pick the best one for me" twice, Genie forgets the ₹150 limit and offers a ₹184 dish. The prompt was changed twice and this still happens, because a limit said only in the chat is remembered by the AI and not enforced by code.
- **#32, "make it two" with an empty cart, failed on a strict check.** Genie replied "Please tell me what you would like to order two of!". The check looks for a question mark. The rule was not changed after seeing the result.
- **The average time is high because of one reply.** #22 took 375 seconds while Gemini was overloaded. The median is the usual speed.
- No order broke a diet or allergen rule, and none was placed without a yes.
- 22 requests ended in an order. The others stopped at a question or a refusal, as they should.
- Genie's answers can change between runs, so the score can move by a few points. The sample requests were also used to improve the prompt, so new kinds of requests may do worse.
- Not covered by the evals: changing or swapping a dish, memory and Hinglish. These were tested by hand and with separate tests.

| Full run | Passed | What changed before it |
|---|---|---|
| 24 Dec | 30 of 40 | First version |
| 25 Dec | 39 of 40 | The fixes in the table below |
| 26 Dec | 38 of 40 | Better search order, a stricter check for "yes", and the budget is told to AI apps |

**First run, before fixes: 30 of 40 passed.** No order broke a diet or allergen rule or was placed without a yes. One order went over the price limit in the request.

| What went wrong | Requests | What was changed |
|---|---|---|
| Genie offered a paneer dish but then asked about "something else", so a "yes" led to 10 Dal Makhani | #5 | It now asks about the exact dish it offers |
| Genie repeated its own instruction as the reply | #3, #19, #26, #33, #37 | The instruction was reworded, and a search for "food" no longer matches "Seafood" |
| Genie asked users to add an allergy that was already on their profile | #17, #31, #38 | It now compares with the profile first |
| Genie forgot the ₹150 limit and ordered a ₹272 dosa | #34 | It is now told to keep limits in every new search. **Still fails** |

A second run showed that Genie kept asking questions after "you pick". It now chooses a dish itself, but still shows the preview and waits for a yes.

The script first reported 35 of 40. The checks themselves had mistakes: they failed two good conversations and passed seven bad ones. They were corrected, and the same conversations were marked again.

Cost is worked out from the tokens used and Google's paid price for Gemini 3.5 Flash-Lite, checked on 25 December 2026: $0.30 per million input tokens, $0.03 cached, $2.50 output. The evals ran on the free tier, so the actual cost was zero.

## AI usage log

I used **Claude Code** for most of the code in this project. Genie itself runs on **Gemini**.

| Date | What the AI did | What I did |
|---|---|---|
| 23 Dec | Wrote the database schema, data loading, sign up, login, profile and tests | Set up GitHub and Neon, ran the database setup, tested the app in the browser |
| 24 Dec | Explained how to build each part. Wrote search, cart, orders, API routes, the MCP server, Genie, the eval script and most tests | Completed the diet rules, the delivery time calculation and parts of the menu code. Deployed to Vercel. Tested the MCP server in MCP Inspector and found a schema warning. Found that the chat page crashed, and that Genie changed the cart without asking |
| 25 Dec | Drafted this README and ARCHITECTURE.md. Wrote the code for voice input and live tracking, with steps for adding it, and the tracking test. Improved Genie's prompt and ran the evals. Wrote the memory feature, the read-aloud button and the Hinglish reply rule | Checked the Gemini prices on Google's page. Chose to add voice input and live tracking. Created the files from Claude Code's code, connected them to the chat page, and tested both in the browser with my own voice and a real order. Tested all 9 tools on the live MCP server in MCP Inspector. Tested Hinglish by voice, and found that Genie replied in English. After the fix, I checked that it replies in Hinglish |
| 26 Dec | Checked the whole project against the brief and tested the live site. Found and fixed three problems: "ok never mind" counted as a yes, a search for dosa showed desserts, and other AI apps were not told the budget | Asked for the full check, chose to make the fixes, and updated this log |
