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
