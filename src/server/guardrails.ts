
import type { dishes, users } from "@/db/schema";

type Eater = Pick<typeof users.$inferSelect, "diet" | "allergens">;
type Food = Pick<typeof dishes.$inferSelect, "vegType" | "jainFriendly" | "allergens">;

/** Returns why the user can't have this dish, or null if it is safe. */
export function dishProblem(user: Eater, dish: Food): string | null {
  const found = dish.allergens.filter((a) => user.allergens.includes(a));

  if (found.length > 0) return `Contains ${found.join(", ")}`;

  if (user.diet === "veg" && dish.vegType !== "veg")
    return "Not vegetarian";

  if (user.diet === "jain" && !dish.jainFriendly)
    return "Not Jain-friendly";

  if (user.diet === "eggetarian" && dish.vegType === "nonveg")
    return "Not eggetarian";

  return null;
}
