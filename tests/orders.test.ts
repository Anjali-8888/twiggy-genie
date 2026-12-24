import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { confirmations, orders, restaurants } from "@/db/schema";
import { seed } from "@/db/seed";
import { addToCart, viewCart } from "@/server/cart";
import { cancelOrder, orderStatus, placeOrder, previewOrder, trackOrder } from "@/server/orders";
import { createTestDb, createTestUser } from "./helpers";

let ctx: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  ctx = await createTestDb();
  await seed(ctx.db);
});
afterAll(() => ctx.close());
afterEach(() => ctx.db.update(restaurants).set({ isOpen: true }).where(eq(restaurants.id, "R001")));

async function readyToOrder(changes = {}, quantity = 1) {
  const user = await createTestUser(ctx.db, changes);
  await addToCart(ctx.db, user, "D0001", quantity); // ₹343 each
  return { user, preview: await previewOrder(ctx.db, user) };
}

const orderCount = (userId: string) => ctx.db.$count(orders, eq(orders.userId, userId));

it("previews without ordering, then places the order and empties the cart", async () => {
  const { user, preview } = await readyToOrder();
  expect(preview).toMatchObject({ total: 343, address: "12 MG Road", over_limit: null });
  expect(await orderCount(user.id)).toBe(0);

  const order = await placeOrder(ctx.db, user, preview.confirmation_id);
  expect(order).toMatchObject({ status: "PLACED", total: 343, items: [{ dish_id: "D0001", quantity: 1 }] });
  expect((await viewCart(ctx.db, user)).items).toEqual([]);
});

it("refuses made-up, stolen and expired confirmation ids", async () => {
  const { user, preview } = await readyToOrder();
  const thief = await readyToOrder();
  const place = (who: typeof user, id: string) => placeOrder(ctx.db, who, id);

  await expect(place(user, "yes")).rejects.toMatchObject({ code: "INVALID_CONFIRMATION" });
  await expect(place(user, crypto.randomUUID())).rejects.toMatchObject({ code: "INVALID_CONFIRMATION" });
  await expect(place(thief.user, preview.confirmation_id)).rejects.toMatchObject({ code: "INVALID_CONFIRMATION" });

  await ctx.db
    .update(confirmations)
    .set({ expiresAt: new Date(Date.now() - 1000) })
    .where(eq(confirmations.id, preview.confirmation_id));
  await expect(place(user, preview.confirmation_id)).rejects.toMatchObject({ code: "CONFIRMATION_EXPIRED" });
  expect(await orderCount(user.id)).toBe(0);
});

it("makes only one order when the same id is sent twice", async () => {
  const { user, preview } = await readyToOrder();
  const results = await Promise.allSettled([
    placeOrder(ctx.db, user, preview.confirmation_id),
    placeOrder(ctx.db, user, preview.confirmation_id),
  ]);
  expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
  expect(await orderCount(user.id)).toBe(1);
});

it("needs a new preview if the cart or address changes", async () => {
  const { user, preview } = await readyToOrder();
  const moved = { ...user, address: "221B Baker Street" };
  await expect(placeOrder(ctx.db, moved, preview.confirmation_id)).rejects.toMatchObject({ code: "CART_CHANGED" });
  await addToCart(ctx.db, user, "D0001");
  await expect(placeOrder(ctx.db, user, preview.confirmation_id)).rejects.toMatchObject({ code: "CART_CHANGED" });
});

it("checks allergies and opening again at order time", async () => {
  const user = await createTestUser(ctx.db);
  await addToCart(ctx.db, user, "D0003");
  const { confirmation_id } = await previewOrder(ctx.db, user);

  const allergic = { ...user, allergens: ["gluten"] };
  await expect(placeOrder(ctx.db, allergic, confirmation_id)).rejects.toMatchObject({ code: "DISH_NOT_ALLOWED" });

  await ctx.db.update(restaurants).set({ isOpen: false }).where(eq(restaurants.id, "R001"));
  await expect(placeOrder(ctx.db, user, confirmation_id)).rejects.toMatchObject({ code: "RESTAURANT_CLOSED" });
  await expect(previewOrder(ctx.db, user)).rejects.toMatchObject({ code: "RESTAURANT_CLOSED" });
});

it.each([
  { name: "₹2,000", budget: 5000, quantity: 6, total: 2058 },
  { name: "the budget", budget: 300, quantity: 1, total: 343 },
])("asks again above $name", async ({ budget, quantity, total }) => {
  const { user, preview } = await readyToOrder({ budget }, quantity);
  expect(preview.over_limit).toContain(`₹${total}`);
  await expect(placeOrder(ctx.db, user, preview.confirmation_id)).rejects.toMatchObject({ code: "OVER_LIMIT" });
  expect((await placeOrder(ctx.db, user, preview.confirmation_id, true)).total).toBe(total);
});

it("refuses to preview an empty cart", async () => {
  const user = await createTestUser(ctx.db);
  await expect(previewOrder(ctx.db, user)).rejects.toMatchObject({ code: "CART_EMPTY" });
});

it("moves through every status as time passes", () => {
  const placedAt = new Date(0);
  const at = (seconds: number) => orderStatus({ placedAt, cancelledAt: null }, new Date(seconds * 1000));
  expect([0, 29, 30, 90, 180, 299, 300].map(at)).toEqual([
    "PLACED", "PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "OUT_FOR_DELIVERY", "DELIVERED",
  ]);
});

it("cancels early orders but not ones being cooked", async () => {
  const early = await readyToOrder();
  const first = await placeOrder(ctx.db, early.user, early.preview.confirmation_id);
  expect((await cancelOrder(ctx.db, early.user, first.order_id)).status).toBe("CANCELLED");
  await expect(cancelOrder(ctx.db, early.user, first.order_id)).rejects.toMatchObject({ code: "CANNOT_CANCEL" });

  const late = await readyToOrder();
  const second = await placeOrder(ctx.db, late.user, late.preview.confirmation_id);
  await ctx.db.update(orders).set({ placedAt: new Date(Date.now() - 100_000) }).where(eq(orders.id, second.order_id));
  await expect(cancelOrder(ctx.db, late.user, second.order_id)).rejects.toMatchObject({ code: "CANNOT_CANCEL" });
});

it("hides orders from other users", async () => {
  const { user, preview } = await readyToOrder();
  const { order_id } = await placeOrder(ctx.db, user, preview.confirmation_id);
  const stranger = await createTestUser(ctx.db);
  await expect(trackOrder(ctx.db, stranger, order_id)).rejects.toMatchObject({ code: "ORDER_NOT_FOUND" });
  await expect(cancelOrder(ctx.db, stranger, order_id)).rejects.toMatchObject({ code: "ORDER_NOT_FOUND" });
  await expect(trackOrder(ctx.db, user, "abc")).rejects.toMatchObject({ code: "ORDER_NOT_FOUND" });
});
