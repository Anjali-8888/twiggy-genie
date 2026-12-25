import { getDb } from "@/db";
import { withUser } from "@/server/http";
import { trackOrder } from "@/server/orders";

export const maxDuration = 60;

const CHECK_EVERY_MS = 2000;
// We stop before Vercel's 60 second limit. The browser then connects again by itself.
const STOP_AFTER_MS = 50_000;

/** Keeps the connection open and sends a message each time the order's status changes. */
export const GET = withUser(async (request, user, { params }: RouteContext<"/api/orders/[id]/events">) => {
  const { id } = await params;
  await trackOrder(getDb(), user, id); // gives a 404 if this is not the user's order

  const stopAt = Date.now() + STOP_AFTER_MS;
  const encoder = new TextEncoder();
  let lastStatus = "";

  const stream = new ReadableStream({
    async pull(controller) {
      while (Date.now() < stopAt && !request.signal.aborted) {
        const { status } = await trackOrder(getDb(), user, id);
        if (status !== lastStatus) {
          lastStatus = status;
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ status })}\n\n`));
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, CHECK_EVERY_MS));
      }
      controller.close();
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" },
  });
});