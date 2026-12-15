import * as Option from "effect/Option";
import { expect, it } from "vite-plus/test";
import { conversationsListed } from "./mateConversation.ts";

// witness: packages/client-runtime/src/data/adapters/mateConversation.ts | rows.phase === "live" || rows.lostAt !== undefined → rows.phase === "live" || rows.phase === "baselining"
it("AD25: A conversation's absence is read off its Mate's conversation list only once the list answered whole", () => {
  const engine = { kind: "engine", protocol: 1 } as const;
  const shell = { status: "live", snapshot: Option.some({}) } as never;
  expect(conversationsListed({ kind: "unknown" }, null, shell)).toBe(false);
  expect(conversationsListed(engine, null, shell)).toBe(false);
  expect(conversationsListed(engine, { phase: "baselining" }, shell)).toBe(false);
  expect(conversationsListed(engine, { phase: "live" }, shell)).toBe(true);
  expect(conversationsListed(engine, { phase: "recovering", lostAt: 5 }, shell)).toBe(true);
});

// witness: packages/client-runtime/src/data/adapters/mateConversation.ts | if (route.kind !== "engine") return shell.status === "live"; → return shell.status === "live";
it("AD-CACHEDLIST: An engine Mate's conversations are listed by its answered rows over an arrived shell, live or cached; a Mate this build cannot talk to, by its live shell; breaks: a Mate with no conversation yet, opened again in the same tab, stays on its opening stage", () => {
  const engine = { kind: "engine", protocol: 1 } as const;
  const older = { kind: "update" } as const;
  const rows = { phase: "live" } as const;
  const cached = { status: "cached", snapshot: Option.some({}) } as never;
  const empty = { status: "empty", snapshot: Option.none() } as never;
  const live = { status: "live", snapshot: Option.some({}) } as never;
  expect({
    engineCached: conversationsListed(engine, rows, cached),
    engineNoShell: conversationsListed(engine, rows, empty),
    engineUnread: conversationsListed(engine, rows, null),
    olderCached: conversationsListed(older, null, cached),
    olderLive: conversationsListed(older, null, live),
  }).toEqual({
    engineCached: true,
    engineNoShell: false,
    engineUnread: false,
    olderCached: false,
    olderLive: true,
  });
});
