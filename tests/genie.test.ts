import { readUIMessageStream, simulateReadableStream, toUIMessageStream, type UIMessage } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { orders } from "@/db/schema";
import { seed } from "@/db/seed";
import { findApproval, saysYes } from "@/lib/approval";
import { toolCallsIn } from "@/lib/genie-messages";
import type { CurrentUser } from "@/server/auth";
import { addToCart } from "@/server/cart";
import { runGenie } from "@/server/genie";
import { createTestDb, createTestUser } from "./helpers";

let ctx: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  ctx = await createTestDb();
  await seed(ctx.db);
});
afterAll(() => ctx.close());

const userSays = (text: string): UIMessage => ({ id: crypto.randomUUID(), role: "user", parts: [{ type: "text", text }] });

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

type StreamOf<T> = T extends ReadableStream<infer Part> ? Part : never;
type ModelPart = StreamOf<Awaited<ReturnType<MockLanguageModelV4["doStream"]>>["stream"]>;

/** A pretend AI that calls these tools one by one, then replies. */
function scriptedModel(...calls: [name: string, input: object][]) {
  let step = 0;
  return new MockLanguageModelV4({
    doStream: async () => {
      const call = calls[step++];
      return {
        stream: simulateReadableStream<ModelPart>({
          chunks: call
            ? [
                { type: "tool-call", toolCallId: `call-${step}-${crypto.randomUUID()}`, toolName: call[0], input: JSON.stringify(call[1]) },
                { type: "finish", finishReason: { unified: "tool-calls", raw: undefined }, usage },
              ]
            : [
                { type: "text-start", id: "t" },
                { type: "text-delta", id: "t", delta: "Shall I place it?" },
                { type: "text-end", id: "t" },
                { type: "finish", finishReason: { unified: "stop", raw: undefined }, usage },
              ],
        }),
      };
    },
  });
}

/** Sends one user message and returns the chat with Genie's reply added. */
async function turn(user: CurrentUser, history: UIMessage[], text: string, ...calls: [string, object][]) {
  const messages = [...history, userSays(text)];
  const result = await runGenie({ db: ctx.db, user, messages, model: scriptedModel(...calls) });
  let reply: UIMessage | undefined;
  for await (const message of readUIMessageStream({ stream: toUIMessageStream({ stream: result.stream }) })) reply = message;
  return [...messages, { ...reply!, id: crypto.randomUUID() }];
}

const lastCall = (messages: UIMessage[]) => toolCallsIn(messages.at(-1)!).at(-1)!;

describe("saysYes", () => {
  it.each(["yes", "Yes please", "ok", "haan kar do", "haa", "haa kar dooh", "haanji", "ji haan", "kr do", "theek hai", "Go ahead!", "confirm", "yes, please place the order", "ok fine", "Sounds good!", "y"])("accepts %s", (text) => {
    expect(saysYes(text)).toBe(true);
  });
  it.each([
    "no", "yes but make it two", "yes, how long will it take?", "ok remove the dosa", "haan lekin ek hi", "haan do kar do", "haa ek aur", "haan sirf ek", "hatao", "hard to say",
    "ok never mind", "okay stop", "ok hold on", "yes, 3 of them", "yes and also 2 naan", "ok cheaper one please", "yes to a different restaurant", "please", "is it ok",
    "don't order", "yesterday's order", "order something spicy", "",
  ])("does not accept %s", (text) => {
    expect(saysYes(text)).toBe(false);
  });
});

describe("placing an order", () => {
  it("is refused when the AI tries to order without asking", async () => {
    const user = await createTestUser(ctx.db);
    const chat = await turn(user, [], "yes", ["add_to_cart", { dish_id: "D0001" }], ["preview_order", {}], ["place_order", {}]);
    expect(lastCall(chat).error).toContain("NOT_CONFIRMED");
  });

  it("works after a preview and a yes", async () => {
    const user = await createTestUser(ctx.db);
    let chat = await turn(user, [], "one dosa", ["add_to_cart", { dish_id: "D0001" }], ["preview_order", {}]);
    chat = await turn(user, chat, "yes", ["place_order", {}]);
    expect(lastCall(chat)).toMatchObject({ error: null, data: { status: "PLACED", total: 343 } });
  });

  it("is refused when the yes answers something other than the preview", async () => {
    const user = await createTestUser(ctx.db);
    let chat = await turn(user, [], "one dosa", ["add_to_cart", { dish_id: "D0001" }], ["preview_order", {}]);
    chat = await turn(user, chat, "what desserts do you have?");
    chat = await turn(user, chat, "yes", ["place_order", {}]);
    expect(lastCall(chat).error).toContain("NOT_CONFIRMED");
  });

  it("is refused when the cart changed after the preview", async () => {
    const user = await createTestUser(ctx.db);
    let chat = await turn(user, [], "one dosa", ["add_to_cart", { dish_id: "D0001" }], ["preview_order", {}]);
    await addToCart(ctx.db, user, "D0001");
    chat = await turn(user, chat, "yes", ["place_order", {}]);
    expect(lastCall(chat).error).toContain("CART_CHANGED");
  });

  it("needs two separate yeses above ₹2,000, whatever the AI sends", async () => {
    const user = await createTestUser(ctx.db, { budget: 5000 });
    let chat = await turn(user, [], "six dosas", ["add_to_cart", { dish_id: "D0001", quantity: 6 }], ["preview_order", {}]);
    chat = await turn(user, chat, "yes", ["place_order", { confirm_over_limit: true }], ["place_order", {}]);
    expect(toolCallsIn(chat.at(-1)!).every((call) => call.error?.startsWith("OVER_LIMIT"))).toBe(true);
    chat = await turn(user, chat, "yes", ["place_order", {}]);
    expect(lastCall(chat)).toMatchObject({ error: null, data: { total: 2058 } });
    expect(await ctx.db.$count(orders)).toBeGreaterThan(0);
  });

  it("asks twice again when the amount changes after the first refusal", async () => {
    const user = await createTestUser(ctx.db, { budget: 5000 });
    let chat = await turn(user, [], "six dosas", ["add_to_cart", { dish_id: "D0001", quantity: 6 }], ["preview_order", {}]);
    chat = await turn(user, chat, "yes", ["place_order", {}], ["preview_order", {}]);
    expect(findApproval([...chat, userSays("yes")])?.overLimitConfirmed).toBe(true); // same amount
    chat = await turn(user, chat, "make it eight", ["update_cart_item", { dish_id: "D0001", quantity: 8 }], ["preview_order", {}]);
    expect(findApproval([...chat, userSays("yes")])?.overLimitConfirmed).toBe(false);
  });
});

it("keeps allergy rules when the AI ignores them", async () => {
  const user = await createTestUser(ctx.db, { allergens: ["gluten"] });
  const chat = await turn(user, [], "rava upma", ["add_to_cart", { dish_id: "D0003" }]);
  expect(lastCall(chat).error).toContain("Contains gluten");
});
