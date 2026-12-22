import { describe, expect, it } from "vite-plus/test";

import { boardCloseSteps } from "./boardClose";

describe("boardCloseSteps", () => {
  it.each([
    ["opened from a page of the app", { index: 3, depth: undefined }, 1],
    ["after two pages of its own", { index: 5, depth: 2 }, 3],
    ["opened from a link", { index: 0, depth: undefined }, null],
    ["opened from a link, then a page of its own", { index: 1, depth: 1 }, null],
  ])("%s", (_, at, steps) => {
    expect(boardCloseSteps(at)).toBe(steps);
  });
});
