import { describe, expect, it } from "vite-plus/test";

import { windowBadge } from "./windowBadge.ts";

describe("C11.7", () => {
  // witness: apps/desktop/src/windowBadge.ts | if (window === front()) write(count); → write(count);
  it("DB-FRONT: The last front window owns the Dock count until another takes focus or it closes", () => {
    let count = 0;
    const badge = windowBadge<number>((value) => {
      count = value;
    });
    badge.open(1);
    badge.focus(1);
    badge.report(1, 3);
    badge.open(2);
    badge.report(2, 10);
    expect(count).toBe(3);
    badge.focus(2);
    expect(count).toBe(10);
    badge.report(1, 1);
    expect(count).toBe(10);
    badge.close(2);
    expect(count).toBe(1);
    badge.close(1);
    expect(count).toBe(0);
  });
});
