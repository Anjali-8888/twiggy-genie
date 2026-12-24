import { NextRequest } from "next/server";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { GET as getCart, POST as addItem, PUT as setItem } from "@/app/api/cart/route";
import { POST as cancel } from "@/app/api/orders/[id]/cancel/route";
import { GET as track } from "@/app/api/orders/[id]/route";
import { POST as preview } from "@/app/api/orders/preview/route";
import { POST as place } from "@/app/api/orders/route";
import { GET as menu } from "@/app/api/restaurants/[id]/menu/route";
import { GET as search } from "@/app/api/restaurants/route";
import { seed } from "@/db/seed";
import { issueToken } from "@/server/auth";
import { createTestDb, createTestUser } from "./helpers";

let ctx: Awaited<ReturnType<typeof createTestDb>>;
vi.mock("@/db", () => ({ getDb: () => ctx.db }));
beforeAll(async () => {
  ctx = await createTestDb();
  await seed(ctx.db);
});
afterAll(() => ctx.close());

const withId = (id: string) => ({ params: Promise.resolve({ id }) });

/** Logs in a new user and returns a function that makes their requests. */
async function newSession(changes = {}) {
  const user = await createTestUser(ctx.db, changes);
  const session = await issueToken(ctx.db, user.id, "session", 60);
  return (path = "/", body?: unknown) =>
    new NextRequest(`http://localhost${path}`, {
      method: body === undefined ? "GET" : "POST",
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: { cookie: `session=${session}` },
    });
}

it("goes from search to a tracked and cancelled order", async () => {
  const as = await newSession();

  const found = await (await search(as("/?query=dosa&max_price=350&veg=true&cuisine="), {})).json();
  expect(found.restaurants.length).toBeGreaterThan(0);
  expect((await (await menu(as(), withId("R001"))).json()).dishes).toHaveLength(25);

  await addItem(as("/", { dish_id: "D0001", quantity: 1 }), {});
  await setItem(as("/", { dish_id: "D0001", quantity: 2 }), {});
  expect(await (await getCart(as(), {})).json()).toMatchObject({ total: 686 });

  const { confirmation_id } = await (await preview(as("/", {}), {})).json();
  const order = await (await place(as("/", { confirmation_id }), {})).json();
  expect(await (await track(as(), withId(order.order_id))).json()).toMatchObject({ status: "PLACED", total: 686 });
  expect(await (await cancel(as("/", {}), withId(order.order_id))).json()).toMatchObject({ status: "CANCELLED" });
});

it("sends broken rules back as a clear error", async () => {
  const as = await newSession({ allergens: ["gluten"] });
  const response = await addItem(as("/", { dish_id: "D0003", quantity: 1 }), {});
  expect(response.status).toBe(409);
  expect(await response.json()).toEqual({
    code: "DISH_NOT_ALLOWED",
    error: "Rava Upma can't be added: Contains gluten.",
  });
});

it("asks for a second confirmation above the budget", async () => {
  const as = await newSession({ budget: 300 });
  await addItem(as("/", { dish_id: "D0001", quantity: 1 }), {});
  const { confirmation_id } = await (await preview(as("/", {}), {})).json();
  expect((await (await place(as("/", { confirmation_id }), {})).json()).code).toBe("OVER_LIMIT");
  expect((await place(as("/", { confirmation_id, confirm_over_limit: true }), {})).status).toBe(200);
});

it("rejects bad input and unknown ids", async () => {
  const as = await newSession();
  expect((await search(as("/?max_price=cheap"), {})).status).toBe(400);
  expect((await addItem(as("/", { dish_id: "D0001" }), {})).status).toBe(400);
  expect((await place(as("/", {}), {})).status).toBe(400);
  expect((await menu(as(), withId("R999"))).status).toBe(404);
  expect((await track(as(), withId("abc"))).status).toBe(404);
});

it("needs a login on every route", async () => {
  const visitor = () => new NextRequest("http://localhost/");
  const responses = await Promise.all([
    search(visitor(), {}),
    menu(visitor(), withId("R001")),
    getCart(visitor(), {}),
    addItem(visitor(), {}),
    setItem(visitor(), {}),
    preview(visitor(), {}),
    place(visitor(), {}),
    track(visitor(), withId("abc")),
    cancel(visitor(), withId("abc")),
  ]);
  expect(responses.map((response) => response.status)).toEqual(Array(9).fill(401));
});
