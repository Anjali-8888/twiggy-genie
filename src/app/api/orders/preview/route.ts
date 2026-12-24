import { getDb } from "@/db";
import { withUser } from "@/server/http";
import { previewOrder } from "@/server/orders";

export const POST = withUser((_request, user) => previewOrder(getDb(), user));
