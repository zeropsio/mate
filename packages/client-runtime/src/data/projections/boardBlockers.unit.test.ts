import { expect, it } from "vite-plus/test";

import { boardBlockersOf, boardBlockerView, type BlockerFacts } from "./work/boardBlockers.ts";

const RECONNECT = { who: "structure-writers", move: "reconnect" } as const;
const facts = (fields: Partial<BlockerFacts>): BlockerFacts => ({
  creditOut: false,
  discord: null,
  changes: [],
  mates: [],
  ...fields,
});
const ALL = { billing: true, sources: true };
const NONE = { billing: false, sources: false };

// witness: packages/client-runtime/src/data/projections/work/boardBlockers.ts |       repos.get(change.repository) === true || reconnect === "reconnect", →       reconnect === "reconnect",
it("PJ349: The Board's blockers stand worst first, out of credit before GitHub before a signed-out Mate; GitHub once per repository, the reader's to press where HQ asks them on any of its changes; only the reader's Mate that holds work; breaks: the band offers Reconnect GitHub to no one while HQ asks the reader, or names a Mate that blocks nothing", () => {
  const blockers = boardBlockersOf(
    facts({
      creditOut: true,
      changes: [
        { repository: "app", next: RECONNECT, asks: true },
        { repository: "app", next: RECONNECT, asks: false },
        { repository: "docs", next: RECONNECT, asks: false },
        { repository: "app", next: { who: "mergers", move: "merge" }, asks: true },
      ],
      mates: [
        { projectId: "p-kai", name: "Kai", holdsWork: true, signedOut: true },
        { projectId: "p-lark", name: "Lark", holdsWork: false, signedOut: true },
        { projectId: "p-pim", name: "Pim", holdsWork: true, signedOut: false },
      ],
    }),
  );
  expect(blockers).toEqual([
    { s: "credit" },
    { s: "github", repo: "app", asks: true },
    { s: "github", repo: "docs", asks: false },
    { s: "mateSignin", projectId: "p-kai", mate: "Kai" },
  ]);
  expect(blockers.map((blocker) => boardBlockerView(blocker, NONE).press?.label ?? null)).toEqual([
    null,
    "Reconnect GitHub…",
    null,
    "Sign Kai in",
  ]);
  expect(boardBlockerView({ s: "credit" }, ALL).press).toEqual({
    act: "billing",
    label: "Add credit",
  });
  expect(boardBlockerView({ s: "github", repo: "docs", asks: false }, ALL).detail).toBe(
    "Changes in docs cannot merge · Ask an Owner or Admin to reconnect it",
  );
});

// witness: packages/client-runtime/src/data/projections/work/boardBlockers.ts |   if (facts.discord !== null && health?.state === "down") →   if (facts.discord !== null && health != null)
it("PJ350: A Discord source HQ says is down stands on the Board as down since its day with the cause Discord gave, its repair offered to who may set task sources, and none while HQ says it is ok or has not tried it; breaks: the Board says a source is down after HQ delivered to it again", () => {
  const down = boardBlockersOf(
    facts({
      discord: {
        channel: "tasks",
        health: { state: "down", since: "2026-12-08T12:00:00.000Z", cause: "bot-removed" },
      },
    }),
  );
  expect(down).toEqual([
    { s: "sourceDown", channel: "tasks", cause: "bot-removed", since: "2026-12-08T12:00:00.000Z" },
  ]);
  const [blocker] = down;
  if (blocker === undefined) throw new Error("no blocker");
  expect(boardBlockerView(blocker, ALL)).toEqual({
    key: "sourceDown",
    target: {},
    head: "#tasks on Discord is down",
    detail: "The bot was removed Dec 8",
    press: { act: "sources", label: "Add the bot again…" },
  });
  expect(boardBlockerView(blocker, NONE)).toMatchObject({
    detail: "The bot was removed Dec 8 · Ask an Owner or Admin",
    press: null,
  });
  const ok = { state: "ok", since: "2026-12-09T08:00:00.000Z", cause: null } as const;
  expect(boardBlockersOf(facts({ discord: { channel: "tasks", health: ok } }))).toEqual([]);
  expect(boardBlockersOf(facts({ discord: { channel: "tasks", health: null } }))).toEqual([]);
});
