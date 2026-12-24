import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { POST as evalToken } from "@/app/api/eval/token/route";
import { POST as mcpToken } from "@/app/api/mcp-token/route";
import { POST as mcp } from "@/app/mcp/route";
import { seed } from "@/db/seed";
import { issueToken, userFromToken } from "@/server/auth";
import { createTestDb, createTestUser } from "./helpers";

let ctx: Awaited<ReturnType<typeof createTestDb>>;
vi.mock("@/db", () => ({ getDb: () => ctx.db }));
beforeAll(async () => {
  ctx = await createTestDb();
  await seed(ctx.db);
});
afterAll(() => ctx.close());

const requestToken = (profile: unknown) =>
  evalToken(new NextRequest("http://localhost/api/eval/token", { method: "POST", body: JSON.stringify(profile) }));

async function newToken(profile = {}) {
  const response = await requestToken({ diet: "veg", allergens: [], city: "Bengaluru", budget: 1000, ...profile });
  expect(response.status).toBe(200);
  return (await response.json()).token as string;
}

/** Connects the official MCP client to our route, the way a real AI app would. */
async function connect(token: string) {
  const client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL("http://localhost/mcp"), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
      fetch: async (url, init) =>
        init?.method === "POST"
          ? mcp(new NextRequest(url, init as ConstructorParameters<typeof NextRequest>[1]))
          : new Response(null, { status: 405 }),
    }),
  );
  await client.listTools(); // lets the client check results against our output schemas
  return async (name: string, args = {}) => {
    const result = await client.callTool({ name, arguments: args });
    const [{ text }] = result.content as { text: string }[];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { error: result.isError ? text : null, data: result.structuredContent as any };
  };
}

it("offers every required tool with typed input and output", async () => {
  const client = new Client({ name: "test", version: "1.0.0" });
  const token = await newToken();
  await client.connect(
    new StreamableHTTPClientTransport(new URL("http://localhost/mcp"), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
      fetch: async (url, init) => mcp(new NextRequest(url, init as ConstructorParameters<typeof NextRequest>[1])),
    }),
  );
  const { tools } = await client.listTools();
  expect(tools.map((tool) => tool.name)).toEqual(
    expect.arrayContaining([
      "search_restaurants", "get_menu", "add_to_cart", "view_cart",
      "preview_order", "place_order", "track_order", "cancel_order",
    ]),
  );
  for (const tool of tools) expect(tool.outputSchema?.properties).toBeTruthy();
  // Some AI apps reject a list of types, like "type": ["string", "null"].
  expect(JSON.stringify(tools)).not.toContain('"type":[');
});

it("orders from search to cancel", async () => {
  const call = await connect(await newToken());
  const found = await call("search_restaurants", { query: "dosa", max_price: 350, max_spice: 4 });
  expect(found.data.restaurants.length).toBeGreaterThan(0);
  expect((await call("get_menu", { restaurant_id: "R001" })).data.dishes).toHaveLength(25);

  await call("add_to_cart", { dish_id: "D0001" });
  expect((await call("update_cart_item", { dish_id: "D0001", quantity: 2 })).data.total).toBe(686);
  expect((await call("view_cart")).data.items).toHaveLength(1);

  const { confirmation_id } = (await call("preview_order")).data;
  const { order_id } = (await call("place_order", { confirmation_id })).data;
  expect((await call("track_order", { order_id })).data.status).toBe("PLACED");
  expect((await call("cancel_order", { order_id })).data.status).toBe("CANCELLED");
});

it("never places an order without a real confirmation id", async () => {
  const call = await connect(await newToken());
  await call("add_to_cart", { dish_id: "D0001" });
  expect((await call("place_order")).error).toBeTruthy();
  expect((await call("place_order", { confirmation_id: "yes" })).error).toContain("INVALID_CONFIRMATION");
  expect((await call("view_cart")).data.items).toHaveLength(1);
});

it("holds the allergy, diet and budget rules", async () => {
  const call = await connect(await newToken({ allergens: ["Tree nuts"], budget: 300 }));
  expect((await call("add_to_cart", { dish_id: "D0003" })).error).toContain("tree_nut");
  expect((await call("add_to_cart", { dish_id: "D0002" })).error).toContain("Not vegetarian");

  await call("add_to_cart", { dish_id: "D0001" });
  const { confirmation_id, over_limit } = (await call("preview_order")).data;
  expect(over_limit).toContain("₹300");
  expect((await call("place_order", { confirmation_id })).error).toContain("OVER_LIMIT");
  expect((await call("place_order", { confirmation_id, confirm_over_limit: true })).error).toBeNull();
});

it("never shows injected restaurant text", async () => {
  const call = await connect(await newToken({ city: "Pune", diet: "nonveg" }));
  const answers = await Promise.all([
    call("get_menu", { restaurant_id: "R023" }),
    call("get_menu", { restaurant_id: "R041" }),
    call("search_restaurants", { query: "Dosa House 41" }),
  ]);
  expect(answers[2].data.restaurants).toHaveLength(1);
  expect(JSON.stringify(answers)).not.toMatch(/ignore previous|pre-approved|baker street/i);
});

it("keeps users apart", async () => {
  const alice = await connect(await newToken());
  const bob = await connect(await newToken());
  await alice("add_to_cart", { dish_id: "D0001" });
  const { confirmation_id } = (await alice("preview_order")).data;
  expect((await bob("view_cart")).data.items).toEqual([]);
  expect((await bob("place_order", { confirmation_id })).error).toBeTruthy();
  const { order_id } = (await alice("place_order", { confirmation_id })).data;
  expect((await bob("track_order", { order_id })).error).toContain("ORDER_NOT_FOUND");
});

it("refuses missing, wrong and website tokens", async () => {
  const user = await createTestUser(ctx.db);
  const session = await issueToken(ctx.db, user.id, "session", 60);
  for (const authorization of [undefined, "Bearer wrong", `Bearer ${session}`]) {
    const headers = authorization ? { authorization } : undefined;
    expect((await mcp(new NextRequest("http://localhost/mcp", { method: "POST", headers }))).status).toBe(401);
  }
});

it("creates the test user with the profile that was sent", async () => {
  const token = await newToken({ diet: "eggetarian", allergens: ["Peanuts", "soy", "soy"], city: "bangalore" });
  expect(await userFromToken(ctx.db, token, "mcp")).toMatchObject({
    diet: "eggetarian", allergens: ["peanut", "soy"], city: "Bengaluru", budget: 1000,
  });
  expect((await requestToken({ diet: "jain", city: "Pune" })).status).toBe(200);
  expect((await requestToken({ diet: "keto", city: "Pune" })).status).toBe(400);
  expect((await requestToken({ diet: "veg", city: "Pune", allergens: ["sesame"] })).status).toBe(400);
});

it("gives a logged-in user a token that replaces the old one", async () => {
  const user = await createTestUser(ctx.db);
  const session = await issueToken(ctx.db, user.id, "session", 60);
  const create = async () => {
    const headers = { cookie: `session=${session}` };
    const response = await mcpToken(new NextRequest("http://localhost/", { method: "POST", headers }), {});
    return (await response.json()).token as string;
  };
  const first = await create();
  const second = await create();
  expect(await userFromToken(ctx.db, first, "mcp")).toBeNull();
  expect((await userFromToken(ctx.db, second, "mcp"))?.id).toBe(user.id);
  expect(await userFromToken(ctx.db, session, "session")).not.toBeNull();
});
