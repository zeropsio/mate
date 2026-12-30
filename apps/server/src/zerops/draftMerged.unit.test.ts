import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as TestClock from "effect/testing/TestClock";
import { ConversationId, type Principal, type RunDraft } from "@t3tools/contracts";
import type { HqRun, MateChange } from "@t3tools/shared/hqChanges";
import type { HqMateState } from "@t3tools/shared/mateLink";

import { isHandoverCall, shownCallInput } from "@t3tools/shared/changeHandover";

import { callFacts } from "../engine/bridge/callFacts.ts";
import { WakeRefused, type KeptWake } from "../engine/MateEngine.ts";
import { hostEvent } from "../engine/testing/pump/hostHarness.ts";
import {
  MAIN_PREVIEW_BOUND_MS,
  boundNote,
  followedMergesOf,
  mainPreviewVerdict,
  mergedDraftOf,
  settledNote,
  type MainPreviewVerdict,
} from "./draftMerged.logic.ts";
import { parseZcpStatus } from "./ZeropsZcpStatus.ts";
import { makeDraftMerged } from "./draftMerged.ts";

const sha = (letter: string) => letter.repeat(40);
const ANA: Principal = { kind: "person", subject: "ana" };
const BO: Principal = { kind: "person", subject: "bo" };
const lead = ConversationId.make("lead");
const other = ConversationId.make("other");

const change = (
  number: number,
  merged: string | null,
  repos: ReadonlyArray<string> = ["api"],
): MateChange => ({
  number,
  repos: repos.map((repo) => ({ repo, head: null, mergedSha: merged, landedHead: null })),
  title: `Change ${String(number)}`,
  state: merged === null ? "open" : "merged",
  branch: `mate/change-${String(number)}`,
});

/** An application whose repositories all have `main` on "main". */
const onMain = () => Effect.succeed<ReadonlyMap<string, string>>(new Map());

const main = (
  host: string,
  commit: string | null,
  state: HqRun["state"],
  repo = "api",
  failedCommit?: string,
): HqRun => ({
  slot: "main",
  repo,
  part: host,
  host,
  commit,
  state,
  ...(failedCommit === undefined ? {} : { failedCommit }),
});

/** What an accepted Draft runs on, as zcp's runs name it at its merge: its Preview's service. */
const preview = (host: string, repo: string): HqRun => ({
  slot: "preview",
  repo,
  part: `${repo}stage`,
  host,
  change: 12,
  role: "changed",
  commit: sha("b"),
  state: "running",
});

/** A finished `zerops_workflow` call in `conversationId` whose answer names change `number`. */
const handed = (
  conversationId: ConversationId,
  number: number,
  principal: Principal | null = ANA,
  action = "describe-change",
) => ({
  conversationId,
  principal,
  toolName: "zerops_workflow",
  shows: { input: action === "describe-change" ? { action, handover: true } : { action } },
  resultText: JSON.stringify({
    pullRequest: number,
    pullRequestUrl: `https://hq.test/changes/app/${String(number)}`,
  }),
});

/**
 * The engine's wakes as the observer reads and arms them; `fire` is the scheduler's. `crew` are a
 * crew's conversations (a crew lead's thread among them).
 */
const engineOf = (
  calls: ReadonlyArray<Omit<ReturnType<typeof handed>, "shows"> & { readonly shows: unknown }>,
  archived: ReadonlyArray<ConversationId> = [],
  crew: ReadonlyArray<ConversationId> = [],
) => {
  const wakes = new Map<string, KeptWake & { readonly armed: boolean; readonly text: string }>();
  const armings: Array<{
    readonly conversationId: ConversationId;
    readonly key: string;
    readonly dueAt: number;
    readonly text: string;
    readonly principal: Principal;
    readonly about: RunDraft;
  }> = [];
  return {
    wakes,
    armings,
    fire: (key: string) => {
      for (const [id, wake] of wakes)
        if (wake.key === key) wakes.set(id, { ...wake, armed: false });
    },
    engine: {
      wake: (request: {
        readonly conversationId: ConversationId;
        readonly key: string;
        readonly kind: string;
        readonly dueAt?: number;
        readonly text: string;
        readonly principal: Principal;
        readonly about: RunDraft;
        readonly rearm?: true;
      }) =>
        Effect.suspend(() => {
          const id = `${request.conversationId}/w/${request.kind}/${request.key}`;
          if (request.rearm === true && wakes.get(id)?.armed !== true)
            return Effect.fail(new WakeRefused({ message: "wake-not-armed" }));
          const dueAt = request.dueAt ?? 0;
          wakes.set(id, {
            conversationId: request.conversationId,
            key: request.key,
            armed: true,
            principal: request.principal,
            dueAt,
            text: request.text,
          });
          armings.push({
            conversationId: request.conversationId,
            key: request.key,
            dueAt,
            text: request.text,
            principal: request.principal,
            about: request.about,
          });
          return Effect.succeed({});
        }),
      wakesOf: () =>
        Effect.sync(() =>
          [...wakes.values()].flatMap(({ conversationId, key, armed, principal, dueAt }) =>
            armed ? [{ conversationId, key, principal, dueAt }] : [],
          ),
        ),
      wakeHeld: (_kind: string, key: string) =>
        Effect.sync(() => [...wakes.values()].some((wake) => wake.key === key)),
      finishedCalls: (naming: string) =>
        Effect.succeed(calls.filter((call) => call.resultText.includes(naming))),
      conversation: (id: ConversationId) =>
        Effect.succeed({
          archived: archived.includes(id),
          agent: crew.includes(id) ? { profile: { kind: "crewmate" } } : null,
        }),
    },
  };
};

