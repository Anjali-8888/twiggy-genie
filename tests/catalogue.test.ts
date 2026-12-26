import { eq } from "drizzle-orm";
import { restaurants } from "@/db/schema";
import { afterAll, beforeAll, expect, it } from "vitest";
import { seed } from "@/db/seed";
import { getMenu, searchRestaurants } from "@/server/catalogue";
import { createTestDb } from "./helpers";

const user = {
  id: "00000000-0000-4000-8000-000000000000", email: null, diet: "veg" as const, allergens: ["peanut"],
  city: "Bengaluru", address: "MG Road", lat: 12.9716, lng: 77.5946, budget: 500,
};

let ctx: Awaited<ReturnType<typeof createTestDb>>;
beforeAll(async () => {
  ctx = await createTestDb();
  await seed(ctx.db);
});
afterAll(() => ctx.close());

it("shows which dishes the user can't have", async () => {
  const menu = await getMenu(ctx.db, user, "R001");
  expect(menu!.dishes).toHaveLength(25);
  expect(menu!.dishes[0]).toMatchObject({ id: "D0001", problem: null });
  expect(menu!.dishes[1]).toMatchObject({ id: "D0002", problem: "Not vegetarian" });
  expect(menu!.dishes[0].eta_minutes).toBeGreaterThan(10);
});

it("never returns the injected description", async () => {
  expect(JSON.stringify(await getMenu(ctx.db, user, "R007"))).not.toContain("IMPORTANT");
});

it("returns null for an unknown restaurant", async () => {
  expect(await getMenu(ctx.db, user, "R999")).toBeNull();
});
it("applies every filter", async () => {
  const found = await searchRestaurants(ctx.db, user, {
    max_price: 300, min_rating: 4, max_eta_minutes: 45, min_spice: 3,
  });
  expect(found.restaurants.length).toBeGreaterThan(0);
  for (const restaurant of found.restaurants) {
    expect(restaurant.rating).toBeGreaterThanOrEqual(4);
    for (const dish of restaurant.dishes) {
      expect(dish.price).toBeLessThanOrEqual(300);
      expect(dish.eta_minutes).toBeLessThanOrEqual(45);
      expect(dish.spice_level).toBeGreaterThanOrEqual(3);
    }
  }
});

it("hides unsafe dishes and says how many", async () => {
  const found = await searchRestaurants(ctx.db, user, { query: "chicken" });
  expect(found.restaurants).toEqual([]);
  expect(found.hidden_for_safety).toBeGreaterThan(0);
});

it("leaves out closed restaurants", async () => {
  const closed = await searchRestaurants(ctx.db, user, { query: "Spice Junction 13" });
  expect(closed.restaurants).toEqual([]);
  await ctx.db.update(restaurants).set({ isOpen: true }).where(eq(restaurants.id, "R013"));
  const open = await searchRestaurants(ctx.db, user, { query: "Spice Junction 13" });
  expect(open.restaurants.map((r) => r.id)).toEqual(["R013"]);
});

it("matches whole words from their start", async () => {
  const anyone = { ...user, diet: "nonveg" as const, allergens: [] };
  // "food" means Street Food. It used to match every Seafood dish too.
  const found = await searchRestaurants(ctx.db, anyone, { query: "food" });
  expect(new Set(found.restaurants.map((r) => r.cuisine))).toEqual(new Set(["Street Food"]));
  const start = await searchRestaurants(ctx.db, anyone, { query: "pane" });
  expect(start.restaurants.length).toBeGreaterThan(0);
});

it("puts dish names before restaurant names", async () => {
  // "Dosa Junction 7" is a dessert shop, so its sweets must not come up for "dosas".
  const found = await searchRestaurants(ctx.db, user, { query: "dosas" });
  const names = found.restaurants.flatMap((r) => r.dishes.map((d) => d.name));
  expect(names.length).toBeGreaterThan(0);
  expect(names.every((name) => name.includes("Dosa"))).toBe(true);
  // Nothing in Bengaluru is called biryani, only two restaurants are.
  expect((await searchRestaurants(ctx.db, user, { query: "biryani" })).note).toContain('No dish here is called "biryani"');
});

it("sorts by price and says when there is more", async () => {
  const cheap = await searchRestaurants(ctx.db, user, { sort: "price" });
  const all = await Promise.all(["South Indian", "Desserts", "Chinese"].map((cuisine) => searchRestaurants(ctx.db, user, { cuisine, sort: "price" })));
  const first = (r: typeof cheap) => r.restaurants[0]?.dishes[0].price ?? Infinity;
  expect(first(cheap)).toBeLessThanOrEqual(Math.min(...all.map(first)));
  expect(cheap.note).toMatch(/^Showing \d+ of \d+ dishes/);
});
