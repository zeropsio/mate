import { AtomRegistry } from "effect/reactivity";
import { liveZerops, ORG } from "../../__fixtures__/account.ts";
import { seedHqNavigation } from "../../__fixtures__/hqNavigation.ts";
import { makeAccountStore, readsOfState } from "../../store.ts";
import { mateStandingOf } from "./mateStanding.ts";
import { ThreadId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";
import { matePartsFamily } from "../../families/hqNavigation.ts";
import {
  mateStands,
  olderHq,
  type MateConversationInput,
  type MateStandsInput,
} from "./mateStands.ts";
const restart = { kind: "mate_restart", id: "op", phase: "accepted", at: "now", acceptedAt: "now" };

const ready = {
  kind: "without-sign-in",
  agentReady: true,
  signedInAgents: [],
  keyAgents: [],
} as const;
const conversation = {
  known: true,
  signIn: ready,
  asks: [],
  asksComplete: true,
  working: null,
  main: null,
};
const normal = ["open", "stop", "restart", "update"] as const;
const base = {
  name: "Mate",
  act: null,
  link: "up",
  current: true,
  computer: "running",
  fresh: false,
  conversation,
  allowed: [...normal, "start", "set-up", "delete", "hand-over", "sign-in", "answer", "try-again"],
} as const;
const threadId = ThreadId.make("main");
const main = { threadId, pause: null, failedRun: null };
const working = { line: "Checking" };
const ask = {
  threadId,
  requestId: "q",
  kind: "input",
  forViewer: false,
  who: null,
  line: "Which?",
} as const;
const signIn = {
  kind: "needs-sign-in",
  need: "first-sign-in",
  canSignIn: true,
  waitsOnViewer: true,
} as const;
const colleagues = {
  kind: "signed-in",
  viewerCanRun: false,
  signedInAgents: ["claude-code"],
  keyAgents: [],
} as const;
function stand(change: Partial<MateStandsInput> = {}) {
  return mateStands({ ...base, ...change });
}

// witness: packages/client-runtime/src/data/projections/mate/mateStands.ts | if (act === "stopping") → if (act === "stopping" && !missing)
it("WSB-ORDER: The first proved state decides the turn and only its permitted presses survive.", () => {
  const work = (facts: Partial<MateConversationInput>) => ({
    conversation: { ...conversation, ...facts },
  });
  const missing = { computer: "missing", link: "down" } as const;
  const off = { link: "key_refused" } as const;
  const rows: [Partial<MateStandsInput>, string, string, readonly string[]][] = [
    [{ act: "being_deleted", ...missing }, "being_deleted", "hq", []],
    [{ act: "being_made", ...missing }, "being_made", "hq", []],
    [{ act: "making_stopped", ...missing }, "making_stopped", "maker", []],
    [{ act: "stopping", ...missing }, "stopping", "hq", []],
    [{ act: "handing_over", ...missing }, "no_computer", "owner", ["set-up", "delete"]],
    [{ act: "handing_over", ...off }, "handing_over", "hq", []],
    [{ act: "starting", ...off, computer: "stopped" }, "starting", "hq", []],
    [{ act: "restarting", ...off, computer: "stopped" }, "restarting", "hq", []],
    [{ link: "restart", computer: "stopped" }, "stopped", "worker", ["start"]],
    [{ ...off, computer: "stopping" }, "stopping", "zerops", []],
    [{ ...off, computer: "starting" }, "starting", "zerops", []],
    [{ ...off, computer: "failed" }, "computer_failed", "worker", ["restart", "stop"]],
    [off, "key_refused", "admin", ["hand-over", "stop"]],
    [{ link: "update" }, "updating", "loader", []],
    [{ link: "restart" }, "restarting", "server", []],
    [{ link: "never" }, "not_answering", "worker", ["restart", "stop"]],
    [
      { link: "needs_update", ...work({ signIn }) },
      "needs_update",
      "updater",
      ["update", "restart", "stop"],
    ],
    [
      work({ signIn: { ...signIn, kind: "signing-in" }, asks: [ask] }),
      "signing_in",
      "signer",
      normal,
    ],
    [work({ signIn, asks: [ask] }), "signed_out", "owner", ["sign-in", ...normal]],
    [
      work({ asks: [ask, { ...ask, forViewer: true }] }),
      "needs_you",
      "viewer",
      ["answer", ...normal],
    ],
    [work({ asks: [ask], main, working }), "waits_on", "recipient", normal],
    [
      work({ working, main: { ...main, pause: { until: null, line: "Limit" }, failedRun: {} } }),
      "paused",
      "clock",
      normal,
    ],
    [
      work({ working, main: { ...main, failedRun: {} } }),
      "work_stopped",
      "owner",
      ["try-again", ...normal],
    ],
    [work({ working }), "working", "mate", normal],
    [work({ main, working, signIn: colleagues }), "working", "mate", normal],
    [work({ asks: [ask], signIn: colleagues }), "waits_on", "recipient", normal],
    [{}, "free", "nobody", normal],
  ];
  for (const [facts, word, turn, actions] of rows)
    expect(stand(facts)).toMatchObject({ word, turn, actions });
  expect(stand({ allowed: [] }).actions).toEqual([]);
  expect(stand({ ...off, computer: "stopped" })).toMatchObject({
    word: "stopped",
    actions: [],
    beside: { keyRefused: true },
  });
  const automated = stand({ ...off, automated: true });
  expect(automated.actions).toEqual(["stop"]);
  expect(automated.line).not.toContain("hands it over");
  expect(stand({ ...off, automated: true, computer: "stopped" }).actions).toEqual(["start"]);
  // A lost project is said before the Start that can't connect it.
  for (const [who, second] of [
    [{}, "hand the Mate over"],
    [{ automated: true }, "delete the Mate"],
  ] as const) {
    const lost = stand({ ...off, ...who, keyWithoutProject: true, computer: "stopped" });
    expect(lost.line).toMatch(
      /^Stopped\. This Mate's key has no access to its project\. Give its key/,
    );
    expect(lost.line).toContain(second);
    expect(lost.actions).toEqual(["start"]);
  }
  const made = { act: "no_computer", link: "down", computer: "running" } as const;
  expect(stand({ ...made, fresh: true }).word).toBe("not_answering");
  expect(stand({ ...made, fresh: true, computer: "starting" }).word).toBe("starting");
  expect(stand({ ...made, fresh: false }).word).toBe("no_computer");
});

// witness: packages/client-runtime/src/data/projections/mate/mateStands.ts | current || !fresh → current
it("WSB-SILENCE: A live return defeats a late stop and only a fresh outside stop displaces it during HQ silence.", () => {
  const stopped = { computer: "stopped" } as const;
  expect(stand(stopped).label).toBe("Running");
  expect(stand({ ...stopped, current: false }).label).toBe("Running");
  expect(stand({ ...stopped, current: false, fresh: true }).label).toBe("Stopped");
});

// witness: packages/client-runtime/src/data/projections/mate/mateStands.ts | known && asksComplete → known
it("WSB-COVERAGE: Missing or incomplete work never proves idle and an unread listing never proves a missing computer.", () => {
  for (const facts of [{ known: false }, { asksComplete: false }]) {
    expect(stand({ conversation: { ...conversation, ...facts } }).label).toBe("Reading");
  }
  expect(stand({ computer: "not known", link: "down" }).word).toBe("not_answering");
  expect(stand({ computer: "missing", link: "down" }).line).toBe(
    "Its computer was deleted in Zerops.",
  );
  expect(stand({ computer: "missing", link: "never" }).line).toBe("Mate has no computer yet.");
});

// witness: packages/shared/src/hqStream.ts | failedUpdate: Schema.optionalKey(Schema.NonEmptyString), → failedUpdate: Schema.optionalKey(Schema.Int),
it("WSB-EXTENSION: An explicit empty act survives navigation and an older answer retains its proved link and operation.", () => {
  const decode = (raw: unknown) => matePartsFamily.hq!.decode(raw, "mate:p");
  const parts = { act: null, link: "up", failedUpdate: "mate 1.2" };
  expect(decode(parts)).toEqual(parts);
  expect(decode({ act: "other", link: "other", failedUpdate: "", state: "online" })).toMatchObject({
    state: "online",
    act: undefined,
    link: undefined,
    failedUpdate: undefined,
  });
  expect(olderHq({ state: "online" })).toEqual({ act: null, link: "up" });
  expect(olderHq({ state: "starting" })).toEqual({ act: null, link: "never" });
  expect(olderHq({ state: "offline", keyRefused: true }).link).toBe("key_refused");
  expect(olderHq({ operation: { ...restart, kind: "mate_stop" }, state: "online" }).act).toBe(
    "stopping",
  );
  expect(olderHq({})).toEqual({ act: null, link: undefined });
  const store = makeAccountStore(AtomRegistry.make());
  const key = { orgId: ORG, projectId: "p" };
  const time = (iso: string) => iso;
  const read = () =>
    mateStandingOf(readsOfState(store.state()), key, {
      shell: null,
      followed: false,
      nowMs: 0,
      liveStepWords: (step) => ({ words: step.kind }),
      allowed: normal,
      upcoming: time,
      past: time,
      elapsed: time,
    });
  const presence = { online: false, overview: "stored", since: "2026-01-01T00:00:00Z" } as const;
  seedHqNavigation(store, ORG, {
    mates: { p: { presence } },
    served: { p: { serviceId: "s", state: "offline" } },
  });
  expect(read()?.word).toBe("not_answering");
  liveZerops({ projects: [{ id: "p" }], services: [], running: [] }).forEach(store.dispatch);
  expect(read()?.word).toBe("no_computer");
  seedHqNavigation(store, ORG, {
    mates: { p: { presence: { ...presence, online: true, overview: "none" } } },
  });
  expect(read()?.word).toBe("unknown");
});

// witness: packages/client-runtime/src/data/projections/mate/mateStands.ts | if (link === "elsewhere") → if (link === "elsewhere" && !missing)
it("WSB-MOVEDAWAY: A Mate whose project went to another organization says so over whatever its computer, key or connection read, and offers Delete alone; breaks: Restart is offered on a Mate nobody here can reach", () => {
  for (const facts of [
    {},
    { computer: "missing" },
    { computer: "failed" },
    { keyRefused: true },
  ] as const)
    expect(stand({ ...facts, link: "elsewhere" })).toMatchObject({
      word: "moved_away",
      label: "Moved away",
      turn: "admin",
      actions: ["delete"],
    });
  expect(stand({ act: "being_deleted", link: "elsewhere" }).word).toBe("being_deleted");
  expect(olderHq({ state: "elsewhere" })).toEqual({ act: null, link: "elsewhere" });
});
