import { getDb } from "@/db";
import { withUser } from "@/server/http";
import { trackOrder } from "@/server/orders";

export const GET = withUser(async (_request, user, { params }: RouteContext<"/api/orders/[id]">) =>
  trackOrder(getDb(), user, (await params).id),
);
