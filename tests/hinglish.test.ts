import { expect, it } from "vitest";
import intents from "../data/intents.json";
import { isHinglish, languageNote } from "@/lib/hinglish";

it.each(["mujhe kuch spicy khana hai", "isko do kar do", "Haan lekin ek hi", "Ha order kar do.", "मुझे डोसा चाहिए"])(
  "sees Hindi in: %s",
  (text) => expect(isHinglish(text)).toBe(true),
);

it("adds nothing for English messages, including every sample request", () => {
  const english = [...intents.map((intent) => intent.text), "yes", "ok do it", "you pick the best one for me", "what is the main dish?"];
  for (const text of english) expect(languageNote(text)).toBe("");
});
