"use client";

import { useEffect, useState } from "react";

type Cart = {
  restaurant: { name: string } | null;
  items: { dish_id: string; name: string; quantity: number; line_total: number }[];
  total: number;
  eta_minutes: number | null;
};

export function CartPanel({ reloadKey }: { reloadKey: number }) {
  const [cart, setCart] = useState<Cart | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const request = new AbortController();
    fetch("/api/cart", { signal: request.signal })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("Cart failed to load"))))
      .then((data: Cart) => {
        setCart(data);
        setFailed(false);
      })
      .catch(() => {
        if (!request.signal.aborted) setFailed(true);
      });
    return () => request.abort();
  }, [reloadKey]);

  return (
    <aside className="self-start rounded-xl border border-zinc-300 p-4 dark:border-zinc-700">
      <h2 className="font-semibold">Your cart</h2>
      {failed && <p className="mt-2 text-sm">The cart could not be loaded.</p>}
      {!failed && !cart && <p className="mt-2 text-sm">Loading…</p>}
      {!failed && cart?.items.length === 0 && <p className="mt-2 text-sm">Nothing here yet.</p>}
      {!failed && cart && cart.items.length > 0 && (
        <>
          <p className="text-sm">{cart.restaurant?.name}</p>
          <ul className="mt-3 space-y-2 text-sm">
            {cart.items.map((item) => (
              <li key={item.dish_id} className="flex justify-between gap-3">
                <span>{item.quantity} × {item.name}</span>
                <span>₹{item.line_total}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 flex justify-between border-t border-zinc-300 pt-3 font-semibold dark:border-zinc-700">
            <span>Total</span>
            <span>₹{cart.total}</span>
          </p>
          <p className="mt-1 text-sm">Arrives in about {cart.eta_minutes} minutes</p>
        </>
      )}
    </aside>
  );
}
