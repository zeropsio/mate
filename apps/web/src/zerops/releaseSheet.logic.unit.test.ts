import type { VaultView } from "@t3tools/client-runtime/data";
import { expect, it } from "vite-plus/test";

import {
  confirmedRelease,
  givenMeanwhile,
  rollbackLeaves,
  releasePlanFailure,
  releasePressState,
  releaseRun,
  rollbackEffectsSaid,
  valueRowWords,
  valuesAdded,
  valuesLacking,
  valueStepsOf,
  valueWriteOf,
  vaultUnreadLine,
} from "./releaseSheet.logic.ts";

const free = {
  running: false,
  reading: false,
  gate: { allowed: true } as const,
  versionError: undefined,
  lacking: [],
};
const kindOf = (over: Partial<Parameters<typeof releasePressState>[0]>) =>
  releasePressState({ ...free, ...over }).kind;

// witness: apps/web/src/zerops/releaseSheet.logic.ts | if (input.reading) return { kind: "held", why: RELEASE_CHECKING }; → if (input.reading) return { kind: "ready" };
it("CDS-RELEASE-WAITS: A slide while the plan is being read stays held and sends nothing when it arrives", () => {
  expect([
    kindOf({}),
    kindOf({ reading: true }),
    kindOf({ gate: { allowed: false, reason: "the review of the release blocks it." } }),
  ]).toEqual(["ready", "held", "held"]);
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts | view.unanswered !== true || expired → true
it("CDS-RELEASE-UNANSWERED: A review nobody answered is still a wait, and fails with its own words only once that wait is over, while HQ's refusal fails at once; breaks: a release pressed as the network blinks is dropped, and the slide stands as if never pressed", () => {
  const lost = { kind: "failed", reason: "The connection failed.", unanswered: true } as const;
  expect([
    releasePlanFailure(lost, false),
    releasePlanFailure(lost, true),
    releasePlanFailure({ kind: "failed", reason: "Refused", refused: true }, false),
    releasePlanFailure({ kind: "pending" }, false),
  ]).toEqual([undefined, "The connection failed.", "Refused", undefined]);
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts |   if (input.running) return { kind: "on-its-way" }; →   if (input.running && input.reading) return { kind: "on-its-way" };
it("CDS-RELEASE-ONCE: While a release of the review is on its way no other can be pressed; breaks: a second slide sends a second release and replaces the running one's state", () => {
  expect(kindOf({ running: true })).toBe("on-its-way");
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts | step.readers.filter((reader) => reader !== step.holder) → []
it("CDS-RELEASE-VALUE-VAULT: A value Production lacks says whose vault it goes in, and which other service reads it there; breaks: a value meant for one app is saved where another reads it", () => {
  const vaultOf = (holder: string | null, readers: ReadonlyArray<string>) =>
    valueRowWords({ id: "x", key: "KEY", holder, readers, write: { kind: "none" } }).vault;
  expect([
    vaultOf(null, ["web", "api"]),
    vaultOf("api", ["api"]),
    vaultOf("api", ["api", "web"]),
  ]).toEqual(["Shared vault", "api vault", "api vault, web reads it too"]);
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts | if (valueStands(write) && !lacking.has(id)) lacking.set(id, gap); → if (!lacking.has(id)) lacking.set(id, gap);
it("CDS-VALUESTEPS: The values a place lacks stand by key; one saved here stays said as Added once its vault holds it, and one that failed goes with the gap it was for; a Stage's row names the Stage's vault; breaks: a saved value's row vanishes under the person's hands, or a Stage's field says production's vault", () => {
  const gap = (key: string) => ({
    id: key,
    key,
    scope: "shared",
    holder: null,
    readers: ["web"],
  });
  const steps = valueStepsOf(
    [gap("SMTP_KEY"), gap("API_KEY")],
    new Map([
      ["GONE", { gap: gap("GONE"), write: { kind: "saved" as const } }],
      ["LOST", { gap: gap("LOST"), write: { kind: "failed" as const, words: "Refused" } }],
    ]),
  );
  expect(steps.map(({ key, write }) => [key, write.kind])).toEqual([
    ["API_KEY", "none"],
    ["GONE", "saved"],
    ["SMTP_KEY", "none"],
  ]);
  expect(valueRowWords(steps[0]!, "Stage").tip).toBe("web reads it. Saved in Stage's vault.");
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts | write.kind === "saved" && write.empty !== true → write.kind === "saved"
it("CDS-VALUE-LEFT-EMPTY: A value the person leaves empty stands on the sheet as Left empty and the release's first step does not name it among those it added; breaks: the sheet says a value was added that nobody gave", () => {
  const step = (key: string, empty: boolean) => ({
    id: key,
    key,
    holder: null,
    readers: ["web"],
    write: { kind: "saved" as const, ...(empty ? { empty: true as const } : {}) },
  });
  const [given, left] = [step("SMTP_KEY", false), step("OPTIONAL_X", true)];
  expect([valueRowWords(given).said, valueRowWords(left).said]).toEqual(["Added", "Left empty"]);
  expect(valuesAdded([given, left])).toEqual(["SMTP_KEY"]);
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts | if (value === "") return { kind: "stands", given: false }; → if (value !== value) return { kind: "stands", given: false };
it("CDS-EMPTYOVER: A value left empty is written only where the place lacks it; over a row that is there, empty or given, nothing is written; breaks: a sheet that has not heard yet of the secret a colleague just saved erases it, and nobody can read it back", () => {
  const over = (row: object | undefined) => {
    const write = valueWriteOf(
      {
        scopes: [
          { id: "shared", values: row === undefined ? [] : [{ id: "r", key: "K", ...row }] },
        ],
      } as unknown as VaultView,
      { id: "x", key: "K", scope: "shared", holder: null, readers: ["api"] },
      "",
      false,
    );
    return write.kind === "stands" ? write.given : write.kind;
  };
  expect([
    over(undefined),
    over({ sensitive: false, value: "" }),
    over({ sensitive: false, value: "given" }),
    over({ sensitive: true, value: null }),
  ]).toEqual(["add", false, true, true]);
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts | (readsShared && holdsValue( → (value !== value && holdsValue(
it("CDS-EMPTYHIDES: A value left empty for an app is not written into its own vault where Shared holds a value the app reads, and is where Shared's is empty or only another app reads it by the app's name; breaks: an empty variable of the app's own hides the secret a colleague just saved in Shared", () => {
  const left = (inShared: object, readers: ReadonlyArray<string>) =>
    valueWriteOf(
      {
        scopes: [
          { id: "shared", values: [{ id: "r", key: "k", ...inShared }] },
          { id: "s-api", values: [] },
        ],
      } as unknown as VaultView,
      { id: "x", key: "K", scope: "s-api", holder: "api", readers },
      "",
      false,
    );
  const hidden = { sensitive: true, value: null };
  expect(left(hidden, ["api", "web"])).toEqual({ kind: "stands", given: true });
  expect(left(hidden, ["web"]).kind).toBe("add");
  expect(left({ sensitive: false, value: "" }, ["api"]).kind).toBe("add");
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts | held === undefined && gap.holder !== null → gap.holder !== null
it("CDS-VALUEOWNEMPTY: A value typed for an app whose own variable stands empty is written over it, though Shared holds one under the name; breaks: the sheet says somebody gave it meanwhile, writes nothing, and the release waits on it for good", () => {
  const row = (id: string, held: object) => ({
    id,
    key: "K",
    createdAt: "t0",
    changedAt: null,
    ...held,
  });
  const view = {
    scopes: [
      { id: "shared", values: [row("s", { sensitive: true, value: null })] },
      { id: "api", values: [row("own", { sensitive: false, value: "" })] },
    ],
  } as unknown as VaultView;
  const gap = { id: "x", key: "K", scope: "api", holder: "api", readers: ["api"] };
  expect(valueWriteOf(view, gap, "mine", true)).toMatchObject({ kind: "update", id: "own" });
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts | if (why === "variables") → if (why === "no_production")
it("CDS-VALUESUNREAD: A release whose production's variables, or whose code, HQ could not read says that it could not be read, and one before the first production, or in a word this build does not know, says nothing; breaks: an unread production looks like one that lacks nothing", () => {
  expect(["variables", "code", "no_production", "later", undefined].map(vaultUnreadLine)).toEqual([
    "Production's vault could not be read, so this release may miss a value",
    "Which values this release needs could not be read",
    undefined,
    undefined,
    undefined,
  ]);
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts | const held = rowIn(gap.scope); → const held = rowIn("shared");
it("CDS-VALUEOVER: A value a place holds empty is written over in its own vault, whatever the key's case, and one it lacks is added; breaks: Zerops refuses the value as a key that is there already, and the release waits on it for good", () => {
  const scope = (id: string, key: string) => ({
    id,
    values: [{ id: `${id}-row`, key, sensitive: false, createdAt: "t0", changedAt: null }],
  });
  const view = {
    scopes: [scope("shared", "OTHER"), scope("api", "Smtp_Key")],
  } as unknown as VaultView;
  const gap = { id: "x", key: "SMTP_KEY", scope: "api", holder: "api", readers: ["api"] };
  expect(valueWriteOf(view, gap, "v", true)).toEqual({
    kind: "update",
    id: "api-row",
    key: "Smtp_Key",
    value: "v",
    sensitive: true,
    from: "t0",
  });
  expect(valueWriteOf(view, { ...gap, scope: "shared" }, "v", true)).toEqual({
    kind: "add",
    key: "SMTP_KEY",
    value: "v",
    sensitive: true,
  });
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts | if (holdsValue(held ?? null) || → if (
it("CDS-VALUEFILLED: A typed value never goes over one somebody gave the place meanwhile, in that vault or in the Shared one its app reads; breaks: a release's sheet replaces a colleague's value with its own", () => {
  const view = (scope: string) =>
    ({
      scopes: ["shared", "api"].map((id) => ({
        id,
        values:
          id === scope
            ? [
                {
                  id: "r",
                  key: "K",
                  sensitive: true,
                  value: null,
                  createdAt: "t1",
                  changedAt: null,
                },
              ]
            : [],
      })),
    }) as unknown as VaultView;
  const gap = { id: "x", key: "K", scope: "api", holder: "api", readers: ["api"] };
  const written = (scope: string) => valueWriteOf(view(scope), gap, "mine", true);
  expect([written("api"), written("shared")]).toEqual([
    { kind: "stands", given: true },
    { kind: "stands", given: true },
  ]);
  expect(written("elsewhere").kind).toBe("add");
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts | write.kind === "saved" || write.kind === "given" → write.kind === "saved"
it("CDS-VALUESTANDS: A value somebody else gave meanwhile holds the release no more, its row says so without a field, and it is not told as added by this release; breaks: the release waits for a value that is there and nobody can add", () => {
  const gap = { id: "x", key: "K", scope: "shared", holder: null, readers: ["api"] };
  const words = givenMeanwhile("K");
  const steps = valueStepsOf([gap], new Map([["x", { gap, write: { kind: "given", words } }]]));
  expect(valuesLacking(steps)).toEqual([]);
  expect(valuesAdded(steps)).toEqual([]);
  // HQ names it no more: its row stays.
  expect(valueStepsOf([], new Map([["x", { gap, write: { kind: "given", words } }]]))).toEqual(
    steps,
  );
  expect(steps.map((step) => valueRowWords(step).failed)).toEqual([words]);
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts | words: releaseDoes(input.steps) ?? input.busy, → words: input.busy,
it("CDS-RELEASE-RUN: A release on its way says in the room it was slid in what it does now and how long it has run, over a line of a part for each step HQ takes, the one at hand half way, from the press on; breaks: the release's progress stands somewhere else than its slide, and the sheet moves under the reader's thumb", () => {
  const step = (name: "build" | "deploy" | "check" | "live", state: "done" | "now" | "next") => ({
    name,
    state,
    at: null,
  });
  const ahead = [
    step("build", "next"),
    step("deploy", "next"),
    step("check", "next"),
    step("live", "next"),
  ];
  const deploying = [step("build", "done"), step("deploy", "now"), ...ahead.slice(2)];
  const run = (steps: typeof ahead, ran?: string) => releaseRun({ steps, ran, busy: "Releasing…" });
  expect([run(ahead, "0:01"), run(deploying, "2:32"), run(deploying), run([])]).toEqual([
    { words: "Releasing…", beside: "0:01", parts: 3, at: 0.5 / 3 },
    { words: "Deploying", beside: "2:32", parts: 3, at: 1.5 / 3 },
    { words: "Deploying", parts: 3, at: 1.5 / 3 },
    { words: "Releasing…" },
  ]);
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts | held: plan?.basis === undefined, → held: read.state !== "known",
it("CDS-RB-NO-READ: Roll back waits for a plan even when the read fails or HQ gives it no name, and accepts a plan with no moves", () => {
  expect(rollbackEffectsSaid({ state: "failed" })).toMatchObject({ held: true });
  expect(rollbackEffectsSaid({ state: "reading" })).toMatchObject({ held: true });
  const plan = { operations: [], containers: [] };
  expect(rollbackEffectsSaid({ state: "known", plan })).toMatchObject({
    held: true,
    failure: "Can't read what it would change.",
  });
  expect(
    rollbackEffectsSaid({ state: "known", plan: { ...plan, basis: "rb1.plan" } }),
  ).toMatchObject({ held: false, failure: undefined });
  const kept = rollbackEffectsSaid({
    state: "known",
    plan: { ...plan, basis: "rb1.plan", leftByHand: ["worker", "api"] },
  });
  expect(kept.lines.map(({ words }) => words).join(" ")).toMatch(/worker.*api/);
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts | if (plan !== undefined) → if (plan?.leftByHand !== undefined)
it("CDS-HAND-FOLLOWED: A roll back opened while it runs says in HQ's words why it leaves a service as it is, and one whose plan leaves none by hand says none is; breaks: the sheet promises a service goes back that HQ leaves, or says a service a newer release took over was set by hand", () => {
  const why = "api was replaced by v0.3.0.";
  const row = {
    parts: [
      { service: "web", word: "deploying", why: null, job: null },
      { service: "api", word: "left_out", why, job: null },
    ],
  };
  const leaves = (plan?: { leftByHand?: string[] }) =>
    ["web", "api"].map((service) => rollbackLeaves(service, plan, row));
  expect(leaves()).toEqual([undefined, "api was replaced by v0.3.0"]);
  expect(leaves({})).toEqual([undefined, undefined]);
  expect(leaves({ leftByHand: ["web"] })).toEqual(["keeps the version set by hand", undefined]);
});

// witness: apps/web/src/zerops/releaseSheet.logic.ts | press.unconfirmed !== undefined && → press.unconfirmed === undefined &&
it("CDS-RELEASE-CONFIRMED: A release nobody heard the answer of is confirmed once HQ lists it or has it on its way, and one HQ refused never; breaks: the sheet says it isn't confirmed while HQ's list holds its result", () => {
  const lost = { kind: "refused", reason: "It isn't confirmed.", unconfirmed: "v2" } as const;
  const listed = [{ tag: "v2" }, { tag: "v1" }];
  expect([
    confirmedRelease(lost, listed, undefined),
    confirmedRelease(lost, [], "v2"),
    confirmedRelease(lost, [{ tag: "v1" }], "v1"),
    confirmedRelease({ kind: "refused", reason: "No." }, listed, "v2"),
  ]).toEqual(["v2", "v2", undefined, undefined]);
});
