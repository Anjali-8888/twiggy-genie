import type { UIMessage } from "ai";
import { textOf, toolCallsIn } from "./genie-messages";

// People spell "haan" in many ways: ha, haa, han, haan, haanji. "ha+n*" covers them.
const YES =
  /^(yes|yeah|yep|yup|ok|okay|sure|confirm|confirmed|go ahead|place it|place the order|order it|do it|ha+n*(ji)?|ji|bilkul|the+k hai|thi+k hai|ka?r ?do+)\b/;
// "Yes, but make it two" asks for a change, so it is not a yes to this preview.
const NOT_JUST_YES =
  /\?|\b(no|not|don't|dont|but|instead|wait|change|add|remove|swap|without|make|cancel|nahi|nahin|mat|lekin|magar|par|ruko|aur|sirf|hatao|badlo|do kar|ek hi)\b/;

export function saysYes(text: string) {
  const clean = text.trim().toLowerCase().replaceAll("’", "'");
  return YES.test(clean) && !NOT_JUST_YES.test(clean);
}

export type Approval = { confirmationId: string; overLimitConfirmed: boolean };

/**
 * Decides, without asking the AI, whether the user has approved an order.
 * Their newest message must be a plain yes, and Genie's reply just before it must
 * have shown a preview, or asked again about the amount.
 */
export function findApproval(messages: UIMessage[]): Approval | null {
  const newest = messages.at(-1);
  const previous = messages.at(-2);
  if (newest?.role !== "user" || previous?.role !== "assistant" || !saysYes(textOf(newest))) return null;

  const turn = toolCallsIn(previous);
  const askedAgain = turn.some(isOverLimit);
  if (!askedAgain && !turn.some(isPreview)) return null;

  const calls = messages.flatMap(toolCallsIn);
  const preview = calls.findLast(isPreview);
  if (!preview) return null;

  // The second yes counts only for the amount that was refused, not for a new total.
  const refused = calls.slice(0, calls.findLastIndex(isOverLimit)).findLast(isPreview);
  return {
    confirmationId: String(preview.data!.confirmation_id),
    overLimitConfirmed: askedAgain && refused?.data!.total === preview.data!.total,
  };
}

type Call = ReturnType<typeof toolCallsIn>[number];
const isPreview = (call: Call) => call.name === "preview_order" && typeof call.data?.confirmation_id === "string";
const isOverLimit = (call: Call) => call.name === "place_order" && !!call.error?.startsWith("OVER_LIMIT");
