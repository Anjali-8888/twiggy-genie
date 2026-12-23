import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dishes, restaurants } from "@/db/schema";
import { loadDishes, seed } from "@/db/seed";
import { createTestDb } from "./helpers";

let ctx: Awaited<ReturnType<typeof createTestDb>>;

beforeAll(async () => {
  ctx = await createTestDb();
  await seed(ctx.db);
});
afterAll(() => ctx.close());

describe("seed", () => {
  it("loads every restaurant and dish", async () => {
    expect(await ctx.db.$count(restaurants)).toBe(120);
    expect(await ctx.db.$count(dishes)).toBe(3000);
  });

  it("keeps the ids and values from the dataset", async () => {
    const [dish] = await ctx.db.select().from(dishes).where(eq(dishes.id, "D0003"));
    expect(dish).toMatchObject({
      restaurantId: "R001",
      name: "Rava Upma",
      vegType: "veg",
      jainFriendly: true,
      allergens: ["gluten", "tree_nut"],
      price: 343,
    });
  });

  it("keeps the 9 closed restaurants closed", async () => {
    expect(await ctx.db.$count(restaurants, eq(restaurants.isOpen, false))).toBe(9);
  });

  it("can run again, repairing changed rows without duplicates", async () => {
    await ctx.db.update(dishes).set({ price: 1 }).where(eq(dishes.id, "D0001"));
    await seed(ctx.db);
    const [dish] = await ctx.db.select().from(dishes).where(eq(dishes.id, "D0001"));
    expect(dish.price).toBe(343);
    expect(await ctx.db.$count(dishes)).toBe(3000);
  });
});

describe("dataset labels", () => {
  it("has no veg dish with meat, fish or egg in its name", () => {
    const wrong = loadDishes().filter(
      (d) => d.vegType === "veg" && /chicken|mutton|lamb|fish|prawn|crab|keema|egg\b/i.test(d.name),
    );
    expect(wrong.map((d) => `${d.id} ${d.name}`)).toEqual([]);
  });

  it("marks only veg dishes as Jain-friendly", () => {
    expect(loadDishes().filter((d) => d.jainFriendly && d.vegType !== "veg")).toEqual([]);
  });
});
