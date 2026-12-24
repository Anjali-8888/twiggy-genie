"use client";

import { useState } from "react";

export function McpToken() {
  const [token, setToken] = useState("");
  const [message, setMessage] = useState("");

  async function create() {
    setToken("");
    setMessage("");
    try {
      const response = await fetch("/api/mcp-token", { method: "POST" });
      const result = await response.json();
      if (response.ok) setToken(result.token);
      else setMessage(result.error);
    } catch {
      setMessage("Something went wrong. Please try again.");
    }
  }

  return (
    <section className="mt-6 border-t border-zinc-300 pt-6 dark:border-zinc-700">
      <h2 className="mb-1 text-lg font-semibold">Order from another AI app</h2>
      <p className="mb-3 text-sm">
        Create a token and use it with this site&apos;s <code>/mcp</code> address. Keep it private. A new token replaces
        the old one.
      </p>
      <button onClick={create} className="rounded-lg border border-zinc-400 px-4 py-2 text-sm font-medium">
        Create MCP token
      </button>
      <p role="status" className="mt-3 text-sm break-all">
        {token ? <>Copy it now, it is shown only once: <code>{token}</code></> : message}
      </p>
    </section>
  );
}
