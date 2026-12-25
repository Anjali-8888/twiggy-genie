import { and, desc, eq, isNull } from "drizzle-orm";
import type { Db } from "@/db";
import { dishes, orderItems, orders, restaurants } from "@/db/schema";
import type { CurrentUser } from "./auth";
import { dishProblem } from "./guardrails";

const ORDERS_TO_CHECK = 20;
const DISHES_TO_REMEMBER = 3;

/** The dishes this user orders most, leaving out any they can't order now. Empty for a new user. */
export async function usualDishes(db: Db, user: CurrentUser) {
  const recent = db
    .select({ id: orders.id, placedAt: orders.placedAt })
    .from(orders)
    .where(and(eq(orders.userId, user.id), isNull(orders.cancelledAt)))
    .orderBy(desc(orders.placedAt))
    .limit(ORDERS_TO_CHECK)
    .as("recent");

  const rows = await db
    .select({ dish: dishes, restaurant: restaurants })
    .from(recent)
    .innerJoin(orderItems, eq(orderItems.orderId, recent.id))
    .innerJoin(dishes, eq(dishes.id, orderItems.dishId))
    .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
    .orderBy(desc(recent.placedAt), dishes.id);

  // The profile, the city or the restaurant may have changed since the order.
  const allowed = rows.filter(
    ({ dish, restaurant }) => restaurant.isOpen && restaurant.city === user.city && !dishProblem(user, dish),
  );
  // Rows are newest first and sort() keeps that order for ties, so the latest dish wins.
  return [...Map.groupBy(allowed, ({ dish }) => dish.id).values()]
    .sort((a, b) => b.length - a.length)
    .slice(0, DISHES_TO_REMEMBER)
    .map((group) => {
      const { dish, restaurant } = group[0];
      return { id: dish.id, name: dish.name, price: dish.price, restaurant: restaurant.name, times: group.length };
    });
}

/** The part of Genie's instructions about past orders. A new user gets nothing extra. */
export function memoryNote(usual: Awaited<ReturnType<typeof usualDishes>>) {
  if (usual.length === 0) return "";
  const list = usual.map((d) => `- ${d.id}: ${d.name} from ${d.restaurant}, ₹${d.price}, ordered ${d.times} time(s)`);
  return `

Past orders of this user, most ordered first. You may mention these without searching:
${list.join("\n")}
- If the message is vague ("something nice"), your one question must offer the first dish by name and restaurant, like "Your usual Masala Dosa from Dosa Point?". If they say yes to that, add it and call preview_order.
- If they ask for "my usual" or "the same as last time", add the first dish and call preview_order.
- If they ask for anything else, follow what they ask and don't mention past orders.`;
}
