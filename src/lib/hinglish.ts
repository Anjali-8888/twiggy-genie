// Only words that are not also English words, so "do", "to", "me" and "main" are left out.
const HINDI_WORDS =
  /\b(kuch|kuchh|mujhe|mujhko|hume|humko|hai|hain|chahiye|chahie|khana|khane|haan|nahi|nahin|lekin|isko|usko|iska|uska|aur|kya|kaise|kitna|kitne|kar|karo|kardo|karna|ke|ki|ka|mein|andar|wala|wali|acha|accha|theek|thik|teekha|tikha|sasta|dikhao|batao|bhejo|mangwa|mangwao|bhai|yaar|sirf|jaldi|teen|sau)\b/i;
const HINDI_SCRIPT = /[\u0900-\u097F]/;

export const isHinglish = (text: string) => HINDI_WORDS.test(text) || HINDI_SCRIPT.test(text);

/** The part of Genie's instructions about language. An English message gets nothing extra. */
export function languageNote(text: string) {
  if (!isHinglish(text)) return "";
  return `

The user's newest message is in Hinglish. Write your whole reply in Hinglish with English letters, like "Royal Co 19 se 1 Fried Rice, total ₹228, 49 minutes mein aa jayega. Order kar doon?". Keep dish names, prices and order ids as they are.`;
}
