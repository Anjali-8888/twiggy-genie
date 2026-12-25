import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { restaurants, users } from "@/db/schema";
import { seed } from "@/db/seed";
import type { CurrentUser } from "@/server/auth";
import { addToCart } from "@/server/cart";
import { memoryNote, usualDishes } from "@/server/memory";
import { cancelOrder, placeOrder, previewOrder } from "@/server/orders";
import { createTestDb, createTestUser } from "./helpers";

let ctx: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  ctx = await createTestDb();
  await seed(ctx.db);
});
afterAll(() => ctx.close());

async function order(user: CurrentUser, dishId: string) {
  await addToCart(ctx.db, user, dishId);
  const { confirmation_id } = await previewOrder(ctx.db, user);
  return placeOrder(ctx.db, user, confirmation_id, true);
}
const usualIds = async (user: CurrentUser) => (await usualDishes(ctx.db, user)).map((dish) => dish.id);

it("puts the most ordered dish first and leaves out cancelled orders", async () => {
  const user = await createTestUser(ctx.db);
  await order(user, "D0001");
  await order(user, "D0001");
  await order(user, "D0005");
  await cancelOrder(ctx.db, user, (await order(user, "D0006")).order_id);

  const usual = await usualDishes(ctx.db, user);
  expect(usual.map(({ id, times }) => [id, times])).toEqual([["D0001", 2], ["D0005", 1]]);
  expect(memoryNote(usual)).toContain("D0001: Mysore Masala Dosa from Chaat Hub 1, ₹343, ordered 2 time(s)");
});

it("gives a new user nothing, even when others have orders", async () => {
  const usual = await usualDishes(ctx.db, await createTestUser(ctx.db));
  expect(usual).toEqual([]);
  expect(memoryNote(usual)).toBe("");
});

it("forgets dishes the user can't order any more", async () => {
  const user = await createTestUser(ctx.db);
  await order(user, "D0010"); // contains peanut
  await order(user, "D0001");
  await ctx.db.update(users).set({ allergens: ["peanut"] }).where(eq(users.id, user.id));
  expect(await usualIds({ ...user, allergens: ["peanut"] })).toEqual(["D0001"]);
  expect(await usualIds({ ...user, city: "Pune" })).toEqual([]);

  await ctx.db.update(restaurants).set({ isOpen: false }).where(eq(restaurants.id, "R001"));
  expect(await usualIds(user)).toEqual([]);
});
