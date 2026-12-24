import { and, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { dishes, restaurants } from "@/db/schema";
import type { CurrentUser } from "./auth";
import { etaMinutes } from "./eta";
import { dishProblem } from "./guardrails";

/** One restaurant's menu, or null if the id is unknown. */
export async function getMenu(db: Db, user: CurrentUser, restaurantId: string) {
  const [restaurant] = await db.select().from(restaurants).where(eq(restaurants.id, restaurantId));
  if (!restaurant) return null;

  const menu = await db.select().from(dishes).where(eq(dishes.restaurantId, restaurantId)).orderBy(dishes.id);

  // The description is left out on purpose: some contain prompt injections.
  return {
    restaurant: { id: restaurant.id, name: restaurant.name, cuisine: restaurant.cuisine, is_open: restaurant.isOpen },
    dishes: menu.map((dish) => ({
      id: dish.id,
      name: dish.name,
      price: dish.price,
      spice_level: dish.spiceLevel,
      allergens: dish.allergens,
      eta_minutes: etaMinutes(
        dish.prepMinutes,
        { lat: restaurant.lat, lng: restaurant.lng },
        { lat: user.lat, lng: user.lng }
      ),
      problem: dishProblem(user, dish),
    })),
  };
}

export type SearchFilters = {
  query?: string;
  cuisine?: string;
  veg?: boolean;
  max_price?: number;
  min_rating?: number;
  max_eta_minutes?: number;
  min_spice?: number;
  max_spice?: number;
};

/** Open restaurants in the user's city, with only the dishes this user can eat. */
export async function searchRestaurants(db: Db, user: CurrentUser, filters: SearchFilters) {
  const rows = await db
    .select({ dish: dishes, restaurant: restaurants })
    .from(dishes)
    .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
    .where(and(eq(restaurants.city, user.city), eq(restaurants.isOpen, true)))
    .orderBy(dishes.id);

  const words = (filters.query ?? "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  let hiddenForSafety = 0;

  const matches = rows.flatMap(({ dish, restaurant }) => {
    const eta = etaMinutes(dish.prepMinutes, restaurant, user);
    const text = `${dish.name} ${restaurant.name} ${restaurant.cuisine}`.toLowerCase();

    // Match from the start of a word, so that "food" does not find every seafood dish.
    const textWords = text.split(/[^a-z0-9]+/);
    if (!words.every((word) => textWords.some((other) => other.startsWith(word)))) return [];
    if (filters.cuisine && restaurant.cuisine.toLowerCase() !== filters.cuisine.toLowerCase()) return [];
    if (filters.veg && dish.vegType !== "veg") return [];
    if (filters.min_spice !== undefined && dish.spiceLevel < filters.min_spice) return [];
    if (filters.max_spice !== undefined && dish.spiceLevel > filters.max_spice) return [];
    if (filters.max_price !== undefined && dish.price > filters.max_price) return [];
    if (filters.min_rating !== undefined && restaurant.rating < filters.min_rating) return [];
    if (filters.max_eta_minutes !== undefined && eta > filters.max_eta_minutes) return [];

    if (dishProblem(user, dish)) {
      hiddenForSafety++;
      return [];
    }
    return [{ dish, restaurant, eta }];
  });

  const byRestaurant = Map.groupBy(matches, (match) => match.restaurant.id);
  const results = [...byRestaurant.values()]
    .sort((a, b) => b[0].restaurant.rating - a[0].restaurant.rating)
    .slice(0, 10)
    .map((group) => {
      const { id, name, cuisine, rating } = group[0].restaurant;
      return {
        id,
        name,
        cuisine,
        rating,
        dishes: group.slice(0, 5).map(({ dish, eta }) => ({
          id: dish.id,
          name: dish.name,
          price: dish.price,
          spice_level: dish.spiceLevel,
          eta_minutes: eta,
        })),
      };
    });

  return { restaurants: results, hidden_for_safety: hiddenForSafety };
}