const stateOf = (
  changes: ReadonlyArray<MateChange>,
  mainHead: string | null = changes.find((one) => one.state === "merged")?.repos[0]?.mergedSha ??
    null,
): HqMateState => ({
  appId: "app",
  changes,
  repos: [
    { name: "api", mainHead },
    { name: "web", mainHead },
  ],
  standupRequestedBy: null,
});

// witness: apps/server/src/zerops/draftMerged.logic.ts | if (!unborn && ran.length → if (ran.length
it("RH-MERGEDMAIN: A merged Draft's main's previews run it once each one's active version holds its merge or main's head since, failed once one names the Draft's own merge as its failed version's, none where its repositories run nowhere on the Mate, and wait otherwise, for the first main's preview of a repository that runs only the Draft's too; breaks: the conversation is told main's preview runs a Draft it does not run yet, that nothing runs an imported app's main seconds before it is born, or a later merge's failure is blamed on the Draft", () => {
  const draft = mergedDraftOf([change(12, sha("c"), ["api", "web"])], 12);
  assert.isDefined(draft);
  if (draft === undefined) return;
  // HQ's main head is a later merge (#13's, `d`) in both repositories; `b` is the main before.
  const heads = new Map([
    ["api", sha("d")],
    ["web", sha("d")],
  ]);
  const web = main("webstage", sha("c"), "running", "web");
  const table: ReadonlyArray<{ readonly runs: ReadonlyArray<HqRun>; readonly kind: string }> = [
    { runs: [main("apistage", sha("c"), "running"), web], kind: "runs" },
    // Two merges in a row: a main's preview builds the later main, which holds the Draft.
    {
      runs: [main("apistage", sha("d"), "running"), main("webstage", sha("c"), "asleep", "web")],
      kind: "runs",
    },
    {
      runs: [main("apistage", sha("c"), "running"), main("webstage", sha("b"), "running", "web")],
      kind: "waiting",
    },
    { runs: [main("apistage", sha("c"), "building"), web], kind: "waiting" },
    // The Draft's own build failed: the older main stays active.
    { runs: [main("apistage", sha("b"), "failed", "api", sha("c")), web], kind: "failed" },
    // The later merge's build failed while the Draft's runs: it serves the Draft.
    { runs: [main("apistage", sha("c"), "failed", "api", sha("d")), web], kind: "runs" },
    // The later merge's build failed before the Draft's ran: never the Draft's failure.
    { runs: [main("apistage", sha("b"), "failed", "api", sha("d")), web], kind: "waiting" },
    // The main before the merge failed (#11's).
    { runs: [main("apistage", sha("a"), "failed", "api", sha("b")), web], kind: "waiting" },
    { runs: [main("devapi", sha("c"), "running", "other")], kind: "none" },
    // An imported app: its merge gives it its first main's preview, only its Preview runs yet.
    { runs: [preview("apic12", "api")], kind: "waiting" },
    { runs: [main("apistage", sha("c"), "running"), preview("webc12", "web")], kind: "waiting" },
    // The other repository runs nowhere: it is waited on by nobody.
    { runs: [main("apistage", sha("c"), "running"), preview("apic12", "api")], kind: "runs" },
  ];
  assert.deepStrictEqual(
    table.map(({ runs }) => mainPreviewVerdict(draft, heads, runs).kind),
    table.map(({ kind }) => kind),
  );
});

// witness: apps/server/src/zerops/draftMerged.logic.ts |     (repo) => repo.stageHead !== undefined && (repo.stageHead !== null || repo.landing !== true), →     (repo) => repo.stageHead !== undefined,
it("RH-HELDSTAGE: A merged Draft's wake waits only on the main's previews that follow main: a repository whose stage HQ holds on another commit, or on none while another is held, is not waited on, and one HQ names no stage for, holds on main's head or leaves empty until its change has landed everywhere is; breaks: the conversation that handed the Draft over waits half an hour for a stage its Mate holds, or hears a stage is held by hand while its change is half landed", () => {
  const draft = mergedDraftOf([change(12, sha("c"), ["api", "web"])], 12);
  assert.isDefined(draft);
  if (draft === undefined) return;
  type Stage = { readonly stageHead?: string | null; readonly landing?: true };
  const waited = (api: Stage, web: Stage) => {
    const repos = [
      { name: "api", mainHead: sha("c"), ...api },
      { name: "web", mainHead: sha("c"), ...web },
    ] as HqMateState["repos"];
    return [...followedMergesOf(draft, repos).merges.keys()];
  };
  const off = { stageHead: null, landing: true } as const;
  assert.deepStrictEqual(
    {
      noStage: waited({}, {}),
      following: waited({ stageHead: sha("c") }, {}),
      heldOnOld: waited({ stageHead: sha("b") }, { stageHead: sha("c") }),
      heldOnNone: waited({ stageHead: null }, { stageHead: sha("c") }),
      heldNoneRun: waited({ stageHead: null }, { stageHead: null }),
      heldHalfLanded: waited(off, { stageHead: null }),
      halfLanded: waited(off, {}),
      noneLanded: waited(off, off),
    },
    {
      noStage: ["api", "web"],
      following: ["api", "web"],
      heldOnOld: ["web"],
      heldOnNone: ["web"],
      heldNoneRun: [],
      heldHalfLanded: [],
      halfLanded: ["api", "web"],
      noneLanded: ["api", "web"],
    },
  );
});

