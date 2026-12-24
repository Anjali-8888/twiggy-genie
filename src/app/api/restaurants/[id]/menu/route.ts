import { getDb } from "@/db";
import { getMenu } from "@/server/catalogue";
import { errorResponse, withUser } from "@/server/http";

export const GET = withUser(async (_request, user, { params }: RouteContext<"/api/restaurants/[id]/menu">) => {
  const menu = await getMenu(getDb(), user, (await params).id);
  return menu ?? errorResponse(404, "There is no restaurant with this id.");
});
