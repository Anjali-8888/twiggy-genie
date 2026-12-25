"use client";

import { useEffect, useState } from "react";

const STEPS = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
const LABELS: Record<string, string> = {
  PLACED: "Placed",
  ACCEPTED: "Accepted",
  PREPARING: "Preparing",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

/** Shows an order's status. The server sends each change, so the page never has to ask. */
export function OrderTracker({ orderId }: { orderId: string }) {
  const [status, setStatus] = useState("PLACED");

  useEffect(() => {
    const events = new EventSource(`/api/orders/${orderId}/events`);
    events.onmessage = (event) => {
      const next = JSON.parse(event.data).status as string;
      setStatus(next);
      if (next === "DELIVERED" || next === "CANCELLED") events.close();
    };
    return () => events.close();
  }, [orderId]);

  return (
    <div className="rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700">
      <p className="font-medium">Your order: {LABELS[status]}</p>
      {status !== "CANCELLED" && (
        <ol className="mt-1 flex flex-wrap gap-x-3">
          {STEPS.map((step, index) => (
            <li key={step}>
              {index <= STEPS.indexOf(status) ? "✅" : "⬜"} {LABELS[step]}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}