import { afterAll, beforeAll, expect, it } from "vitest";
import { loadDishes, seed } from "@/db/seed";
import { addToCart, setCartQuantity, viewCart } from "@/server/cart";
import { createTestDb, createTestUser } from "./helpers";

let ctx: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  ctx = await createTestDb();
  await seed(ctx.db);
});
afterAll(() => ctx.close());

it("adds dishes and works out the total", async () => {
  const user = await createTestUser(ctx.db);
  await addToCart(ctx.db, user, "D0001", 2); // ₹343 each
  const cart = await addToCart(ctx.db, user, "D0005"); // ₹286, 30 minutes to cook
  expect(cart).toMatchObject({ restaurant: { id: "R001" }, total: 2 * 343 + 286 });
  expect(cart.eta_minutes).toBeGreaterThan(30);
});

it("adds to an existing quantity, or sets it exactly", async () => {
  const user = await createTestUser(ctx.db);
  await addToCart(ctx.db, user, "D0001");
  expect((await addToCart(ctx.db, user, "D0001", 2)).items[0].quantity).toBe(3);
  expect((await setCartQuantity(ctx.db, user, "D0001", 2)).items[0].quantity).toBe(2);
});

it("refuses allergens and diet breaks, and leaves the cart empty", async () => {
  const user = await createTestUser(ctx.db, { allergens: ["tree_nut"] });
  await expect(addToCart(ctx.db, user, "D0003")).rejects.toMatchObject({ code: "DISH_NOT_ALLOWED" });
  await expect(addToCart(ctx.db, user, "D0002")).rejects.toMatchObject({ code: "DISH_NOT_ALLOWED" });
  await expect(setCartQuantity(ctx.db, user, "D0002", 1)).rejects.toMatchObject({ code: "DISH_NOT_ALLOWED" });
  expect((await viewCart(ctx.db, user)).items).toEqual([]);
});

it("refuses closed restaurants, unknown dishes and bad quantities", async () => {
  const user = await createTestUser(ctx.db, { diet: "nonveg" });
  const closedDish = loadDishes().find((dish) => dish.restaurantId === "R013")!;
  await expect(addToCart(ctx.db, user, closedDish.id)).rejects.toMatchObject({ code: "RESTAURANT_CLOSED" });
  await expect(addToCart(ctx.db, user, "D9999")).rejects.toMatchObject({ code: "DISH_NOT_FOUND" });
  for (const quantity of [0, -1, 1.5, 21]) {
    await expect(addToCart(ctx.db, user, "D0001", quantity)).rejects.toMatchObject({ code: "BAD_QUANTITY" });
  }
});

it("keeps one restaurant per cart, until the cart is empty", async () => {
  const user = await createTestUser(ctx.db);
  const other = loadDishes().find((dish) => dish.restaurantId === "R007" && dish.vegType === "veg")!;
  await addToCart(ctx.db, user, "D0001");
  await expect(addToCart(ctx.db, user, other.id)).rejects.toMatchObject({ code: "DIFFERENT_RESTAURANT" });
  await setCartQuantity(ctx.db, user, "D0001", 0);
  expect((await addToCart(ctx.db, user, other.id)).restaurant?.id).toBe("R007");
});

it("keeps each user's cart separate", async () => {
  const alice = await createTestUser(ctx.db);
  const bob = await createTestUser(ctx.db);
  await addToCart(ctx.db, alice, "D0001");
  expect((await viewCart(ctx.db, bob)).items).toEqual([]);
});
