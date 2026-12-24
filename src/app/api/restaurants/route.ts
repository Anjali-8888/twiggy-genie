import { z } from "zod";
import { getDb } from "@/db";
import { searchSchema } from "@/lib/validation";
import { searchRestaurants } from "@/server/catalogue";
import { errorResponse, withUser } from "@/server/http";

export const GET = withUser(async (request, user) => {
  // An empty value, like "?max_price=", means the filter is not used.
  const params = Object.fromEntries([...request.nextUrl.searchParams].filter(([, value]) => value !== ""));
  const filters = searchSchema.safeParse(params);
  if (!filters.success) {
    return errorResponse(400, "Please check the filters.", z.flattenError(filters.error).fieldErrors);
  }
  return searchRestaurants(getDb(), user, filters.data);
});