// witness: apps/server/src/zerops/draftMerged.logic.ts |     return { kind: "held", repos: draft.held }; →     return { kind: "none" };
it("RH-HELDREASON: A merged Draft whose every repository's main's preview is held off main wakes its conversation at once with why it does not run it (held at the previous version, updating only manually), not as if no service ran its repository, and a Draft partly held names the held ones beside what runs it (#1194); breaks: the person hears nothing runs their merge, or waits on a stage that only an Update moves", () => {
  const draft = mergedDraftOf([change(12, sha("c"), ["api", "web"])], 12);
  assert.isDefined(draft);
  if (draft === undefined) return;
  const repos = (api: string | null, web: string | null) =>
    [
      { name: "api", mainHead: sha("c"), stageHead: api },
      { name: "web", mainHead: sha("c"), stageHead: web },
    ] as HqMateState["repos"];
  const allHeld = followedMergesOf(draft, repos(null, sha("b")));
  const verdict = mainPreviewVerdict(allHeld, new Map(), [main("apistage", sha("b"), "running")]);
  assert.deepStrictEqual(verdict, { kind: "held", repos: ["api", "web"] });
  assert.include(settledNote(allHeld, verdict) ?? "", "held at the previous version");
  const partly = followedMergesOf(draft, repos(sha("c"), sha("b")));
  const runs = [main("apistage", sha("c"), "running")];
  const partVerdict = mainPreviewVerdict(partly, new Map([["api", sha("c")]]), runs);
  assert.strictEqual(partVerdict.kind, "runs");
  assert.include(settledNote(partly, partVerdict) ?? "", "the merged app of web is held");
});

// witness: apps/server/src/zerops/draftMerged.logic.ts | repo.landing === true && held.includes(repo.name) → false
it("RH-HELDLANDING: A merged Draft whose held stage waits while a change is only partly merged there tells the person that an Update works once that change is merged whole; breaks: the person is sent to an Update HQ refuses", () => {
  const draft = mergedDraftOf([change(12, sha("c"), ["api", "web"])], 12);
  assert.isDefined(draft);
  if (draft === undefined) return;
  const note = (landing: boolean) => {
    const repos = ["api", "web"].map((name) => ({
      name,
      mainHead: sha("c"),
      stageHead: sha("b"),
      ...(landing ? { landing } : {}),
    })) as HqMateState["repos"];
    const held = followedMergesOf(draft, repos);
    return settledNote(held, mainPreviewVerdict(held, new Map(), [])) ?? "";
  };
  assert.include(note(false), "the merged app shows it after an Update.");
  assert.notInclude(note(true), "the merged app shows it after an Update.");
  assert.include(note(true), "only partly merged");
});

// witness: apps/server/src/zerops/draftMerged.logic.ts | is on ${draft.main ?? "main"}${rest}" → merged${rest}"
it("RH-MERGEDWORDS: Whatever its main's previews' word, a merged Draft's wake has the person's message open with the Draft being on main, and one that runs links the address it runs at, each service's where there are several, the checks kept out of it (Karel #1418); breaks: after an import is merged the person is told how a missing page answered and never where their app runs", () => {
  const draft = mergedDraftOf([change(12, sha("c"), ["api", "web"])], 12);
  assert.isDefined(draft);
  if (draft === undefined) return;
  const verdicts: ReadonlyArray<MainPreviewVerdict> = [
    { kind: "runs", hosts: ["apistage"] },
    { kind: "runs", hosts: ["apistage", "webstage"] },
    { kind: "failed", hosts: ["apistage"] },
    { kind: "held", repos: ["api", "web"] },
    { kind: "none" },
  ];
  const notes = verdicts.map((verdict) => settledNote(draft, verdict) ?? "");
  for (const note of [...notes, boundNote(draft)])
    assert.include(note, 'opens with "#12 is on main');
  assert.include(notes[0], '"#12 is on main and runs at [this address](<its public address>)."');
  assert.include(notes[1], "each public address as a link");
  assert.include(notes[0], "a page that does not exist, stays out of it");
});

