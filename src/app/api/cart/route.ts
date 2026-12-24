import { getDb } from "@/db";
import { cartItemSchema } from "@/lib/validation";
import { addToCart, setCartQuantity, viewCart } from "@/server/cart";
import { readBody, withUser } from "@/server/http";

export const GET = withUser((_request, user) => viewCart(getDb(), user));

/** Adds to the quantity already in the cart. */
export const POST = withUser(async (request, user) => {
  const { data, response } = await readBody(request, cartItemSchema);
  return response ?? addToCart(getDb(), user, data.dish_id, data.quantity);
});

/** Sets the exact quantity. Zero removes the dish. */
export const PUT = withUser(async (request, user) => {
  const { data, response } = await readBody(request, cartItemSchema);
  return response ?? setCartQuantity(getDb(), user, data.dish_id, data.quantity);
});
