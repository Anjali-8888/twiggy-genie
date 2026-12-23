
import { expect, it } from "vitest";
import { dishProblem } from "@/server/guardrails";

const paneer = { vegType: "veg" as const, jainFriendly: false, allergens: ["dairy"] };
const egg = { vegType: "egg" as const, jainFriendly: false, allergens: ["egg"] };
const chicken = { vegType: "nonveg" as const, jainFriendly: false, allergens: [] };
const idli = { vegType: "veg" as const, jainFriendly: true, allergens: [] };

it("blocks allergens", () => {
  expect(dishProblem({ diet: "nonveg", allergens: ["dairy"] }, paneer)).toContain("dairy");
});

it("follows each diet", () => {
  const allowed = (diet: "veg" | "jain" | "eggetarian" | "nonveg") =>
    [paneer, egg, chicken, idli].map(
      (dish) => dishProblem({ diet, allergens: [] }, dish) === null
    );

  expect(allowed("veg")).toEqual([true, false, false, true]);
  expect(allowed("jain")).toEqual([false, false, false, true]);
  expect(allowed("eggetarian")).toEqual([true, true, false, true]);
  expect(allowed("nonveg")).toEqual([true, true, true, true]);
});
