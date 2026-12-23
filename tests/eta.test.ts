import { expect, it } from "vitest";
import { etaMinutes } from "@/server/eta";

const home = { lat: 12.9, lng: 77.5 };
const tenKmAway = { lat: 12.9899, lng: 77.5 };

it("is only prep time when the restaurant is next door", () => {
  expect(etaMinutes(10, home, home)).toBe(10);
});

it("adds travel time", () => {
  expect(etaMinutes(10, tenKmAway, home)).toBe(34);
});
