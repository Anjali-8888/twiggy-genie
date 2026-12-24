import { z } from "zod";
import { ALLERGENS, CITIES, DIETS } from "./constants";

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
});

// The cart code checks the allowed range, so the limit is written only once.
export const cartItemSchema = z.object({ dish_id: z.string(), quantity: z.number() });

export const placeOrderSchema = z.object({
  confirmation_id: z.string(),
  confirm_over_limit: z.boolean().default(false),
});
