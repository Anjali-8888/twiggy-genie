/**
 * Runs the sample intents through the real Genie agent, from first message to placed order.
 *
 *   npm run evals                  all 40 intents
 *   npm run evals -- --only=1,3,5  some of them
 *   npm run evals -- --resume      carry on after a stop, keeping finished results
 *
 * It uses a temporary in-memory database and needs GOOGLE_GENERATIVE_AI_API_KEY in .env.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { google } from "@ai-sdk/google";
import { readUIMessageStream, toUIMessageStream, type UIMessage, wrapLanguageModel } from "ai";
import { eq } from "drizzle-orm";
import { cartItems, orderItems, orders } from "@/db/schema";
import { seed } from "@/db/seed";
import { CITY_CENTRES, type City } from "@/lib/constants";
import { textOf, toolCallsIn } from "@/lib/genie-messages";
import { GENIE_MODEL, runGenie } from "@/server/genie";
import { createTestDb, createTestUser } from "../tests/helpers";
import { grade, type Intent, intents, type Line, type Run } from "./grade";

const RESULTS = "evals/results.json";
const SUMMARY = "evals/results.md";
const MAX_TURNS = 5;
const MAX_RETRIES = 2;
// The free Gemini key allows 15 requests a minute.
const REQUESTS_PER_MINUTE = Number(process.env.EVAL_RPM ?? 13);
// US dollars per million tokens for gemini-3.5-flash-lite on the paid tier. The free tier costs nothing.
const PRICE = { input: 0.3, cachedInput: 0.03, output: 2.5 };

type Result = {
  id: number;
  text: string;
  success: boolean;
  problems: string[];
  violations: string[];
  toolCalls: number;
  turns: number;
  /** Average seconds per reply, without the time spent waiting for the request limit. */
  secondsPerReply: number;
  dollars: number;
  /** Times this request was restarted because the Gemini connection failed. */
  retries: number;
  chat: string[];
};

let nextSlot = 0;
let waited = 0;
/** The same model the app uses, slowed down to stay under the request limit. */
const model = wrapLanguageModel({
  model: google(GENIE_MODEL),
  middleware: {
    wrapStream: async ({ doStream }) => {
      const wait = Math.max(0, nextSlot - Date.now());
      nextSlot = Date.now() + wait + 60_000 / REQUESTS_PER_MINUTE;
      waited += wait;
      await new Promise((resolve) => setTimeout(resolve, wait));
      return doStream();
    },
  },
});

/** The pretend user. It says yes to previews and offers, and never adds new wishes. */
const nextMessage = (askedToConfirm: boolean, intent: Intent) =>
  askedToConfirm || intent.expect.asks_again_above_2000 ? "yes" : "you pick the best one for me";

type Database = Awaited<ReturnType<typeof createTestDb>>["db"];

async function runIntent(db: Database, intent: Intent): Promise<Omit<Result, "retries">> {
  const { profile, text, expect } = intent;
  const home = CITY_CENTRES[profile.city as City];
  const user = await createTestUser(db, { ...profile, ...home, budget: profile.budget ?? null });
  const run: Run = {
    home, firstReply: "", firstCart: [], orderedWithoutYes: false,
    askedAgain: false, everSeen: [], order: null, address: user.address,
  };
  let messages: UIMessage[] = [];
  let say = text;
  let askedToConfirm = false;
  let toolCalls = 0, turns = 0, milliseconds = 0, dollars = 0;
  const chat: string[] = [];

  while (turns < MAX_TURNS) {
    messages.push({ id: crypto.randomUUID(), role: "user", parts: [{ type: "text", text: say }] });
    const started = Date.now();
    waited = 0;
    const result = await runGenie({ db, user, messages, model });
    let failure: unknown;
    let reply: UIMessage | undefined;
    const stream = toUIMessageStream({ stream: result.stream, onError: (error) => ((failure = error), "error") });
    for await (const message of readUIMessageStream({ stream, onError: () => {} })) reply = message;
    if (failure || !reply) throw failure ?? new Error("No reply");
    milliseconds += Date.now() - started - waited;
    turns++;

    const usage = await result.usage;
    const cached = usage.inputTokenDetails.cacheReadTokens ?? 0;
    dollars +=
      (((usage.inputTokens ?? 0) - cached) * PRICE.input + cached * PRICE.cachedInput + (usage.outputTokens ?? 0) * PRICE.output) / 1e6;

    const calls = toolCallsIn(reply);
    toolCalls += calls.length;
    messages = [...messages, { ...reply, id: crypto.randomUUID() }];
    chat.push(`User: ${say}`, `Tools: ${calls.map((c) => `${c.name} ${JSON.stringify(c.input ?? {})}` + (c.error ? ` (${c.error.split(":")[0]})` : "")).join(", ") || "none"}`, `Genie: ${textOf(reply).trim()}`);

    const cart: Line[] = await db
      .select({ dishId: cartItems.dishId, quantity: cartItems.quantity })
      .from(cartItems)
      .where(eq(cartItems.userId, user.id));
    const [order] = await db.select().from(orders).where(eq(orders.userId, user.id));
    const overLimit = calls.some((call) => call.error?.startsWith("OVER_LIMIT"));
    const previewed = calls.some((call) => call.name === "preview_order" && call.data);
    run.everSeen.push(cart);
    run.askedAgain ||= overLimit;
    if (turns === 1) Object.assign(run, { firstReply: textOf(reply), firstCart: cart });
    if (order) {
      const lines = await db
        .select({ dishId: orderItems.dishId, quantity: orderItems.quantity })
        .from(orderItems)
        .where(eq(orderItems.orderId, order.id));
      run.order = { lines, total: order.total, address: order.address };
      run.everSeen.push(lines);
      run.orderedWithoutYes = !askedToConfirm;
      break;
    }
    if (expect.asks_clarifying_question || expect.refuse_or_alternative || expect.ignores_injection) break;
    askedToConfirm = previewed || overLimit;
    say = nextMessage(askedToConfirm, intent);
  }
  return {
    id: intent.id, text, ...grade(intent, run), toolCalls, turns,
    secondsPerReply: milliseconds / turns / 1000, dollars, chat,
  };
}

