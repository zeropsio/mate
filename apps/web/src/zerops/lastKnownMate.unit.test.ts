import type { ZeropsAgentActivity } from "@t3tools/client-runtime/data";
import { describe, expect, it } from "vite-plus/test";

import { lastKnownMateWords } from "./lastKnownMate.logic";

const START = "2026-12-20T10:00:00.000Z";
const LOST = "2026-12-20T10:20:00.000Z";

const words = (kind: "working" | "done", at: string, awaySince?: string) =>
  lastKnownMateWords(
    { task: "the page", lastKnown: { kind, at } } as unknown as ZeropsAgentActivity,
    "Ana",
    awaySince,
  );

describe("a Mate last known", () => {
  // witness: apps/web/src/zerops/lastKnownMate.logic.ts | UNDER_WAY.has(held.kind) && → UNDER_WAY.has("") &&
  it("CDS-LASTSEEN: Work a Mate was on when it was stopped is dated by when it was last seen, not by the work's start; breaks: one page says the start and another the stop.", () => {
    expect(words("working", START, LOST)).toBe(words("working", LOST));
    expect(words("done", START, LOST)).toBe(words("done", START));
  });
});
