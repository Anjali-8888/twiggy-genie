import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import type { Db } from "@/db";
import * as schema from "@/db/schema";
import { CITY_CENTRES } from "@/lib/constants";

/** A fresh in-memory Postgres with our real migrations applied. */
export async function createTestDb() {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  return { db, close: () => client.close() };
}

/** Saves a user directly, skipping sign up. */
export async function createTestUser(db: Db, changes: Partial<typeof schema.users.$inferInsert> = {}) {
  const [user] = await db
    .insert(schema.users)
    .values({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      address: "12 MG Road",
      ...CITY_CENTRES.Bengaluru,
      budget: 1000,
      ...changes,
    })
    .returning();
  return user;
}
