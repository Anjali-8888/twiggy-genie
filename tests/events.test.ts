import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { GET as events } from "@/app/api/orders/[id]/events/route";
import { orders } from "@/db/schema";
import { seed } from "@/db/seed";
import { issueToken } from "@/server/auth";
import { addToCart } from "@/server/cart";
import { placeOrder, previewOrder } from "@/server/orders";
import { createTestDb, createTestUser } from "./helpers";

let ctx: Awaited<ReturnType<typeof createTestDb>>;
vi.mock("@/db", () => ({ getDb: () => ctx.db }));
beforeAll(async () => {
  ctx = await createTestDb();
  await seed(ctx.db);
});
afterAll(() => ctx.close());

async function listen(userId: string, orderId: string) {
  const session = await issueToken(ctx.db, userId, "session", 60);
  const request = new NextRequest("http://localhost/", { headers: { cookie: `session=${session}` } });
  return events(request, { params: Promise.resolve({ id: orderId }) });
}

it("sends each new status, and only to the owner", async () => {
  const user = await createTestUser(ctx.db);
  await addToCart(ctx.db, user, "D0001");
  const { confirmation_id } = await previewOrder(ctx.db, user);
  const order = await placeOrder(ctx.db, user, confirmation_id, true);

  const reader = (await listen(user.id, order.order_id)).body!.getReader();
  const next = async () => new TextDecoder().decode((await reader.read()).value);
  expect(await next()).toBe('data: {"status":"PLACED"}\n\n');

  // Pretend the order was placed 100 seconds ago.
  await ctx.db.update(orders).set({ placedAt: new Date(Date.now() - 100_000) }).where(eq(orders.id, order.order_id));
  expect(await next()).toBe('data: {"status":"PREPARING"}\n\n');
  await reader.cancel();

  const stranger = await createTestUser(ctx.db);
  expect((await listen(stranger.id, order.order_id)).status).toBe(404);
});
