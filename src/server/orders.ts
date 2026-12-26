import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import { confirmations, orderItems, orders, restaurants } from "@/db/schema";
import type { CurrentUser } from "./auth";
import { type CartRow, clearCart, loadCartRows, lockUser, summariseCart } from "./cart";
import { AppError } from "./errors";
import { dishProblem } from "./guardrails";

const CONFIRMATION_MINUTES = 10;
const HIGH_VALUE = 2000;

// The simulator: each status starts this many seconds after the order is placed.
const TIMELINE = [
  { status: "DELIVERED", after: 300 },
  { status: "OUT_FOR_DELIVERY", after: 180 },
  { status: "PREPARING", after: 90 },
  { status: "ACCEPTED", after: 30 },
  { status: "PLACED", after: 0 },
] as const;

export type OrderStatus = (typeof TIMELINE)[number]["status"] | "CANCELLED";

export function orderStatus(order: { placedAt: Date; cancelledAt: Date | null }, now = new Date()): OrderStatus {
  if (order.cancelledAt) return "CANCELLED";
  const seconds = (now.getTime() - order.placedAt.getTime()) / 1000;
  return TIMELINE.find(({ after }) => seconds >= after)?.status ?? "PLACED";
}

/** Changes if the dishes, quantities, prices or address change. */
function cartFingerprint(user: CurrentUser, rows: CartRow[]) {
  const content = rows.map(({ dish, quantity }) => [dish.id, quantity, dish.price]);
  return createHash("sha256").update(JSON.stringify([user.address, content])).digest("hex");
}

/** Checked at preview and again at order time, because the profile or restaurant may have changed. */
function checkCart(user: CurrentUser, rows: CartRow[]) {
  if (rows.length === 0) throw new AppError("CART_EMPTY", "The cart is empty.");
  const { restaurant } = rows[0];
  if (!restaurant.isOpen) throw new AppError("RESTAURANT_CLOSED", `${restaurant.name} is closed.`);
  for (const { dish } of rows) {
    const problem = dishProblem(user, dish);
    if (problem) throw new AppError("DISH_NOT_ALLOWED", `${dish.name} can't be ordered: ${problem}.`);
  }
}

/** Why this total needs a second "yes", or null if one is enough. */
function overLimitReason(user: CurrentUser, total: number) {
  const limits = [];
  if (total > HIGH_VALUE) limits.push(`₹${HIGH_VALUE}`);
  if (user.budget !== null && total > user.budget) limits.push(`the user's budget of ₹${user.budget}`);
  return limits.length > 0 ? `The total of ₹${total} is above ${limits.join(" and ")}.` : null;
}

export async function previewOrder(db: Db, user: CurrentUser) {
  const rows = await loadCartRows(db, user.id);
  checkCart(user, rows);
  const cart = summariseCart(user, rows);

  const [confirmation] = await db
    .insert(confirmations)
    .values({
      userId: user.id,
      cartHash: cartFingerprint(user, rows),
      total: cart.total,
      expiresAt: new Date(Date.now() + CONFIRMATION_MINUTES * 60_000),
    })
    .returning();

  return {
    confirmation_id: confirmation.id,
    expires_at: confirmation.expiresAt.toISOString(),
    ...cart,
    address: user.address,
    over_limit: overLimitReason(user, cart.total),
  };
}

/**
 * Turns a previewed cart into an order.
 * overLimitConfirmed must be true when the preview had an over_limit reason.
 */
export async function placeOrder(db: Db, user: CurrentUser, confirmationId: string, overLimitConfirmed = false) {
  const invalid = new AppError("INVALID_CONFIRMATION", "This confirmation id is not valid. Preview the order first.");
  if (!isUuid(confirmationId)) throw invalid;

  // If anything below throws, the whole transaction is undone.
  return db.transaction(async (tx) => {
    await lockUser(tx, user.id);

    const [confirmation] = await tx
      .select()
      .from(confirmations)
      .where(and(eq(confirmations.id, confirmationId), eq(confirmations.userId, user.id)));
    if (!confirmation) throw invalid;
    if (confirmation.usedAt) throw new AppError("CONFIRMATION_USED", "This order was already placed.");
    if (confirmation.expiresAt <= new Date()) {
      throw new AppError("CONFIRMATION_EXPIRED", "This confirmation has expired. Preview the order again.");
    }

    const rows = await loadCartRows(tx, user.id);
    checkCart(user, rows);
    if (cartFingerprint(user, rows) !== confirmation.cartHash) {
      throw new AppError("CART_CHANGED", "The cart or address changed after the preview. Preview the order again.");
    }

    const cart = summariseCart(user, rows);
    const reason = overLimitReason(user, cart.total);
    if (reason && !overLimitConfirmed) {
      throw new AppError("OVER_LIMIT", `${reason} Ask the user to confirm this amount again.`);
    }

    await tx.update(confirmations).set({ usedAt: new Date() }).where(eq(confirmations.id, confirmation.id));
    const [order] = await tx
      .insert(orders)
      .values({
        userId: user.id,
        restaurantId: rows[0].restaurant.id,
        confirmationId: confirmation.id,
        address: user.address,
        total: cart.total,
        etaMinutes: cart.eta_minutes!, // never null here: the cart is not empty
        placedAt: new Date(),
      })
      .returning();
    await tx.insert(orderItems).values(
      rows.map(({ dish, quantity }) => ({
        orderId: order.id,
        dishId: dish.id,
        name: dish.name,
        price: dish.price,
        quantity,
      })),
    );
    await clearCart(tx, user.id);
    return trackOrder(tx, user, order.id);
  });
}

export async function trackOrder(db: Db, user: CurrentUser, orderId: string) {
  const { order, restaurant } = await findOrder(db, user, orderId);
  const items = await db
    .select({
      dish_id: orderItems.dishId,
      name: orderItems.name,
      price: orderItems.price,
      quantity: orderItems.quantity,
    })
    .from(orderItems)
    .where(eq(orderItems.orderId, order.id))
    .orderBy(orderItems.dishId);

  return {
    order_id: order.id,
    status: orderStatus(order),
    restaurant,
    items,
    total: order.total,
    address: order.address,
    eta_minutes: order.etaMinutes,
    placed_at: order.placedAt.toISOString(),
  };
}

/** Allowed only until the restaurant starts cooking. */
export async function cancelOrder(db: Db, user: CurrentUser, orderId: string) {
  return db.transaction(async (tx) => {
    await lockUser(tx, user.id);
    const { order } = await findOrder(tx, user, orderId);
    const status = orderStatus(order);
    if (status !== "PLACED" && status !== "ACCEPTED") {
      throw new AppError("CANNOT_CANCEL", `The order is already ${status}, so it can't be cancelled.`);
    }
    await tx.update(orders).set({ cancelledAt: new Date() }).where(eq(orders.id, order.id));
    return trackOrder(tx, user, orderId);
  });
}

/** Someone else's order looks exactly like one that does not exist. */
async function findOrder(db: Db, user: CurrentUser, orderId: string) {
  const [row] = isUuid(orderId)
    ? await db
        .select({ order: orders, restaurant: { id: restaurants.id, name: restaurants.name } })
        .from(orders)
        .innerJoin(restaurants, eq(restaurants.id, orders.restaurantId))
        .where(and(eq(orders.id, orderId), eq(orders.userId, user.id)))
    : [];
  if (!row) throw new AppError("ORDER_NOT_FOUND", "There is no order with this id.", 404);
  return row;
}

// Postgres throws an ugly error if a uuid column is compared with other text.
const isUuid = (text: string) => z.guid().safeParse(text).success;
