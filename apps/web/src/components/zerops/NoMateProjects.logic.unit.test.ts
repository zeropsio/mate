import { expect, it } from "vite-plus/test";
import type { CodeStanding } from "@t3tools/client-runtime/zerops";
import { noMateLine, noMateProjects } from "./NoMateProjects.logic.ts";

const standings: Readonly<Record<string, CodeStanding>> = {
  code: { kind: "kept", holds: "code" },
  setup: { kind: "kept", holds: "setup" },
  asked: { kind: "asked" },
  unread: { kind: "unread" },
  used: { kind: "in-use", mate: true, leaving: false },
  going: { kind: "deleting", placed: false, phase: "going" },
  failed: { kind: "deleting", placed: false, phase: "failed" },
};
const standingOf = (appId: string): CodeStanding => standings[appId] ?? { kind: "unread" };

// witness: apps/web/src/components/zerops/NoMateProjects.logic.ts | standingOf(appId).kind === "kept" → standingOf(appId).kind !== "in-use"
it("MN255: The Overview and the first run say in one line how many projects HQ holds with no Mate, and say nothing of one that is unread, asked about, in use or being deleted; breaks: a person never learns a project they started still exists, or the same project is counted beside its kept-code question", () => {
  expect(noMateProjects(Object.keys(standings), standingOf)).toBe(2);
  expect(noMateProjects([], standingOf)).toBe(0);
  expect(noMateProjects(["unread"], standingOf)).toBe(0);
  expect(noMateLine(0)).toBeUndefined();
  expect(noMateLine(1)).toBe("1 project has no Mate");
  expect(noMateLine(3)).toBe("3 projects have no Mate");
});
