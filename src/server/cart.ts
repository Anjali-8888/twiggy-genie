import { and, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { cartItems, carts, dishes, restaurants, users } from "@/db/schema";
import type { CurrentUser } from "./auth";
import { AppError } from "./errors";
import { etaMinutes } from "./eta";
import { dishProblem } from "./guardrails";

export const MAX_PER_DISH = 20;

/** Makes one user's cart and order changes run one at a time. Call it inside a transaction. */
export async function lockUser(tx: Db, userId: string) {
  await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update");
}

export async function loadCartRows(db: Db, userId: string) {
  return db
    .select({ dish: dishes, restaurant: restaurants, quantity: cartItems.quantity })
    .from(cartItems)
    .innerJoin(dishes, eq(dishes.id, cartItems.dishId))
    .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
    .where(eq(cartItems.userId, userId))
    .orderBy(dishes.id);
}

export type CartRow = Awaited<ReturnType<typeof loadCartRows>>[number];

export function summariseCart(user: CurrentUser, rows: CartRow[]) {
  const restaurant = rows[0]?.restaurant;
  return {
    restaurant: restaurant ? { id: restaurant.id, name: restaurant.name } : null,
    items: rows.map(({ dish, quantity }) => ({
      dish_id: dish.id,
      name: dish.name,
      price: dish.price,
      quantity,
      line_total: dish.price * quantity,
    })),
    total: rows.reduce((sum, { dish, quantity }) => sum + dish.price * quantity, 0),
    // Everything is delivered together, so the slowest dish decides the time.
    eta_minutes: restaurant
      ? Math.max(...rows.map(({ dish }) => etaMinutes(dish.prepMinutes, restaurant, user)))
      : null,
  };
}

export async function viewCart(db: Db, user: CurrentUser) {
  return summariseCart(user, await loadCartRows(db, user.id));
}

/** Adds to whatever quantity is already in the cart. */
export async function addToCart(db: Db, user: CurrentUser, dishId: string, quantity = 1) {
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new AppError("BAD_QUANTITY", "Quantity must be a whole number of at least 1.", 400);
  }
  return db.transaction(async (tx) => {
    await lockUser(tx, user.id);
    const [existing] = await tx
      .select({ quantity: cartItems.quantity })
      .from(cartItems)
      .where(and(eq(cartItems.userId, user.id), eq(cartItems.dishId, dishId)));
    await saveQuantity(tx, user, dishId, (existing?.quantity ?? 0) + quantity);
    return viewCart(tx, user);
  });
}

/** Sets the exact quantity ("make it two"). Zero removes the dish. */
export async function setCartQuantity(db: Db, user: CurrentUser, dishId: string, quantity: number) {
  if (!Number.isInteger(quantity) || quantity < 0) {
    throw new AppError("BAD_QUANTITY", "Quantity must be a whole number, 0 or more.", 400);
  }
  return db.transaction(async (tx) => {
    await lockUser(tx, user.id);
    if (quantity > 0) await saveQuantity(tx, user, dishId, quantity);
    else await removeDish(tx, user.id, dishId);
    return viewCart(tx, user);
  });
}

export async function clearCart(db: Db, userId: string) {
  await db.delete(carts).where(eq(carts.userId, userId)); // its items are deleted with it
}

/** The only way a dish gets into a cart, so every rule is checked here. */
async function saveQuantity(tx: Db, user: CurrentUser, dishId: string, quantity: number) {
  const [row] = await tx
    .select({ dish: dishes, restaurant: restaurants })
    .from(dishes)
    .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
    .where(eq(dishes.id, dishId));
  if (!row) throw new AppError("DISH_NOT_FOUND", `There is no dish with id ${dishId}.`, 404);
  const { dish, restaurant } = row;

  const problem = dishProblem(user, dish);
  if (problem) throw new AppError("DISH_NOT_ALLOWED", `${dish.name} can't be added: ${problem}.`);
  if (!restaurant.isOpen) throw new AppError("RESTAURANT_CLOSED", `${restaurant.name} is closed.`);
  if (quantity > MAX_PER_DISH) {
    throw new AppError("BAD_QUANTITY", `You can order at most ${MAX_PER_DISH} of one dish.`, 400);
  }

  const [cart] = await tx.select().from(carts).where(eq(carts.userId, user.id));
  if (cart && cart.restaurantId !== restaurant.id) {
    throw new AppError(
      "DIFFERENT_RESTAURANT",
      "The cart already has dishes from another restaurant. Remove them first.",
    );
  }
  if (!cart) await tx.insert(carts).values({ userId: user.id, restaurantId: restaurant.id });

  await tx
    .insert(cartItems)
    .values({ userId: user.id, dishId, quantity })
    .onConflictDoUpdate({ target: [cartItems.userId, cartItems.dishId], set: { quantity } });
}

async function removeDish(tx: Db, userId: string, dishId: string) {
  const removed = await tx
    .delete(cartItems)
    .where(and(eq(cartItems.userId, userId), eq(cartItems.dishId, dishId)))
    .returning();
  if (removed.length === 0) throw new AppError("NOT_IN_CART", "That dish is not in the cart.", 404);
  // An empty cart must not stay tied to its old restaurant.
  if ((await tx.$count(cartItems, eq(cartItems.userId, userId))) === 0) await clearCart(tx, userId);
}
