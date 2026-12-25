"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { readToolCall, textOf, type ToolCall, toolCallsIn } from "@/lib/genie-messages";
import { CartPanel } from "./cart-panel";
import { MicButton } from "./mic-button";
import { OrderTracker } from "./order-tracker";
import { ReadAloud } from "./read-aloud";

const EXAMPLES = ["Something spicy under ₹300 in 30 minutes", "Show me desserts under ₹150", "Dosa for two"];

export function Chat() {
  const [input, setInput] = useState("");
  const { messages, sendMessage, setMessages, status, error, stop } = useChat({
    transport: new DefaultChatTransport({ api: "/api/chat" }),
  });
  const busy = status === "submitted" || status === "streaming";
  // Goes up whenever a tool finishes, which tells the cart panel to reload.
  const toolsDone = messages.flatMap(toolCallsIn).filter((call) => call.done).length;

  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // The braces matter: new browsers return a promise here, and React would call it as a clean-up function.
    end.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  function send(text: string) {
    if (busy || !text.trim()) return;
    sendMessage({ text });
    setInput("");
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    send(input);
  }

  return (
    <div className="grid min-h-0 flex-1 gap-4 md:grid-cols-[1fr_20rem]">
      <section aria-label="Chat" className="flex min-h-0 flex-col">
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1" aria-live="polite">
          {messages.length === 0 && (
            <div>
              <p className="mb-3">Hi, I&apos;m Genie. What would you like to eat?</p>
              <div className="flex flex-wrap gap-2">
                {EXAMPLES.map((example) => (
                  <button
                    key={example}
                    onClick={() => send(example)}
                    className="rounded-full border border-zinc-400 px-3 py-1.5 text-sm"
                  >
                    {example}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((message) => (
            <div key={message.id} className={message.role === "user" ? "flex justify-end" : "space-y-2"}>
              {message.parts.map((part, index) => {
                if (part.type === "text") {
                  return (
                    <p
                      key={index}
                      className={
                        message.role === "user"
                          ? "max-w-[85%] rounded-2xl bg-orange-700 px-4 py-2 whitespace-pre-wrap text-white"
                          : "whitespace-pre-wrap"
                      }
                    >
                      {part.text}
                    </p>
                  );
                }
                const call = readToolCall(part);
                return call && <ToolStep key={call.id} call={call} />;
              })}
              {toolCallsIn(message)
                .filter((call) => call.name === "place_order" && call.data)
                .map((call) => (
                  <OrderTracker key={call.id} orderId={String(call.data!.order_id)} />
                ))}
              {message.role === "assistant" && textOf(message) && !(busy && message === messages.at(-1)) && (
                <ReadAloud text={textOf(message)} />
              )}
            </div>
          ))}
          {status === "submitted" && <p className="text-sm">Genie is thinking…</p>}
          {error && (
            <p role="alert" className="text-sm text-red-700 dark:text-red-400">
              {readError(error)}
            </p>
          )}
          <div ref={end} />
        </div>

        <form onSubmit={submit} className="mt-3 flex flex-wrap gap-2">
          <input
            aria-label="Message Genie"
            value={input}
            maxLength={500}
            onChange={(event) => setInput(event.target.value)}
            placeholder="Ask for food…"
            className="min-w-0 flex-1 rounded-lg border border-zinc-400 bg-transparent px-3 py-2"
          />
          <MicButton onText={setInput} />
          {busy ? (
            <button type="button" onClick={stop} className="rounded-lg border border-zinc-400 px-4 py-2">
              Stop
            </button>
          ) : (
            <button className="rounded-lg bg-orange-700 px-4 py-2 font-medium text-white">Send</button>
          )}
        </form>
        {messages.length > 0 && !busy && (
          <button onClick={() => setMessages([])} className="mt-2 self-start text-sm underline">
            New chat
          </button>
        )}
      </section>
      <CartPanel reloadKey={toolsDone} />
    </div>
  );
}

/** One line per tool call. Opening it shows exactly what was sent and what came back. */
function ToolStep({ call }: { call: ToolCall }) {
  const state = !call.done ? "running…" : call.error ? "refused" : "done";
  return (
    <details className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm dark:border-zinc-700">
      <summary className="cursor-pointer">
        <code>{call.name}</code> <span>· {state}</span>
        {call.error && <span className="block text-red-700 dark:text-red-400">{call.error}</span>}
      </summary>
      <pre className="mt-2 max-h-60 overflow-auto text-xs">
        {JSON.stringify({ input: call.input, output: call.data ?? call.error }, null, 2)}
      </pre>
    </details>
  );
}

function readError(error: Error) {
  try {
    return JSON.parse(error.message).error as string;
  } catch {
    return error.message;
  }
}
