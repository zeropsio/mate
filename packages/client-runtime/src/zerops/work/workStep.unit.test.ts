import { HqEnvironmentId } from "@t3tools/contracts";
import type { HqChange } from "@t3tools/shared/hqChanges";
import { HqWorkVerdict, type HqWork, type HqWorkAsk } from "@t3tools/shared/hqWork";
import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";

import { acceptingPreviewBuild } from "../__fixtures__/acceptingPreviewBuild.ts";
import {
  cutoverPreviewBuild,
  overviewStandingLiterals,
  standingLiterals,
} from "../standingLiterals.ts";
import {
  changeWorkStep,
  workNeedWord,
  workStep,
  type WorkStepApp,
  type WorkStepRow,
} from "./workStep.ts";

const reader = {
  mateName: "Wren",
  userId: "dana",
  person: (id: string) => (id === "ada" ? "Ada" : undefined),
  canRecover: true,
  mayAskMate: true,
};
const at = "2026-12-03T08:00:00Z";
const ask = (kind: HqWorkAsk["kind"]) => ({ kind, since: at });
const ref = { repo: "web", number: 25 };
const task = { task: "task-1", change: null, mine: true, mate: "wren", state: "making" } as const;
const draft = {
  ...overviewStandingLiterals.author[0]!,
  revision: { head: acceptingPreviewBuild.head, text: "draft", state: "ready" },
} satisfies HqChange;
const accepted = overviewStandingLiterals.author[1]!;
const change = { change: ref, mine: true, mate: "wren", state: "checked" } as const;
const ready = { ...draft, ...standingLiterals.readyAcceptFirst };
const mergeable = { ...accepted, ...standingLiterals.mergeableAuthor };
const merged = { ...change, state: "merged" } as const;
const live = { ...change, state: "live", liveTag: "v1.2.0" } as const;
const place = HqEnvironmentId.make("stage");
const address = { host: "postcards.example", url: "https://postcards.example" };
const carried = { stage: true, release: "carried", reason: null, liveIn: null } as const;
const included = { ...merged, stands: carried };
const outside = {
  ...carried,
  stage: false,
  release: "not-carried",
  reason: "outside-candidate",
} as const;

const release = {
  candidate: "candidate",
  carries: ["c:web:25"],
  gate: "open",
  reason: null,
  tag: "v1.3.0",
  inFlight: null,
  outside: 0,
} satisfies HqWork["release"];
const previous = { tag: "v1.2.0", at };
const releaseApp = {
  answer: { release, live: previous },
  releaseAction: "release",
} satisfies WorkStepApp;
const setupApp = {
  answer: { release: { ...release, gate: "closed", reason: "first-setup" }, live: null },
  releaseAction: "put-live",
} satisfies WorkStepApp;
const activeApp = {
  answer: {
    release: { ...release, gate: "closed", reason: "in-flight", inFlight: release.tag },
    live: previous,
  },
  releaseRun: { tag: release.tag, mine: true, step: 1 },
} satisfies WorkStepApp;
const stalledApp = {
  ...releaseApp,
  releaseRun: { tag: release.tag, mine: true, failure: "Missing variable" },
} satisfies WorkStepApp;

type Expected = {
  readonly cell: ReturnType<typeof workStep>["cell"];
  readonly composer?: ReturnType<typeof workStep>["composer"];
  readonly primary?: string | null;
  readonly secondary?: string | null;
  readonly menu?: ReadonlyArray<string>;
  readonly tone?: ReturnType<typeof workStep>["tone"];
  readonly waits?: boolean;
  readonly hint?: boolean;
  readonly explains?: string;
};

function check(row: WorkStepRow, expected: Expected, app: WorkStepApp = {}) {
  const step = workStep({ standing: row.detail?.standing, ...row }, app, reader);
  const { primary = null, secondary = null, menu = [], explains, ...standing } = expected;
  expect(step).toMatchObject(standing);
  expect({
    primary: step.primary?.id ?? null,
    secondary: step.secondary?.id ?? null,
    menu: step.menu.map(({ id }) => id),
  }).toEqual({ primary, secondary, menu });
  if (explains !== undefined) expect(step.explain).toContain(explains);
}

