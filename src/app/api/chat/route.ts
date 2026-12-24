import { createUIMessageStreamResponse, safeValidateUIMessages, toUIMessageStream } from "ai";
import { getDb } from "@/db";
import { textOf } from "@/lib/genie-messages";
import { runGenie } from "@/server/genie";
import { errorResponse, withUser } from "@/server/http";

export const maxDuration = 60;

const MAX_MESSAGES = 40;
const MAX_TEXT = 500;

export const POST = withUser(async (request, user) => {
  const body = await request.json().catch(() => null);
  const checked = await safeValidateUIMessages({ messages: body?.messages });
  const newest = checked.success ? checked.data.at(-1) : undefined;
  if (!checked.success || newest?.role !== "user" || !textOf(newest).trim()) {
    return errorResponse(400, "Please send a message.");
  }
  if (textOf(newest).length > MAX_TEXT) return errorResponse(400, `Use at most ${MAX_TEXT} characters.`);
  if (checked.data.length > MAX_MESSAGES) return errorResponse(400, "This chat is too long. Please start a new one.");

  const result = await runGenie({ db: getDb(), user, messages: checked.data, abortSignal: request.signal });
  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      sendReasoning: false,
      onError: (error) => {
        console.error(error);
        return "Genie is busy right now. Please try again in a minute.";
      },
    }),
  });
});
