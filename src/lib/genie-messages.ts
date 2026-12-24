import { getToolName, isToolUIPart, type UIMessage } from "ai";

export type ToolCall = {
  id: string;
  name: string;
  input: unknown;
  done: boolean;
  data: Record<string, unknown> | null;
  error: string | null;
};

type McpResult = {
  isError?: boolean;
  structuredContent?: Record<string, unknown>;
  content?: { type: string; text?: string }[];
};

/** Reads one part of a chat message as a tool call, or returns null if it is something else. */
export function readToolCall(part: UIMessage["parts"][number]): ToolCall | null {
  if (!isToolUIPart(part)) return null;
  const call = { id: part.toolCallId, name: getToolName(part), input: part.input, data: null, error: null };
  if (part.state === "output-error") return { ...call, done: true, error: part.errorText };
  if (part.state !== "output-available") return { ...call, done: false };

  const result = part.output as McpResult;
  if (result.isError) return { ...call, done: true, error: result.content?.[0]?.text ?? "The tool failed." };
  return { ...call, done: true, data: result.structuredContent ?? null };
}

export const toolCallsIn = (message: UIMessage) => message.parts.flatMap((part) => readToolCall(part) ?? []);

export const textOf = (message: UIMessage) =>
  message.parts.map((part) => (part.type === "text" ? part.text : "")).join("");