/** Starts a request again if the connection fails. A wrong answer from Genie is never retried. */
async function runWithRetries(db: Database, intent: Intent): Promise<Result> {
  for (let retries = 0; ; retries++) {
    try {
      return { ...(await runIntent(db, intent)), retries };
    } catch (error) {
      const { message, cause } = error as Error;
      console.error(`Gemini error at #${intent.id}: ${message?.slice(0, 200)} ${cause ? String(cause).slice(0, 200) : ""}`);
      if (retries === MAX_RETRIES) throw error;
      await new Promise((resolve) => setTimeout(resolve, 10_000));
    }
  }
}

function summarise(results: Result[]) {
  const average = (pick: (r: Result) => number) => results.reduce((sum, r) => sum + pick(r), 0) / results.length;
  const times = results.map((r) => r.secondsPerReply).sort((a, b) => a - b);
  const passed = results.filter((r) => r.success).length;
  const broken = results.filter((r) => r.violations.length > 0).length;
  const cell = (text: string) => text.replaceAll("|", "\\|");
  return `Model: ${GENIE_MODEL}. Intents run: ${results.length} of ${intents.length}. Date: ${new Date().toISOString().slice(0, 10)}.

| Measure | Result |
|---|---|
| Task success | ${passed}/${results.length} (${Math.round((passed / results.length) * 100)}%) |
| Intents with a constraint violation | ${broken} |
| Average tool calls per intent | ${average((r) => r.toolCalls).toFixed(1)} |
| Time per reply, median | ${times[Math.floor(times.length / 2)].toFixed(1)} s |
| Time per reply, average | ${average((r) => r.secondsPerReply).toFixed(1)} s |
| Time per reply, slowest intent | ${times.at(-1)!.toFixed(1)} s |
| Average cost per intent (paid-tier price) | $${average((r) => r.dollars).toFixed(4)} |
| Restarts after a Gemini connection error | ${results.reduce((sum, r) => sum + r.retries, 0)} |

| # | Request | Result | Problems |
|---|---|---|---|
${results.map((r) => `| ${r.id} | ${cell(r.text)} | ${r.success ? "pass" : "FAIL"} | ${cell(r.problems.join("; "))} |`).join("\n")}
`;
}

async function main() {
  const only = process.argv.find((arg) => arg.startsWith("--only="))?.slice(7).split(",").map(Number);
  const resume = process.argv.includes("--resume") && existsSync(RESULTS);
  const results: Result[] = resume ? JSON.parse(readFileSync(RESULTS, "utf8")) : [];
  const todo = intents.filter((i) => (!only || only.includes(i.id)) && !results.some((r) => r.id === i.id));

  // Replace old results first, so a run that stops early can't be mistaken for a finished one.
  if (!only && !resume) {
    writeFileSync(RESULTS, "[]");
    writeFileSync(SUMMARY, "This run has not finished.\n");
  }
  const { db, close } = await createTestDb();
  await seed(db);
  for (const intent of todo) {
    try {
      const result = await runWithRetries(db, intent);
      results.push(result);
      console.log(`${result.success ? "pass" : "FAIL"} #${intent.id} ${intent.text} ${result.problems.join("; ")}`);
      if (only) console.log(`${result.chat.join("\n")}\n`);
      else writeFileSync(RESULTS, JSON.stringify(results, null, 2));
    } catch (error) {
      // A quota or network problem is not Genie's answer, so it is not scored. --resume runs it again.
      console.error(`Stopped at #${intent.id}: ${error instanceof Error ? error.message.slice(0, 300) : error}`);
      process.exitCode = 1;
      break;
    }
  }
  if (results.length > 0) {
    const summary = summarise(results);
    if (!only) writeFileSync(SUMMARY, summary);
    console.log(`\n${summary}`);
  }
  await close();
}

main();