// witness: apps/server/src/zerops/draftMerged.ts | main: mainNameOf(merged, yield* options.mainBranches(state.appId)), → main: "main",
it.effect(
  "RH-MERGEDBRANCH: A Draft merged into a repository that follows another default branch on GitHub is told to be on that branch by its name, before main's previews run it and once they do; with repositories on different ones, or HQ silent, it is on main; breaks: a person whose GitHub has develop and no main is told their change is on main",
  () =>
    Effect.gen(function* () {
      const told = (branches: ReadonlyArray<readonly [string, string]>, repos = ["api"]) =>
        Effect.gen(function* () {
          const fake = engineOf([handed(lead, 12)]);
          let runs: ReadonlyArray<HqRun> = [main("apistage", sha("b"), "running")];
          const observer = yield* makeDraftMerged({
            engine: fake.engine,
            mainBranches: () => Effect.succeed(new Map(branches)),
            state: Effect.succeed(stateOf([change(12, sha("c"), repos)])),
            runs: Effect.sync(() => runs),
          });
          assert.isTrue(yield* observer.merged(12));
          runs = [main("apistage", sha("c"), "running")];
          yield* observer.runsChanged;
          return fake.armings.map(({ text }) => /"#12 is on ([a-z]+)/u.exec(text)?.[1]);
        });
      assert.deepStrictEqual(yield* told([["api", "develop"]]), ["develop", "develop"]);
      assert.deepStrictEqual(yield* told([]), ["main", "main"]);
      const apart = yield* told(
        [
          ["api", "develop"],
          ["web", "trunk"],
        ],
        ["api", "web"],
      );
      assert.strictEqual(apart[0], "main");
    }),
);

// witness: apps/server/src/zerops/draftMerged.logic.ts | If a page fails, find out why and repair it now: → If a page fails, say so:
it("RH-MERGEDREPAIR: A merged Draft's wake has its agent turn on an address that stays off where the app answers HTTP, unless zcp's record keeps it closed, say nothing of a worker's, and repair a failing page or build with a value or a new Draft before it tells the person; breaks: after a merge the person hears that the app fails and nobody was asked to repair it", () => {
  const draft = mergedDraftOf([change(12, sha("c"))], 12);
  assert.isDefined(draft);
  if (draft === undefined) return;
  const runs = settledNote(draft, { kind: "runs", hosts: ["apistage"] }) ?? "";
  assert.include(runs, 'zerops_subdomain action="enable"; where its publicAccess intent is "none"');
  assert.include(runs, "A worker that answers no HTTP needs no address, and no word of it");
  assert.include(runs, "If a page fails, find out why and repair it now:");
  for (const note of [
    runs,
    settledNote(draft, { kind: "failed", hosts: ["apistage"] }) ?? "",
    boundNote(draft),
  ])
    assert.include(note, "a fault in the code you fix in a new Draft");
});

// witness: apps/server/src/zerops/draftMerged.logic.ts | if (runs === undefined) return { kind: "waiting", unnamed: [] }; → if (runs === undefined) return { kind: "none" };
it.effect(
  "RH-MERGEDUNREAD: While zcp's runs cannot be read a merged Draft's wake keeps its bound, and settles only on a read that lists them; breaks: a Mate that has not read zcp yet, at its boot or beside an older zcp, tells the conversation no service runs its repository",
  () =>
    Effect.gen(function* () {
      const fake = engineOf([handed(lead, 12)]);
      let runs: ReadonlyArray<HqRun> | undefined = undefined;
      const state = stateOf([change(12, sha("c"))]);
      const observer = yield* makeDraftMerged({
        engine: fake.engine,
        mainBranches: onMain,
        state: Effect.succeed(state),
        runs: Effect.sync(() => runs),
      });
      assert.isTrue(yield* observer.merged(12));
      yield* observer.runsChanged;
      runs = [main("apistage", sha("c"), "running")];
      yield* observer.runsChanged;
      const draft = mergedDraftOf(state.changes, 12)!;
      assert.deepStrictEqual(
        fake.armings.map(({ dueAt, text }) => ({ dueAt, text })),
        [
          { dueAt: MAIN_PREVIEW_BOUND_MS, text: boundNote(draft) },
          { dueAt: 0, text: settledNote(draft, { kind: "runs", hosts: ["apistage"] }) },
        ],
      );
    }),
);

// witness: apps/server/src/zerops/draftMerged.ts |             about: { appId: state.appId, number }, →             about: { appId: state.appId, number: number + 1 },
it.effect(
  "RH-MERGEDABOUT: A merged Draft's wake names that Draft, its application and number, when it is armed at its bound and when main's previews move it to now, so the run it starts is about the Draft; breaks: the turn woken after a merge names no Draft on its head",
  () =>
    Effect.gen(function* () {
      const fake = engineOf([handed(lead, 12)]);
      let runs: ReadonlyArray<HqRun> = [main("apistage", sha("b"), "running")];
      const observer = yield* makeDraftMerged({
        engine: fake.engine,
        mainBranches: onMain,
        state: Effect.succeed(stateOf([change(12, sha("c"))])),
        runs: Effect.sync(() => runs),
      });
      assert.isTrue(yield* observer.merged(12));
      runs = [main("apistage", sha("c"), "running")];
      yield* observer.runsChanged;
      assert.deepStrictEqual(
        fake.armings.map(({ about }) => about),
        [
          { appId: "app", number: 12 },
          { appId: "app", number: 12 },
        ],
      );
    }),
);

// witness: apps/server/src/zerops/draftMerged.ts | dueAt: yield* Clock.currentTimeMillis, → dueAt: MAIN_PREVIEW_BOUND_MS,
it.effect(
  "RH-MERGEDSETTLE: A merged Draft's wake is armed due at its bound and moved to now, with its main's previews' word, once they run it; breaks: the Mate that promised to check the pages after the merge stays idle until the bound or the person asks",
  () =>
    Effect.gen(function* () {
      const fake = engineOf([handed(lead, 12)]);
      let runs: ReadonlyArray<HqRun> = [main("apistage", sha("b"), "running")];
      const state = stateOf([change(12, sha("c"))]);
      const observer = yield* makeDraftMerged({
        engine: fake.engine,
        mainBranches: onMain,
        state: Effect.succeed(state),
        runs: Effect.sync(() => runs),
      });
      assert.isTrue(yield* observer.merged(12));
      runs = [main("apistage", sha("c"), "building")];
      yield* observer.runsChanged;
      yield* TestClock.adjust("12 minutes");
      runs = [main("apistage", sha("c"), "running")];
      yield* observer.runsChanged;
      const draft = mergedDraftOf(state.changes, 12)!;
      assert.deepStrictEqual(
        fake.armings.map(({ dueAt, text }) => ({ dueAt, text })),
        [
          { dueAt: MAIN_PREVIEW_BOUND_MS, text: boundNote(draft) },
          { dueAt: 12 * 60_000, text: settledNote(draft, { kind: "runs", hosts: ["apistage"] }) },
        ],
      );
    }),
);

// witness: apps/server/src/zerops/draftMerged.ts | if (verdict.kind === "waiting" && verdict.unnamed.some((commit) => !seen.has(commit))) { → if (verdict.kind === "waiting" && verdict.unnamed.length < 0) {
it.effect(
  "RH-MERGEDLATER: A main's preview on a commit HQ had not named asks HQ once for main's head, so a later merge it builds settles the Draft before it; breaks: after two merges in a row the first Draft's conversation waits for the bound though its main's preview runs it",
  () =>
    Effect.gen(function* () {
      const fake = engineOf([handed(lead, 12)]);
      let runs: ReadonlyArray<HqRun> = [main("apistage", sha("b"), "running")];
      let state = stateOf([change(12, sha("c"))]);
      let asks = 0;
      const observer = yield* makeDraftMerged({
        engine: fake.engine,
        mainBranches: onMain,
        state: Effect.sync(() => {
          asks += 1;
          return state;
        }),
        runs: Effect.sync(() => runs),
      });
      assert.isTrue(yield* observer.merged(12));
      state = stateOf([change(13, sha("d")), change(12, sha("c"))], sha("d"));
      runs = [main("apistage", sha("d"), "running")];
      yield* observer.runsChanged;
      yield* observer.runsChanged;
      assert.deepStrictEqual(
        { asks, settled: fake.armings.slice(1).map(({ key, dueAt }) => ({ key, dueAt })) },
        { asks: 2, settled: [{ key: "app/12", dueAt: 0 }] },
      );
    }),
);

// witness: apps/server/src/zerops/draftMerged.ts | if (fresh === "not-known") continue; → if (fresh === "not-known") { for (const commit of verdict.unnamed) seen.add(commit); continue; }
it.effect(
  "RH-MERGEDREFRESH: A repeated commit asks HQ again only if the previous read did not answer for that Draft",
  () =>
    Effect.gen(function* () {
      const fake = engineOf([handed(lead, 12)]);
      const merged = change(12, sha("c"));
      let state: HqMateState | null = stateOf([merged]);
      let commit = sha("b");
      let asks = 0;
      const observer = yield* makeDraftMerged({
        engine: fake.engine,
        mainBranches: onMain,
        state: Effect.sync(() => {
          asks += 1;
          return state;
        }),
        runs: Effect.sync(() => [main("apistage", commit, "running")]),
      });
      yield* observer.merged(12);
      yield* observer.runsChanged;
      yield* observer.runsChanged;
      assert.strictEqual(asks, 2);
      commit = sha("d");
      state = null;
      yield* observer.runsChanged;
      assert.strictEqual(fake.armings.length, 1);
      state = stateOf([change(13, commit), merged]);
      yield* observer.runsChanged;
      yield* observer.runsChanged;
      assert.deepStrictEqual(
        fake.armings.map(({ dueAt }) => dueAt),
        [MAIN_PREVIEW_BOUND_MS, 0],
      );
    }),
);

// witness: apps/server/src/zerops/draftMerged.ts | return kept === undefined → return true
it.effect(
  "RH-MERGEDUNLISTED: A Draft HQ no longer lists among a Mate's newest changes is asked about once for a commit, not at every runs event",
  () =>
    Effect.gen(function* () {
      const fake = engineOf([handed(lead, 12)]);
      let state = stateOf([change(12, sha("c"))]);
      let asks = 0;
      const observer = yield* makeDraftMerged({
        engine: fake.engine,
        mainBranches: onMain,
        state: Effect.sync(() => {
          asks += 1;
          return state;
        }),
        runs: Effect.succeed([main("apistage", sha("b"), "running")]),
      });
      yield* observer.merged(12);
      state = stateOf([change(13, sha("d"))]);
      yield* observer.runsChanged;
      yield* observer.runsChanged;
      yield* observer.runsChanged;
      assert.strictEqual(asks, 2);
      assert.strictEqual(fake.armings.length, 1);
    }),
);

// witness: apps/server/src/zerops/draftMerged.ts | if (entry === "not-known") continue; → if (entry === "not-known") { if (kept === undefined) continue; entry = kept; }
it.effect(
  "RH-MERGEDHELDREAD: If HQ cannot confirm a held stage, the wake waits for its current target before telling the agent",
  () =>
    Effect.gen(function* () {
      const fake = engineOf([handed(lead, 12)]);
      const following = stateOf([change(12, sha("c"))]);
      let state: HqMateState | null = {
        ...following,
        repos: [{ name: "api", mainHead: sha("c"), stageHead: sha("b") }],
      };
      let runs: ReadonlyArray<HqRun> | undefined;
      const observer = yield* makeDraftMerged({
        engine: fake.engine,
        mainBranches: onMain,
        state: Effect.sync(() => state),
        runs: Effect.sync(() => runs),
      });
      yield* observer.merged(12);
      state = null;
      runs = [main("apistage", sha("c"), "running")];
      yield* observer.runsChanged;
      assert.strictEqual(fake.armings.length, 1);
      state = following;
      yield* observer.runsChanged;
      assert.deepStrictEqual(
        fake.armings.map(({ dueAt }) => dueAt),
        [MAIN_PREVIEW_BOUND_MS, 0],
      );
    }),
);

// witness: apps/server/src/zerops/draftMerged.ts | if (rearmed) known.set(wake.key, "settled"); → known.set(wake.key, "settled");
it.effect(
  "RH-MERGEDREARM: If the engine cannot record a wake, the next runs event moves only the wake that still needs it",
  () =>
    Effect.gen(function* () {
      const fake = engineOf([handed(lead, 12), handed(other, 13)]);
      let refuse = true;
      let commit = sha("b");
      const observer = yield* makeDraftMerged({
        engine: {
          ...fake.engine,
          wake: (request) =>
            refuse && request.rearm && request.key === "app/12"
              ? Effect.fail(new WakeRefused({ message: "The engine could not record the wake." }))
              : fake.engine.wake(request),
        },
        mainBranches: onMain,
        state: Effect.succeed(stateOf([change(13, sha("d")), change(12, sha("c"))])),
        runs: Effect.sync(() => [main("apistage", commit, "running")]),
      });
      yield* observer.merged(12);
      yield* observer.merged(13);
      commit = sha("d");
      yield* observer.runsChanged;
      refuse = false;
      yield* observer.runsChanged;
      yield* observer.runsChanged;
      assert.deepStrictEqual(
        fake.armings.slice(2).map(({ key }) => key),
        ["app/13", "app/12"],
      );
    }),
);

// witness: apps/server/src/zerops/draftMerged.ts | if (yield* engine.wakeHeld(KIND, key)) return; → if ((yield* engine.wakesOf(KIND)).some((wake) => wake.key === key)) return;
it.effect(
  "RH-MERGEDONCE: A merge HQ tells again after its wake fired arms no second wake; breaks: each reconnect that redelivers the merge wakes the conversation once more",
  () =>
    Effect.gen(function* () {
      const fake = engineOf([handed(lead, 12)]);
      const observer = yield* makeDraftMerged({
        engine: fake.engine,
        mainBranches: onMain,
        state: Effect.succeed(stateOf([change(12, sha("c"))])),
        runs: Effect.succeed([main("apistage", sha("c"), "running")]),
      });
      assert.isTrue(yield* observer.merged(12));
      fake.fire("app/12");
      assert.isTrue(yield* observer.merged(12));
      assert.strictEqual(fake.armings.length, 1);
    }),
);

// witness: apps/server/src/zerops/draftMerged.ts | if (!isDraftHandoverCall(call.toolName, shownCallInput(call.shows))) continue; → if (!isDraftHandoverCall(call.toolName, shownCallInput(call.shows)) && shownCallInput(call.shows)?.action !== "group-recipe") continue;
it.effect(
  "RH-SETUPNOWAKE: A merged setup change the Mate's group-recipe proposed wakes no conversation, while the Draft it handed over beside it does; breaks: every setup change HQ lands by itself costs the Mate a run, told to check a main's preview no service runs",
  () =>
    Effect.gen(function* () {
      const proposed = {
        ...handed(lead, 13, ANA, "group-recipe"),
        resultText: JSON.stringify({
          groupRepo: "group",
          branch: "mate/shop/13",
          change: 13,
          changeUrl: "https://hq.test/changes/app/13",
        }),
      };
      const fake = engineOf([handed(lead, 12), proposed]);
      const observer = yield* makeDraftMerged({
        engine: fake.engine,
        mainBranches: onMain,
        state: Effect.succeed(stateOf([change(12, sha("c")), change(13, sha("d"), ["group"])])),
        runs: Effect.succeed([main("apistage", sha("c"), "running")]),
      });
      yield* observer.merged(12);
      yield* observer.merged(13);
      assert.deepStrictEqual(
        fake.armings.map(({ key }) => key),
        ["app/12"],
      );
    }),
);

// witness: apps/server/src/zerops/draftMerged.ts | if (view === undefined || view.agent?.profile.kind === "crewmate") continue; → if (view === undefined) continue;
it.effect(
  "RH-MERGEDHANDOVER: A merged Draft wakes the Mate conversation whose finished handover call named that very change, for that call's principal, past a crew lead's later describe in its crew's thread, a later call naming another change its address begins with, and a close; breaks: a crew's Draft wakes a crew thread that may call nothing, a reused branch or a longer number wakes the wrong conversation, or the wake runs as whoever spoke there last",
  () =>
    Effect.gen(function* () {
      const crewThread = ConversationId.make("crew-lead-thread");
      const fake = engineOf(
        [
          handed(crewThread, 12, BO),
          handed(other, 120, BO),
          handed(other, 12, BO, "close-change"),
          handed(lead, 12, ANA, "open-change"),
        ],
        [],
        [crewThread],
      );
      const observer = yield* makeDraftMerged({
        engine: fake.engine,
        mainBranches: onMain,
        state: Effect.succeed(stateOf([change(12, sha("c"))])),
        runs: Effect.succeed([main("apistage", sha("c"), "running")]),
      });
      assert.isTrue(yield* observer.merged(12));
      assert.deepStrictEqual(
        fake.armings.map(({ conversationId, key, principal }) => ({
          conversationId,
          key,
          principal,
        })),
        [{ conversationId: lead, key: "app/12", principal: ANA }],
      );
    }),
);

/**
 * An OpenCode handover as the engine keeps it (`callFacts`): its Zerops tools are `zerops_<tool>`,
 * an item OpenCode types by the tool's name, an MCP call among them.
 */
const openCodeHanded = (itemType: "dynamic_tool_call" | "mcp_tool_call", number: number) => {
  const answer = handed(lead, number).resultText;
  const facts = callFacts(
    hostEvent("item.completed", {
      provider: "opencode",
      payload: {
        itemType,
        status: "completed",
        title: "zerops_zerops_workflow",
        data: {
          tool: "zerops_zerops_workflow",
          state: { status: "completed", input: { action: "open-change" }, output: answer },
          result: answer,
        },
      },
    }),
  );
  return {
    conversationId: lead,
    principal: ANA,
    toolName: facts.result?.toolName ?? "",
    shows: facts.shows,
    resultText: facts.result?.resultText ?? "",
  };
};

// witness: apps/server/src/activity/ActivityPayloadProjection.ts | data.input === undefined && !asRecord(data.item) ? asRecord(call?.arguments) : null; → null;
it.effect(
  "RH-MERGEDOPENCODE: An OpenCode Mate's handover, an MCP call or another tool item, keeps its arguments as its input, so it hands the change over and its merge wakes its conversation; breaks: an OpenCode Mate's turn shows no Draft and its merged Draft wakes nobody",
  () =>
    Effect.gen(function* () {
      const seen: Array<{ readonly handover: boolean; readonly woken: ReadonlyArray<string> }> = [];
      for (const itemType of ["dynamic_tool_call", "mcp_tool_call"] as const) {
        const call = openCodeHanded(itemType, 12);
        const fake = engineOf([call]);
        const observer = yield* makeDraftMerged({
          engine: fake.engine,
          mainBranches: onMain,
          state: Effect.succeed(stateOf([change(12, sha("c"))])),
          runs: Effect.succeed([main("apistage", sha("c"), "running")]),
        });
        yield* observer.merged(12);
        seen.push({
          handover: isHandoverCall(call.toolName, shownCallInput(call.shows)),
          woken: fake.armings.map(({ conversationId }) => conversationId),
        });
      }
      assert.deepStrictEqual(seen, [
        { handover: true, woken: [lead] },
        { handover: true, woken: [lead] },
      ]);
    }),
);

// witness: apps/server/src/zerops/draftMerged.ts | if (view.archived) return undefined; → if (view.archived && false) return undefined;
it.effect(
  "RH-MERGEDARCHIVED: A Draft whose conversation was archived since arms no wake and its merge is done with; breaks: an archived chat starts a turn for a Draft nobody follows any more",
  () =>
    Effect.gen(function* () {
      const fake = engineOf([handed(lead, 12)], [lead]);
      const observer = yield* makeDraftMerged({
        engine: fake.engine,
        mainBranches: onMain,
        state: Effect.succeed(stateOf([change(12, sha("c"))])),
        runs: Effect.succeed([]),
      });
      assert.isTrue(yield* observer.merged(12));
      assert.strictEqual(fake.armings.length, 0);
    }),
);

// witness: apps/server/src/zerops/draftMerged.ts | if (state !== null) return state; → if (state !== null || true) return state;
it.effect(
  "RH-MERGEDSILENT: A merge heard while HQ does not answer its state asks again after 10, 30 and 90 seconds, and once HQ stays silent is not done with, so HQ tells it again; breaks: a merge heard during an HQ blip never wakes the conversation",
  () =>
    Effect.gen(function* () {
      const fake = engineOf([handed(lead, 12)]);
      let asks = 0;
      let answersAt = 2;
      const observer = yield* makeDraftMerged({
        engine: fake.engine,
        mainBranches: onMain,
        state: Effect.sync(() => {
          asks += 1;
          return asks >= answersAt ? stateOf([change(12, sha("c"))]) : null;
        }),
        runs: Effect.succeed([main("apistage", sha("c"), "running")]),
      });
      const blip = yield* Effect.forkChild(observer.merged(12), { startImmediately: true });
      yield* TestClock.adjust("10 seconds");
      const afterBlip = yield* Fiber.join(blip);
      asks = 0;
      answersAt = 5;
      const silent = yield* Effect.forkChild(observer.merged(13), { startImmediately: true });
      yield* TestClock.adjust("130 seconds");
      assert.deepStrictEqual(
        {
          afterBlip,
          silent: yield* Fiber.join(silent),
          asks,
          armed: fake.armings.map(({ key }) => key),
        },
        { afterBlip: true, silent: false, asks: 4, armed: ["app/12"] },
      );
    }),
);

// witness: apps/server/src/zerops/draftMerged.logic.ts | draft.held?.includes(run.repo) → false
it("RH-MERGEDASKS: Only a running merge takes precedence over a service request on its main runs, including held repositories", () => {
  const draft = mergedDraftOf([change(12, sha("c"))], 12)!;
  const waiting = { ...main("api", sha("b"), "running"), awaits: ["cache"] };
  const failed = { ...main("api", sha("b"), "failed", "api", sha("c")), awaits: ["cache", "db"] };
  const held = followedMergesOf(draft, [{ name: "api", mainHead: sha("c"), stageHead: sha("b") }]);
  const draftRun = { ...preview("draft", "api"), awaits: ["db"] };
  assert.deepStrictEqual(parseZcpStatus({ version: 1, runs: [draftRun] })?.runs, [
    preview("draft", "api"),
  ]);
  const judge = (runs: HqRun[], subject = draft) =>
    mainPreviewVerdict(subject, new Map(), parseZcpStatus({ version: 1, runs })?.runs);
  assert.deepStrictEqual(judge([waiting, failed]), { kind: "asks", services: ["cache", "db"] });
  assert.strictEqual(judge([failed]).kind, "asks");
  assert.strictEqual(judge([waiting], held).kind, "asks");
  assert.strictEqual(judge([{ ...waiting, commit: sha("c") }]).kind, "runs");
  assert.strictEqual(judge([{ ...waiting, repo: "other" }, draftRun]).kind, "waiting");
});

// witness: apps/server/src/zerops/draftMerged.logic.ts | under Needs you → in Settings
it("RH-MERGEDASKWORDS: The merge note leaves service creation to the person under Needs you and rules out repairs", () => {
  const draft = mergedDraftOf([change(12, sha("c"))], 12)!;
  const note = settledNote(draft, { kind: "asks", services: ["cache", "db"] }) ?? "";
  for (const phrase of [
    "merged",
    "change itself is done",
    "previous version",
    "cache and db",
    "under Needs you",
    "Do not create",
    "or repair anything",
  ])
    assert.include(note, phrase);
});

// witness: apps/server/src/zerops/draftMerged.ts | dueAt: HELD_FOR_SEND → dueAt: MAIN_PREVIEW_BOUND_MS
it.effect(
  "RH-MERGEDASKBOUND: A permission request replaces the repair deadline even when it arrives after the merge",
  () =>
    Effect.gen(function* () {
      const fake = engineOf([handed(lead, 12)]);
      let runs: HqRun[] = [main("api", sha("b"), "running")];
      const observer = yield* makeDraftMerged({
        engine: fake.engine,
        mainBranches: onMain,
        state: Effect.succeed(stateOf([change(12, sha("c"))])),
        runs: Effect.sync(() => runs),
      });
      yield* observer.merged(12);
      runs = [{ ...runs[0]!, awaits: ["cache"] }];
      yield* observer.runsChanged;
      yield* TestClock.adjust("2 days");
      yield* observer.runsChanged;
      const active = [...new Map(fake.armings.map((a) => [a.key, a])).values()];
      assert.deepStrictEqual(
        active.filter((a) => a.dueAt <= 2 * 86400000).map((a) => a.text.includes("Needs you")),
        [true],
      );
      assert.strictEqual(fake.armings.filter((a) => a.dueAt === 0).length, 1);
    }),
);

// witness: apps/server/src/zerops/draftMerged.ts | if (held) yield* bounded(entry.draft); → if (held) void bounded;
// witness: apps/server/src/zerops/draftMerged.ts | if (held && !runs.some( → if (!held && !runs.some(
it.effect(
  "RH-MERGEDASKANSWERED: Once the person allowed the service, the merge has its bound again, also after a restart that no longer finds the Draft in HQ; breaks: a merge whose permission ended waits for a word that never comes",
  () =>
    Effect.gen(function* () {
      for (const listed of [true, false]) {
        const fake = engineOf([handed(lead, 12)]);
        let changes = [change(12, sha("c"))];
        let runs: HqRun[] = [{ ...main("api", sha("b"), "running"), awaits: ["cache"] }];
        const make = makeDraftMerged({
          engine: fake.engine,
          mainBranches: onMain,
          state: Effect.sync(() => stateOf(changes)),
          runs: Effect.sync(() => runs),
        });
        let observer = yield* make;
        yield* observer.merged(12);
        if (!listed) {
          changes = [change(13, sha("d"))];
          observer = yield* make;
        }
        yield* observer.runsChanged;
        const before = fake.armings.length;
        // A later merge's build fails: never this merge's own word.
        runs = [main("api", sha("b"), "failed", "api", sha("d"))];
        yield* observer.runsChanged;
        yield* observer.runsChanged;
        const after = fake.armings.slice(before);
        assert.deepStrictEqual(
          after.map((a) => a.dueAt),
          [MAIN_PREVIEW_BOUND_MS],
        );
        assert.include(after[0]!.text, "within 30 minutes");
        assert.isTrue(after[0]!.text.startsWith(listed ? '#12 "' : "#12 merged"));
      }
    }),
);

// witness: apps/server/src/zerops/draftMerged.ts | if (kept === "settled") continue; → if (kept === "settled" || wake.dueAt === HELD_FOR_SEND) continue;
it.effect(
  "RH-MERGEDASKEND: After the permission note fires, the conversation hears the build result even across a restart",
  () =>
    Effect.gen(function* () {
      for (const end of ["running", "failed"] as const) {
        const fake = engineOf([handed(lead, 12)]);
        let runs: HqRun[] = [{ ...main("api", sha("b"), "running"), awaits: ["cache"] }];
        const make = makeDraftMerged({
          engine: fake.engine,
          mainBranches: onMain,
          state: Effect.succeed(stateOf([change(12, sha("c"))])),
          runs: Effect.sync(() => runs),
        });
        const observer = yield* make;
        yield* observer.merged(12);
        const ask = fake.armings.find((a) => a.dueAt === 0);
        assert.include(ask?.text ?? "", "Needs you");
        fake.fire(ask!.key);
        const next = end === "failed" ? yield* make : observer;
        yield* next.runsChanged;
        runs = [main("api", sha("c"), "building")];
        yield* next.runsChanged;
        runs = [
          end === "running"
            ? main("api", sha("c"), end)
            : main("api", sha("b"), end, "api", sha("c")),
        ];
        yield* next.runsChanged;
        yield* next.runsChanged;
        assert.deepStrictEqual(
          fake.armings.filter((a) => a.dueAt === 0).map((a) => a.text.includes("Needs you")),
          [true, false],
        );
        assert.include(
          fake.armings.at(-1)!.text,
          end === "running" ? "now runs it" : "failed to build it",
        );
      }
    }),
);
