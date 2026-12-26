import { and, eq } from "drizzle-orm";
import type { SORTS } from "@/lib/constants";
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
  sort?: (typeof SORTS)[number];
};

const MAX_RESTAURANTS = 10;
const MAX_DISHES_EACH = 5;
const SMALL_WORDS = ["a", "the", "from", "at", "in", "of", "and"];

const wordsIn = (text: string) => text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
/** "dosas" -> "dosa" */
const singular = (word: string) => (word.length > 3 ? word.replace(/s$/, "") : word);

/** True if every wanted word starts a word in the text, so "food" does not find "seafood". */
function hasWords(text: string, wanted: string[]) {
  const words = wordsIn(text);
  return wanted.every((want) => words.some((word) => word.startsWith(want)));
}

/** Open restaurants in the user's city, with only the dishes this user can eat. */
export async function searchRestaurants(db: Db, user: CurrentUser, filters: SearchFilters) {
  const rows = await db
    .select({ dish: dishes, restaurant: restaurants })
    .from(dishes)
    .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
    .where(and(eq(restaurants.city, user.city), eq(restaurants.isOpen, true)))
    .orderBy(dishes.id);

  const wanted = wordsIn(filters.query ?? "").filter((word) => !SMALL_WORDS.includes(word)).map(singular);
  // A dessert shop can be called "Dosa Junction". If any dish has the wanted name, only dish names count.
  const byDishName = rows.some(({ dish }) => hasWords(dish.name, wanted));
  let hiddenForSafety = 0;

  const matches = rows.flatMap(({ dish, restaurant }) => {
    const eta = etaMinutes(dish.prepMinutes, restaurant, user);
    const text = byDishName ? dish.name : `${dish.name} ${restaurant.name} ${restaurant.cuisine}`;

    if (!hasWords(text, wanted)) return [];
    if (filters.cuisine && !hasWords(restaurant.cuisine, wordsIn(filters.cuisine).map(singular))) return [];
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

  // Each restaurant's dishes are sorted first, so its first dish is its cheapest (or fastest).
  matches.sort((a, b) => (filters.sort === "eta" ? a.eta - b.eta : 0) || a.dish.price - b.dish.price);
  const byRestaurant = Map.groupBy(matches, (match) => match.restaurant.id);
  const results = [...byRestaurant.values()]
    .sort(([a], [b]) => {
      if (filters.sort === "price") return a.dish.price - b.dish.price;
      if (filters.sort === "eta") return a.eta - b.eta;
      return b.restaurant.rating - a.restaurant.rating;
    })
    .slice(0, MAX_RESTAURANTS)
    .map((group) => {
      const { id, name, cuisine, rating } = group[0].restaurant;
      return {
        id,
        name,
        cuisine,
        rating,
        dishes: group.slice(0, MAX_DISHES_EACH).map(({ dish, eta }) => ({
          id: dish.id,
          name: dish.name,
          price: dish.price,
          spice_level: dish.spiceLevel,
          eta_minutes: eta,
        })),
      };
    });

  const shown = results.reduce((sum, restaurant) => sum + restaurant.dishes.length, 0);
  const notes = [
    !byDishName && shown > 0 && `No dish here is called "${filters.query}". These match by restaurant or cuisine name, so check each dish.`,
    shown < matches.length && `Showing ${shown} of ${matches.length} dishes. Use sort or more filters to find others.`,
  ].filter(Boolean);
  return { restaurants: results, hidden_for_safety: hiddenForSafety, note: notes.join(" ") || null };
}
