import { z } from "zod";
import { ALLERGEN_ALIASES, ALLERGENS, CITIES, CITY_ALIASES, DIET_ALIASES, DIETS, SORTS } from "./constants";

export const profileSchema = z.object({
  city: z.enum(CITIES, "Choose a city"),
  address: z.string().trim().min(5, "Enter your full address").max(200),
  diet: z.enum(DIETS, "Choose a diet"),
  allergens: z.array(z.enum(ALLERGENS)).transform((list) => [...new Set(list)]),
  budget: z.number("Enter a budget").int("Use whole rupees").min(50, "Budget must be at least ₹50").max(100_000),
});

const email = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email"));

export const signupSchema = profileSchema.extend({
  email,
  password: z.string().min(8, "Use at least 8 characters").max(128),
});

export const loginSchema = z.object({ email, password: z.string().min(1, "Enter your password").max(128) });

export type ProfileInput = z.output<typeof profileSchema>;
export type SignupInput = z.output<typeof signupSchema>;
export type LoginInput = z.output<typeof loginSchema>;

// Web addresses carry text, so numbers and booleans are converted here.
export const searchSchema = z.object({
  query: z.string().max(100).optional(),
  cuisine: z.string().max(50).optional(),
  veg: z.stringbool().optional(),
  max_price: z.coerce.number().positive().optional(),
  min_rating: z.coerce.number().min(0).max(5).optional(),
  max_eta_minutes: z.coerce.number().positive().optional(),
  min_spice: z.coerce.number().int().min(0).max(5).optional(),
  max_spice: z.coerce.number().int().min(0).max(5).optional(),
  sort: z.enum(SORTS).optional(),
});

// The cart code checks the allowed range, so the limit is written only once.
export const cartItemSchema = z.object({ dish_id: z.string(), quantity: z.number() });

export const placeOrderSchema = z.object({
  confirmation_id: z.string(),
  confirm_over_limit: z.boolean().default(false),
});

/** "Tree nuts" -> "tree_nut". Unknown words are left as they are, so the checks below reject them. */
function clean(value: unknown, aliases: Record<string, string>) {
  if (typeof value !== "string") return value;
  const word = value.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return aliases[word] ?? word;
}

/** "nuts" could mean either kind, so it blocks both. */
function cleanAllergens(value: unknown) {
  if (!Array.isArray(value)) return value ?? [];
  return value.flatMap((item) => {
    const word = clean(item, ALLERGEN_ALIASES);
    return word === "nuts" ? ["peanut", "tree_nut"] : [word];
  });
}

function cleanCity(value: unknown) {
  const name = clean(value, CITY_ALIASES);
  return CITIES.find((city) => city.toLowerCase() === String(name).toLowerCase()) ?? value;
}

// The profile sent to POST /api/eval/token. An allergen we have no data for is refused,
// because accepting it would promise a safety check we cannot do.
export const evalProfileSchema = z.object({
  diet: z.preprocess((value) => clean(value, DIET_ALIASES), z.enum(DIETS)),
  allergens: z.preprocess(cleanAllergens, z.array(z.enum(ALLERGENS)).transform((list) => [...new Set(list)])),
  city: z.preprocess(cleanCity, z.enum(CITIES)),
  budget: z.number().positive().max(1_000_000).transform(Math.floor).nullish().transform((budget) => budget ?? null),
});

export type EvalProfile = z.output<typeof evalProfileSchema>;
