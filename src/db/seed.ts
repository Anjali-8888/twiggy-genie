import { readFileSync } from "node:fs";
import { getTableColumns, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { z } from "zod";
import { CITIES, VEG_TYPES } from "@/lib/constants";
import type { Db } from "./index";
import { dishes, restaurants } from "./schema";

// Checking the files here means bad data stops the seed instead of reaching users.
const restaurantRow = z
  .object({
    id: z.string().regex(/^R\d{3}$/),
    name: z.string(),
    city: z.enum(CITIES),
    cuisine: z.string(),
    description: z.string(),
    lat: z.number(),
    lng: z.number(),
    rating: z.number(),
    open_hours: z.string(),
    is_open: z.boolean(),
    price_band: z.number().int().min(1).max(4),
  })
  .transform(({ open_hours, is_open, price_band, ...r }) => ({
    ...r,
    openHours: open_hours,
    isOpen: is_open,
    priceBand: price_band,
  }));

const dishRow = z
  .object({
    id: z.string().regex(/^D\d{4}$/),
    restaurant_id: z.string(),
    name: z.string(),
    veg_type: z.enum(VEG_TYPES),
    jain_friendly: z.boolean(),
    spice_level: z.number().int().min(0).max(5),
    allergens: z.array(z.string()),
    price: z.number().int().positive(),
    prep_minutes: z.number().int().positive(),
    rating: z.number(),
  })
  .transform(({ restaurant_id, veg_type, jain_friendly, spice_level, prep_minutes, ...d }) => ({
    ...d,
    restaurantId: restaurant_id,
    vegType: veg_type,
    jainFriendly: jain_friendly,
    spiceLevel: spice_level,
    prepMinutes: prep_minutes,
  }));

const readJson = (file: string) => JSON.parse(readFileSync(`data/${file}`, "utf8"));

export const loadRestaurants = () => z.array(restaurantRow).parse(readJson("restaurants.json"));
export const loadDishes = () => z.array(dishRow).parse(readJson("dishes.json"));

/** On an id conflict, overwrite every column with the new row's value. */
function overwriteAll(table: PgTable) {
  return Object.fromEntries(
    Object.entries(getTableColumns(table)).map(([key, col]) => [key, sql.raw(`excluded."${col.name}"`)]),
  );
}

/** Safe to run again: existing rows are updated, not duplicated. */
export async function seed(db: Db) {
  const restaurantRows = loadRestaurants();
  const dishRows = loadDishes();

  await db
    .insert(restaurants)
    .values(restaurantRows)
    .onConflictDoUpdate({ target: restaurants.id, set: overwriteAll(restaurants) });

  const BATCH = 500;
  for (let i = 0; i < dishRows.length; i += BATCH) {
    await db
      .insert(dishes)
      .values(dishRows.slice(i, i + BATCH))
      .onConflictDoUpdate({ target: dishes.id, set: overwriteAll(dishes) });
  }
  return { restaurants: restaurantRows.length, dishes: dishRows.length };
}
