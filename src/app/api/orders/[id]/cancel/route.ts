import { getDb } from "@/db";
import { withUser } from "@/server/http";
import { cancelOrder } from "@/server/orders";

export const POST = withUser(async (_request, user, { params }: RouteContext<"/api/orders/[id]/cancel">) =>
  cancelOrder(getDb(), user, (await params).id),
);
