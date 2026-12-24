import { getDb } from "@/db";
import { placeOrderSchema } from "@/lib/validation";
import { readBody, withUser } from "@/server/http";
import { placeOrder } from "@/server/orders";

export const POST = withUser(async (request, user) => {
  const { data, response } = await readBody(request, placeOrderSchema);
  return response ?? placeOrder(getDb(), user, data.confirmation_id, data.confirm_over_limit);
});