// witness: packages/client-runtime/src/zerops/work/workStep.ts | if (state === "unknown") → if (state === "unknown" && detail === undefined)
it("WSA89: Unknown Work carries no presses even when an older Ready read still has offers", () => {
  check({ ...change, state: "unknown", detail: ready }, { cell: "unknown", waits: false });
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("T1", → return cell("T2",
it("WSA3: T1 keeps a queued assignment in its Mate’s composer", () => {
  check(
    { ...task, state: "notStarted", taskStanding: { offers: ["remove"], position: 2 } },
    { cell: "T1", composer: "row", primary: null, menu: ["remove"] },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | "T2b" : "T2" → "T2b" : "T2b"
it("WSA4: T2 offers Take to a reader with an eligible Mate", () => {
  check(
    {
      ...task,
      state: "notStarted",
      mate: null,
      taskStanding: { offers: ["take"], takeInto: "Wren" },
    },
    { cell: "T2", primary: "take", composer: "none" },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | "T2b" : "T2" → "T2" : "T2"
it("WSA5: T2b offers Add a Mate when its reader can create one", () => {
  check(
    {
      ...task,
      state: "notStarted",
      mate: null,
      taskStanding: { offers: ["add-mate"], takeInto: null },
    },
    { cell: "T2b", primary: "add-mate", composer: "none" },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("T4", → return cell("D1",
it("WSA7: T4 keeps work being made in the holder’s composer", () => {
  check(task, { cell: "T4", composer: "row", primary: null, waits: false });
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("T5", → return cell("T4",
it("WSA8: T5 keeps an unanswered question in the reader’s composer", () => {
  check(
    { ...task, ask: ask("answer"), taskStanding: { offers: ["answer"] } },
    { cell: "T5", primary: "answer", composer: "row", waits: true },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | "T6", → "T5",
it("WSA9: T6 opens a task this work needs when that task broke", () => {
  check(
    {
      ...task,
      ask: ask("broken-need"),
      taskStanding: { offers: ["open-need"], need: { title: "Shipping rates", ended: true } },
    },
    { cell: "T6", primary: "open-need", waits: true, explains: "Shipping rates" },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | "T7", → "D6",
it("WSA10: T7 takes precedence over a Draft when its task failed", () => {
  check(
    { ...task, change: ref, detail: draft, ask: ask("retry"), failed: ["task"] },
    { cell: "T7", primary: "recover", waits: true, tone: "failed" },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | "T8", → "T4",
it("WSA11: T8 gives a colleague no presses for someone else’s work", () => {
  check(
    { ...task, mine: false, holderIsMine: false, taskStanding: { offers: ["stop"] } },
    { cell: "T8", composer: "none", primary: null, menu: [] },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | "T9", → "T4",
it("WSA12: T9 provides links to the works that occupy its slots", () => {
  check(
    {
      ...task,
      taskStanding: {
        offers: [],
        slot: {
          repo: "web",
          open: [{ id: "occupied", label: "Spacing", action: { kind: "open", url: address.url } }],
        },
      },
    },
    { cell: "T9", primary: null, menu: ["occupied"] },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return watcher || (row.holderIsMine === false && !own && ask === undefined) → return watcher || (row.holderIsMine !== true && ask === undefined)
it("WSA13: D1 offers no Accept before the Mate hands over the change", () => {
  check(
    { ...change, state: "making", detail: { ...draft, ...standingLiterals.working } },
    { cell: "D1", menu: ["drop"], composer: "row" },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | }).writes.map(writingPress); → }).writes.filter(({ write }) => write.kind !== "accept-revision" || (!revising && !row.busy?.includes("preview"))).map(writingPress);
it("WSA81: HQ's Accept offers stay available during Preview and while a revision is in progress", () => {
  const stale = {
    ...change,
    state: "making",
    ask: null,
    detail: ready,
    standing: ready.standing,
  } as const;
  const step = workStep(stale, {}, reader);
  expect(step).toMatchObject({ cell: "D1", composer: "row", waits: false });
  expect(step.primary).toBeUndefined();
  expect(step.secondary).toBeUndefined();
  const checking = workStep({ ...stale, ask: ask("accept"), busy: ["preview"] }, {}, reader);
  expect(checking.cell).toBe("C1");
  expect({
    revising: step.menu.map(({ id }) => id),
    checking: checking.menu.map(({ id }) => id),
  }).toEqual({
    revising: ["accept", "accept-merge", "drop"],
    checking: ["accept", "accept-merge", "drop"],
  });
  check(
    {
      ...change,
      state: "making",
      ask: ask("accept"),
      detail: { ...ready, ...standingLiterals.newerWorkAuthor },
    },
    { cell: "D3", composer: "row", waits: true, primary: "accept", menu: ["drop"] },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | ? "D2" → ? "D3"
it("WSA14: D2 keeps first Ready in the same Accept flow", () => {
  check(
    { ...change, state: "making", detail: ready },
    { cell: "D2", primary: "accept", secondary: "accept-merge", menu: ["drop"] },
    { draftModeHint: true },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | : "D3"; → : "D4";
it("WSA15: D3 keeps Accept first when HQ offers a separate merge", () => {
  check(
    { ...change, state: "making", detail: ready },
    { cell: "D3", primary: "accept", secondary: "accept-merge", menu: ["drop"] },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | ? "D4" → ? "D3"
it("WSA16: D4 puts the combined Accept and merge first when HQ does", () => {
  check(
    { ...change, state: "making", detail: { ...draft, ...standingLiterals.readyMergeFirst } },
    { cell: "D4", primary: "accept-merge", secondary: "accept", menu: ["drop"] },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | ? "D5" → ? "D3"
it("WSA17: D5 leaves the later merge to a reader who may merge", () => {
  check(
    { ...change, state: "making", detail: { ...draft, ...standingLiterals.ready } },
    { cell: "D5", primary: "accept", menu: ["drop"] },
    { automaticMergeWithheld: true },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | ? "D8" : "D6" → ? "D8" : "D8"
it("WSA18: D6 keeps repeating a failed check in the menu beside recovery", () => {
  check(
    {
      ...change,
      state: "making",
      detail: { ...draft, ...standingLiterals.failed },
      ask: ask("fix"),
      failed: ["preview"],
    },
    { cell: "D6", primary: "recover", menu: ["accept", "drop"], waits: true },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | "D7", → "D6",
it("WSA19: D7 offers the person Accept and lets the rule try again separately", () => {
  check(
    {
      ...change,
      state: "making",
      detail: { ...draft, ...standingLiterals.ruleStoppedWithResume },
      ask: ask("try-again"),
    },
    { cell: "D7", primary: "accept", secondary: "try-again", menu: ["drop"], waits: true },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("D8", → return cell("D6",
it("WSA20: D8 keeps a Draft blocked by its base out of the acceptance flow", () => {
  check(
    {
      ...change,
      state: "making",
      detail: { ...draft, ...standingLiterals.blockedBaseNotAccepted },
    },
    { cell: "D8", primary: null, tone: "failed", menu: ["drop"] },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | if (watcher || (!own && ask === undefined && writes.length === 0)) { → if (watcher || (!own && ask !== undefined && writes.length === 0)) {
it("WSA21: D9 shows a colleague’s Ready work without offering its writes", () => {
  check(
    {
      ...change,
      mine: false,
      holderIsMine: false,
      detail: { ...draft, ...standingLiterals.ready, may: [], asks: false },
    },
    { cell: "D9", primary: null, composer: "none", waits: false },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("D10", → return cell("D1",
it("WSA22: D10 keeps Accept away while a newer version is being made", () => {
  check(
    { ...change, state: "making", detail: { ...accepted, ...standingLiterals.newerWorkReader } },
    { cell: "D10", primary: null, waits: false },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | automatic ? "C2" : "C1" → automatic ? "C2" : "C2"
it("WSA23: C1 keeps Stop separate while the accepted version is checking", () => {
  check(
    {
      ...change,
      detail: {
        ...draft,
        ...standingLiterals.acceptingBuilding,
        previewBuild: acceptingPreviewBuild,
      },
      busy: ["preview"],
    },
    { cell: "C1", tone: "busy", secondary: "stop", menu: ["drop"], waits: false },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | automatic ? "C2" : "C1" → automatic ? "C1" : "C1"
it("WSA24: C2 distinguishes a running combined Accept and merge", () => {
  check(
    {
      ...change,
      detail: {
        ...draft,
        ...standingLiterals.acceptingThenMerges,
        previewBuild: acceptingPreviewBuild,
      },
      busy: ["preview"],
    },
    { cell: "C2", tone: "busy", secondary: "stop", menu: ["drop"], waits: false },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | app.draftModeHint === true && → app.draftModeHint !== undefined &&
it("WSA25: Only the first Checked work with the reader's Merge offer opens the mode step", () => {
  const draftModeHint = { draftModeHint: true };
  const first = { ...change, detail: mergeable, ask: ask("merge") };
  check(
    first,
    { cell: "C3", primary: "merge", menu: ["drop"], hint: true, composer: "row" },
    draftModeHint,
  );
  const batchRow = { ...change, standing: mergeable.standing, ask: ask("merge") };
  expect(workStep(batchRow, draftModeHint, reader)).toMatchObject({ cell: "C3", hint: true });
  expect(workStep(first, { draftModeHint: false }, reader).hint).toBeUndefined();
  expect(workStep({ ...first, mine: false }, draftModeHint, reader).hint).toBeUndefined();
  expect(workStep({ ...first, detail: undefined }, draftModeHint, reader).hint).toBeUndefined();
  expect(
    workStep({ ...change, state: "making", detail: ready }, draftModeHint, reader).hint,
  ).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | { ...writesWith(undefined, write("take-back")), composer: "receipt" }, → { ...writesWith(undefined, undefined), composer: "receipt" },
it("WSA26: C4 keeps the already recorded merger and the take-back offer", () => {
  check(
    {
      ...change,
      detail: {
        ...accepted,
        ...standingLiterals.mergeableAuthorHasAsked,
        asked: { userId: "ada", at },
      },
      askedOf: "ada",
    },
    {
      cell: "C4",
      composer: "receipt",
      primary: null,
      secondary: "take-back",
      menu: ["drop"],
      explains: "Ada",
    },
    { name: "Postcards" },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("C4b", → return cell("C4",
it("WSA27: C4b offers each named merger through its own pinned write", () => {
  check(
    {
      ...change,
      detail: {
        ...accepted,
        ...standingLiterals.mergeableAuthorMayAsk,
        mergeCandidates: ["ada", "sam"],
      },
    },
    { cell: "C4b", primary: "ask:ada", menu: ["ask:sam", "drop"] },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("C5", → return cell("C3",
it("WSA28: C5 puts Merge on the reader’s turn when they were asked", () => {
  check(
    { ...change, detail: mergeable, ask: ask("merge"), acceptedByName: "Ada", askedOf: "dana" },
    { cell: "C5", primary: "merge", menu: ["drop"], waits: true },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | "C6", → "C6b",
it("WSA29: C6 keeps a GitHub check wait separate from a reader ask", () => {
  check(
    { ...change, detail: { ...accepted, ...standingLiterals.mergeWaitsChecks } },
    { cell: "C6", menu: ["not-now", "drop"], tone: "busy", waits: false },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | "C6b", → "C6",
it("WSA30: C6b opens the PR when an approving GitHub review is needed", () => {
  check(
    {
      ...change,
      detail: {
        ...accepted,
        ...standingLiterals.mergeWaitsReview,
        pullRequest: { number: 11, url: address.url, state: "open" },
      },
    },
    { cell: "C6b", primary: "open-pr", tone: "quiet" },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | "C6c", → "C6",
it("WSA31: C6c opens the recorded base while it must merge first", () => {
  check(
    {
      ...change,
      detail: {
        ...accepted,
        ...standingLiterals.mergeWaitsBase,
        next: { move: "wait-base", who: null, on: { repo: "web", number: 4 } },
      },
    },
    { cell: "C6c", primary: "open-base" },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("C7", → return cell("C11",
it("WSA32: C7 lets the reader distinguish sending from merging", () => {
  check(
    { ...change, detail: { ...accepted, ...standingLiterals.sendingBehind } },
    { cell: "C7", menu: ["drop"], tone: "busy" },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | "C8", → "C3",
it("WSA33: C8 offers bringing in main when HQ reports a conflict", () => {
  check(
    {
      ...change,
      detail: { ...accepted, ...standingLiterals.conflictAuthor },
      ask: ask("ask-mate"),
    },
    { cell: "C8", primary: "ask-mate", menu: ["drop"], waits: true },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | const mate = (row.holder?.kind === "person" ? undefined : row.holderName) ?? reader.mateName; → const mate = row.holderName ?? reader.mateName;
it("WSA82: A work a person holds names its Mate, never that person, in the Mate's moves: a conflict offers asking the Mate to bring main in by the Mate's name; breaks: the press reads \"Ask Ales to merge main into it\" though it asks the Mate", () => {
  const step = workStep(
    {
      ...change,
      holder: { kind: "person", id: "dana" },
      holderName: "Dana",
      detail: { ...accepted, ...standingLiterals.conflictAuthor },
      ask: ask("ask-mate"),
    },
    {},
    reader,
  );
  expect(step.primary?.label).toContain(reader.mateName);
  expect(step.primary?.label).not.toContain("Dana");
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | "C9", → "C8",
it("WSA34: C9 keeps a refused merge eligible for Merge only when offered", () => {
  check(
    { ...change, detail: { ...accepted, ...standingLiterals.notMergedRefusedMerger } },
    { cell: "C9", primary: "merge", menu: ["drop"], tone: "failed" },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("C10", → return cell("D6",
it("WSA35: C10 gives recovery the primary and keeps a repeat in the menu", () => {
  check(
    {
      ...change,
      detail: { ...accepted, ...standingLiterals.rebuildFailedAuthor },
      ask: ask("fix"),
    },
    { cell: "C10", primary: "recover", menu: ["rebuild", "drop"], waits: true },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("C10-unavailable", → return cell("C10",
it("WSA36: C10-unavailable promotes the pinned rebuild when the build service did not answer", () => {
  check(
    {
      ...change,
      detail: {
        ...accepted,
        ...standingLiterals.rebuildFailedAuthor,
        previewBuild: { ...cutoverPreviewBuild, reason: "a stage did not answer" },
      },
      ask: ask("rebuild"),
    },
    { cell: "C10-unavailable", primary: "rebuild", menu: ["drop"] },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("C11"); → return cell("C1");
it("WSA37: C11 keeps a merge already running free of a second Merge press", () => {
  check(
    { ...change, detail: { ...accepted, ...standingLiterals.mergingClaimed } },
    { cell: "C11", tone: "busy", primary: null, waits: false },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | "C12", → "C3",
it("WSA38: C12 keeps a receipt for work dropped on GitHub", () => {
  check(
    {
      ...change,
      state: "ended",
      title: "Refresh app search",
      detail: { ...accepted, ...standingLiterals.droppedOnGitHub, state: "closed" },
      ask: null,
    },
    { cell: "C12", composer: "receipt", primary: null, menu: ["ask-mate-work"], waits: false },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | "C13", → "C3",
it("WSA39: C13 offers Reconnect only on the owning reader’s ask", () => {
  check({ ...change, ask: ask("reconnect") }, { cell: "C13", primary: "reconnect", waits: true });
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("M1", → return cell("M3",
it("WSA40: M1 keeps a Stage build on its work while that build is running", () => {
  check(
    { ...merged, busy: ["stage"], stage: { kind: "building", place } },
    { cell: "M1", primary: null, tone: "busy", composer: "row" },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | "M1g", → "M1",
it("WSA41: M1g uses Stage’s Git verdict for this work while its push is incomplete", () => {
  check(
    {
      ...merged,
      detail: { ...accepted, repo: ref.repo, mergedSha: acceptingPreviewBuild.head },
      stage: {
        kind: "git",
        place,
        branch: "staging",
        pushes: [
          {
            id: "push",
            kind: "push",
            service: "web",
            sha: acceptingPreviewBuild.head,
            state: "queued",
            cause: "merge",
            ref: "staging",
            reason: null,
            appVersionId: null,
            processId: null,
            requestedBy: null,
            at,
            endedAt: null,
            supersededBy: null,
          },
        ],
        complete: false,
      },
    },
    { cell: "M1g", tone: "busy", composer: "row" },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | "M2", → "M14",
it("WSA42: M2 keeps Stage recovery on the merge whose build failed", () => {
  check(
    { ...merged, failed: ["stage"], ask: ask("fix") },
    { cell: "M2", primary: "recover", tone: "failed", waits: true },
  );
});

const mergedVerdict = (fields: object) =>
  Schema.decodeUnknownSync(HqWorkVerdict)({
    key: "c:web:25",
    title: "Postcards",
    state: "merged",
    stands: null,
    mine: true,
    ...fields,
  });

// witness: packages/shared/src/hqWorkVerdict.ts | failed: Schema.optionalKey(HqWorkFailures), → failures: Schema.optionalKey(HqWorkFailures),
it("WSA157: A merged change whose own Work record says its Stage deploy failed reads M2 with its Fix press; breaks: the chat card, sheet, Board and Overview read plain Merged with no way to fix Stage", () => {
  const work = mergedVerdict({ ask: ask("fix"), busy: [], failed: ["stage"] });
  const step = changeWorkStep({ ...ref, state: "merged", work }, {}, reader);
  expect({ cell: step.cell, primary: step.primary?.id, tone: step.tone }).toEqual({
    cell: "M2",
    primary: "recover",
    tone: "failed",
  });
});

// witness: packages/shared/src/hqWorkVerdict.ts | busy: Schema.optionalKey(HqWorkActivity), → running: Schema.optionalKey(HqWorkActivity),
it("WSA158: A merged change whose own Work record says Stage deploys it reads M1; breaks: the chat card, sheet, Board and Overview read plain Merged while Stage deploys", () => {
  const work = mergedVerdict({ ask: null, busy: ["stage"], failed: [] });
  const step = changeWorkStep({ ...ref, state: "merged", work }, {}, reader);
  expect({ cell: step.cell, tone: step.tone }).toEqual({ cell: "M1", tone: "busy" });
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | stands?.stage === true ? "M3" : "M4" → stands?.stage === false ? "M3" : "M4"
it("WSA43: M3 folds a work proved on Stage into its carried release", () => {
  check(
    {
      ...included,
      stageAddress: address,
      stage: {
        kind: "ahead",
        place,
        count: 1,
        liveTag: previous.tag,
        first: false,
        together: true,
      },
    },
    { cell: "M3", primary: "try-stage", menu: ["release"], composer: "fold:candidate" },
    releaseApp,
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | stands?.stage === true ? "M3" : "M4" → stands?.stage === true ? "M3" : "M3"
it("WSA44: M4 offers release on carried work without a Stage run", () => {
  check(
    { ...included, stands: { ...carried, stage: false } },
    { cell: "M4", primary: "release", composer: "fold:candidate" },
    releaseApp,
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | "M5", → "M4",
it("WSA45: M5 keeps the carried receipt readable and gives a non-releaser Board", () => {
  check(
    included,
    { cell: "M5", primary: null, composer: "receipt", menu: ["board"], explains: "Postcards" },
    { ...releaseApp, mayRelease: false, releaseAction: undefined, name: "Postcards" },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("M6", → return cell("M15",
it("WSA46: M6 keeps the release press out while membership is pending", () => {
  check(
    { ...merged, stands: { ...carried, release: "pending" } },
    { cell: "M6", primary: null, composer: "none" },
    releaseApp,
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("M7", → return cell("M6",
it("WSA47: M7 keeps a receipt for a work outside the selected release", () => {
  check(
    { ...merged, stands: outside },
    { cell: "M7", primary: null, composer: "receipt" },
    releaseApp,
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("M8", → return cell("M4",
it("WSA48: M8 opens the put-live sheet for work carried in the first release", () => {
  check(included, { cell: "M8", primary: "put-live", composer: "fold:candidate" }, setupApp);
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("M9", → return cell("M8",
it("WSA49: M9 keeps first Production setup away from a reader without the offer", () => {
  check(
    included,
    { cell: "M9", primary: null, composer: "receipt" },
    { ...setupApp, mayRelease: false, releaseAction: undefined },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | "M10", → "M7",
it("WSA50: M10 points to Places when Production is managed elsewhere", () => {
  check(
    { ...merged, stands: { ...outside, reason: "outside-production" } },
    { cell: "M10", primary: null, menu: ["places"], composer: "receipt" },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | app.gitProductionBranch !== undefined ? "M11" → app.gitProductionBranch === undefined ? "M11"
it("WSA51: M11 describes the production branch when its carried release pushes to Git", () => {
  check(
    included,
    { cell: "M11", primary: "release", explains: "production" },
    { ...releaseApp, gitProductionBranch: "production" },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | active?.mine === true || settingUp ? "M12" : "M13" → settingUp ? "M12" : "M13"
it("WSA52: M12 keeps the release run in the initiator’s composer", () => {
  check(
    included,
    { cell: "M12", composer: "fold:candidate", tone: "busy", primary: null },
    activeApp,
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | active?.mine === true || settingUp ? "M12" : "M13" → active?.mine === true || settingUp ? "M12" : "M12"
it("WSA53: M13 keeps a receipt while someone else runs a carried release", () => {
  check(
    included,
    { cell: "M13", composer: "receipt", tone: "busy", primary: null },
    { ...activeApp, releaseRun: { tag: release.tag, mine: false, actor: "Ada" } },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | ? "M2+M14" : "M14" → ? "M2+M14" : "M2"
it("WSA54: M14 leaves Release again in the menu after the reader’s release failed", () => {
  check(
    { ...included, failed: ["release"], ask: ask("fix") },
    { cell: "M14", primary: "recover", menu: ["release"], tone: "failed" },
    stalledApp,
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("M14b", → return cell("M14",
it("WSA55: M14b does not ask a reader to recover someone else’s release", () => {
  check(
    { ...included, failed: ["release"] },
    { cell: "M14b", primary: null, composer: "none" },
    { ...stalledApp, releaseRun: { ...stalledApp.releaseRun, mine: false } },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | ? "M2+M14" : "M14" → ? "M14" : "M14"
it("WSA56: M2+M14 uses a single recovery for both failures on the same work", () => {
  check(
    { ...included, failed: ["stage", "release"], ask: ask("fix") },
    { cell: "M2+M14", primary: "recover", menu: ["release"], tone: "failed" },
    stalledApp,
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("M15", → return cell("M6",
it("WSA57: M15 keeps a receipt while Git evidence holds a release closed", () => {
  check(
    { ...merged, stands: null },
    { cell: "M15", primary: null, composer: "receipt" },
    {
      answer: { release: { ...release, gate: "closed", reason: "git-unsettled" }, live: previous },
    },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("M16", → return cell("M6",
it("WSA58: M16 keeps unknown Production history away from the release offer", () => {
  check(
    { ...merged, stands: { ...carried, release: "pending", reason: "history-unknown" } },
    { cell: "M16", primary: null, composer: "receipt" },
    releaseApp,
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | "M17", → "M8",
it("WSA59: M17 does not fold work outside the first release into Put it live", () => {
  check({ ...merged, stands: outside }, { cell: "M17", primary: null, composer: "none" }, setupApp);
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("M18", → return cell("M7",
it("WSA60: M18 does not offer release on contradictory membership", () => {
  check(
    { ...merged, stands: outside },
    { cell: "M18", primary: null, composer: "none" },
    { answer: { release: { ...release, gate: "closed", reason: "nothing-new" }, live: previous } },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("M19", → return cell("M7",
it("WSA61: M19 does not keep work in the composer when nothing is selectable", () => {
  check(
    { ...merged, stands: { ...outside, reason: "no-candidate" } },
    { cell: "M19", primary: null, composer: "none" },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | earlier ? "L2" : "L1" → earlier ? "L2" : "L2"
it("WSA62: L1 makes the production address available for the latest landing", () => {
  check(
    { ...live, liveAddress: address },
    { cell: "L1", primary: "open-live", composer: "receipt" },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | earlier ? "L2" : "L1" → earlier ? "L1" : "L1"
it("WSA63: L2 keeps the earlier landing separate from the current production tag", () => {
  check(
    { ...live, stands: { ...carried, liveIn: "v1.3.0" }, liveAddress: address },
    { cell: "L2", primary: "open-live", composer: "none" },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | "L3", → "L1",
it("WSA64: L3 sends the reader to Places for an untracked production deploy", () => {
  check(
    { ...live, liveTag: undefined, stands: { ...outside, reason: "outside-production" } },
    { cell: "L3", primary: "places", composer: "none" },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | "L4", → "T7",
it("WSA65: L4 keeps a later failed task eligible for retry without changing its landing", () => {
  check(
    { ...live, ask: ask("retry"), failed: ["task"] },
    { cell: "L4", primary: "recover", waits: true, composer: "row" },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | "L5", → "L1",
it("WSA66: L5 offers domain setup at the end of the first live run", () => {
  check(
    { ...live, liveAddress: address },
    { cell: "L5", primary: "domain", secondary: "keep-address", composer: "receipt" },
    { domain: { lacksOwnDomain: true, manageAddresses: true, runEnded: true, face: undefined } },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | ask?.kind !== "fix" → ask?.kind !== "accept"
it("WSA67: HQ fix makes an attributed failure recoverable for its reader", () => {
  check(
    { ...merged, failed: ["stage"], ask: ask("fix") },
    { cell: "M2", primary: "recover", waits: true },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | ask?.kind !== "retry" → ask?.kind !== "fix"
it("WSA68: HQ retry keeps a task distinct from a change’s failed Preview", () => {
  check(
    { ...task, ask: ask("retry"), failed: ["task", "preview"] },
    { cell: "T7", primary: "recover" },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | ask === "answer" || → false ||
it("WSA69: HQ answer puts a question ahead of standing for its linked change", () => {
  check({ ...change, detail: mergeable, ask: ask("answer") }, { cell: "T5", waits: true });
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | if (ask === "broken-need" || task?.need !== undefined) → if (task?.need !== undefined)
it("WSA70: HQ broken-need keeps a dependency failure distinct from a Mate question", () => {
  check({ ...task, ask: ask("broken-need") }, { cell: "T6", waits: true });
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | ask === "accept" || → false ||
it("WSA71: HQ accept makes the ready work wait for the person", () => {
  check({ ...change, state: "making", ask: ask("accept") }, { cell: "D3", waits: true });
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | ask === "accept-merge" || → false ||
it("WSA72: HQ accept-merge stands as a Ready decision before its detail arrives", () => {
  check({ ...change, state: "making", ask: ask("accept-merge") }, { cell: "D3", waits: true });
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | merge !== undefined || ask === "merge" || → merge !== undefined ||
it("WSA73: HQ merge waits for the reader when the accepted detail has not arrived", () => {
  check(
    { ...change, ask: ask("merge") },
    { cell: "C3", waits: true, explains: "the next release can take it live" },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | ask === "ask-mate" || change?.kind === "conflict" → change?.kind === "conflict"
it("WSA74: HQ ask-mate reads clashes with main and your turn before detail arrives", () => {
  expect(workStep({ ...change, ask: ask("ask-mate") }, {}, reader).word).toBe(
    "clashes with main · your turn",
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | draft?.kind === "failed" || failed.includes("preview") → draft?.kind === "failed" || (ask !== "review" && failed.includes("preview"))
it("WSA75: HQ review keeps a failed Draft actionable with its reader’s ask", () => {
  check(
    { ...change, state: "making", ask: ask("review"), failed: ["preview"] },
    { cell: "D6", waits: true, primary: null },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | draft?.kind === "rule-stopped" || ask === "try-again" → draft?.kind === "rule-stopped"
it("WSA76: HQ try-again shows the stopped rule while a full detail is still arriving", () => {
  check({ ...change, state: "making", ask: ask("try-again") }, { cell: "D7", waits: true });
});

// witness: packages/client-runtime/src/zerops/work/changeReviewOffers.ts | .filter((action) => action.press !== "review") → .filter((action) => action.press !== "review" && action.press !== "rebuild")
it("WSA77: HQ rebuild keeps the admitted rebuild write pinned to its accepted version", () => {
  const detail = { ...accepted, ...standingLiterals.rebuildFailedAuthor };
  expect(
    workStep({ ...change, detail, ask: ask("rebuild") }, {}, reader).primary?.action,
  ).toMatchObject({
    write: { kind: "rebuild-version", expectedVersion: detail.acceptedVersion!.number },
  });
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | const canReconnect = !watcher && ask === "reconnect"; → const canReconnect = !watcher && (ask === "reconnect" || change?.kind === "blocked");
it("WSA78: HQ reconnect leaves the right to reconnect with the admitted reader", () => {
  const detail = { ...accepted, ...standingLiterals.blockedGitHubDisconnected };
  check({ ...change, detail, ask: ask("reconnect") }, { cell: "C13", primary: "reconnect" });
  check(
    { ...change, detail, ask: null },
    { cell: "C13", primary: null, waits: false, explains: "organisation owner or admin" },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | carried && !watcher && app.releaseAction === "release" → !watcher && app.releaseAction === "release"
it("WSA79: R6 names release membership only after Merge and the membership answer", () => {
  const before = workStep({ ...change, detail: mergeable, ask: ask("merge") }, releaseApp, reader);
  expect(before.explain).not.toContain(release.tag);
  check({ ...merged, stands: null }, { cell: "M15", primary: null }, releaseApp);
  check(
    { ...included, stands: { ...carried, stage: false } },
    { cell: "M4", primary: "release", explains: release.tag },
    releaseApp,
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | decision.tone !== "busy" && → true &&
it("WSA80: An accepted run suppresses a lingering review ask while the check is busy", () => {
  const detail = {
    ...draft,
    ...standingLiterals.acceptingBuilding,
    previewBuild: acceptingPreviewBuild,
  };
  check(
    { ...change, detail, busy: ["preview"], ask: ask("review") },
    {
      cell: "C1",
      tone: "busy",
      waits: false,
      secondary: "stop",
      menu: ["drop"],
    },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts |     word: RECONNECT_GITHUB, →     word: NEED_WORDS.fix,
it("WSA146: Every Work ask's need word is said by the press that answers it on the work's own step; breaks: a change GitHub's lost connection holds reads Fix on the Board, in Needs you and in the pill while its press is Reconnect GitHub…", () => {
  const rebuildFailed = { ...accepted, ...standingLiterals.rebuildFailedAuthor };
  const asked = (kind: HqWorkAsk["kind"], row: WorkStepRow, press: string) => ({
    kind,
    row: { ...row, ask: ask(kind) },
    press,
  });
  for (const { kind, row, press } of [
    asked("fix", { ...change, detail: rebuildFailed }, "recover"),
    asked("retry", { ...task, change: ref, detail: draft, failed: ["task"] }, "recover"),
    asked("answer", { ...task, taskStanding: { offers: ["answer"] } }, "answer"),
    asked(
      "broken-need",
      {
        ...task,
        taskStanding: {
          offers: ["open-need", "drop-need"],
          need: { title: "Pot sizes", ended: true },
        },
      },
      "drop-need",
    ),
    asked("accept", { ...change, state: "making", detail: ready }, "accept"),
    asked(
      "accept-merge",
      { ...change, state: "making", detail: { ...draft, ...standingLiterals.readyMergeFirst } },
      "accept-merge",
    ),
    asked("review", { ...change, state: "making", detail: ready }, "accept"),
    asked("merge", { ...change, detail: mergeable }, "merge"),
    asked(
      "ask-mate",
      { ...change, detail: { ...accepted, ...standingLiterals.conflictAuthor } },
      "ask-mate",
    ),
    asked(
      "try-again",
      {
        ...change,
        state: "making",
        detail: { ...draft, ...standingLiterals.ruleStoppedWithResume },
      },
      "accept",
    ),
    asked("rebuild", { ...change, detail: rebuildFailed }, "rebuild"),
    asked(
      "reconnect",
      { ...change, detail: { ...accepted, ...standingLiterals.blockedGitHubDisconnected } },
      "reconnect",
    ),
  ]) {
    const step = workStep({ standing: row.detail?.standing, ...row }, {}, reader);
    const answer = [step.primary, step.secondary, ...step.menu].find((each) => each?.id === press);
    expect({
      kind,
      says: answer?.label.toLowerCase().includes(workNeedWord(kind).toLowerCase()),
    }).toEqual({
      kind,
      says: true,
    });
  }
});
