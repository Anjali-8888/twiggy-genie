import { expect, it } from "vitest";
import { evalProfileSchema } from "@/lib/validation";

it("accepts other spellings", () => {
  expect(evalProfileSchema.parse({ diet: "Non-Veg", allergens: ["Prawns", "nuts", "peanuts"], city: "new delhi", budget: 500 })).toEqual({
    diet: "nonveg", allergens: ["shellfish", "peanut", "tree_nut"], city: "Delhi", budget: 500,
  });
  expect(evalProfileSchema.parse({ diet: "Veg", allergens: null, city: "Bombay" })).toEqual({ diet: "veg", allergens: [], city: "Mumbai", budget: null });
});

it.each([{ diet: "vegan" }, { allergens: ["sesame"] }, { city: "Kolkata" }, { budget: 3_000_000_000 }])("refuses %j", (change) => {
  expect(evalProfileSchema.safeParse({ diet: "veg", allergens: [], city: "Pune", budget: 500, ...change }).success).toBe(false);
});
