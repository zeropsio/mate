import { expect, it } from "vite-plus/test";
import { checkOffScaleBudget } from "./check-css-tokens.ts";

// witness: scripts/check-css-tokens.ts |     .filter((property) => counts[property] > budget[property]) →     .filter((property) => counts[property] > budget[property] + 1)
it("GA-OFF-SCALE-GROWTH: Web stylesheets with more declarations between the scale's steps than their merge base are refused by property, while an equal or lower count passes; breaks: a change adds a size between the steps and the gate stays green", () => {
  const base = { "font-size": 0, "border-radius": 1, duration: 0 };
  const sheet = (source: string) => [{ path: "apps/web/src/index.css", source }];
  const grown = checkOffScaleBudget(sheet(".a{border-radius:7px} .b{border-radius:5px}"), base);
  expect(grown.messages.length).toBe(1);
  expect(grown.messages[0]?.startsWith("2 border-radius")).toBe(true);
  expect(checkOffScaleBudget(sheet(".a{border-radius:7px}"), base).messages).toEqual([]);
});
