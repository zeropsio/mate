import { expect, it } from "vite-plus/test";
import { mayFold } from "./inFront";

const panel = (holds: string | null) => ({
  querySelector: (asked: string) => (asked === holds ? {} : null),
});

// witness: apps/web/src/zerops/inFront.ts | panel?.querySelector("iframe") == null → true
it("CDS-FRAMEDWORDS: What stands open folds for a shared photo or a pressed notification unless it was written in or frames a page, whose typed words cannot be seen; breaks: sharing a photo to the open Mate loses the text typed in its Browser", () => {
  expect(mayFold(false, null)).toBe(true);
  expect(mayFold(false, panel(null))).toBe(true);
  expect(mayFold(true, panel(null))).toBe(false);
  expect(mayFold(false, panel("iframe"))).toBe(false);
});
