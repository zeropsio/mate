import { workHold } from "./workCard.ts";
import { pressRoute } from "./actPresses.ts";
import { HqEnvironmentId } from "@t3tools/contracts";
import {
  CLASHES_WITH_MAIN,
  HqDraftStanding,
  type HqChange,
  type HqChangeNext,
} from "@t3tools/shared/hqChanges";
import { HqWorkVerdict, type HqWorkAsk } from "@t3tools/shared/hqWork";
import * as Schema from "effect/Schema";
import { DESIGN_CHANGE_TITLE } from "@t3tools/shared/hqRecipe";
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";
import { expect, it } from "vite-plus/test";

import { acceptingPreviewBuild } from "../__fixtures__/acceptingPreviewBuild.ts";
import {
  cutoverPreviewBuild,
  overviewStandingLiterals,
  standingLiterals,
} from "../standingLiterals.ts";
import {
  changeWorkStep,
  previewFailedRepo,
  WORK_ASK_PRESSES,
  workNeedWord,
  workStep,
  type WorkStepRow,
} from "./workStep.ts";
import { reviewGithubRecovery } from "./changeSheetWords.ts";

const decodeDraftStanding = Schema.decodeUnknownSync(HqDraftStanding);

const reader = {
  mateName: "Wren",
  userId: "dana",
  person: (id: string) => (id === "ada" ? "Ada" : undefined),
  canRecover: true,
  mayAskMate: true,
};
const at = "2026-12-03T08:00:00Z";
const ask = (kind: HqWorkAsk["kind"]) => ({ kind, since: at });
const ref = 25;
const task = { task: "task-1", change: null, mine: true, mate: "wren", state: "making" } as const;
const draft = {
  ...overviewStandingLiterals.author[0]!,
  revision: { heads: { web: acceptingPreviewBuild.repos[0].head }, text: "draft", state: "ready" },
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

function check(row: WorkStepRow, expected: Expected) {
  const step = workStep({ standing: row.detail?.standing, ...row }, reader);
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
  const checking = workStep({ ...stale, ask: ask("accept"), busy: ["preview"] }, reader);
  expect(checking.cell).toBe("C1");
  expect(checking.menu.map(({ id }) => id)).toEqual(["accept", "accept-merge", "drop"]);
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

// witness: packages/client-runtime/src/zerops/work/changeReviewOffers.ts |     (standing?.change?.kind === "newer-work" && standing.draft?.kind !== "ready") →     (standing?.change?.kind === "newer-work" && standing.draft?.kind !== "ready") || standing?.draft?.kind === "ready"
it("WSA-READYNOASK: A Work row's making with no ask over HQ's ready Draft is no revision at work: its step is HQ's ready one, never its Mate changing it; breaks: setup change #4, described and asked of nobody, reads Ellis is changing it with no turn running", () => {
  const step = workStep(
    { ...change, state: "making", ask: null, detail: ready, standing: ready.standing },
    reader,
  );
  expect(step).toMatchObject({ cell: "D3", composer: "row", waits: false, readyDraft: true });
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | ? "D4" : "D3", → ? "D4" : "D4",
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

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("D6", { reason }, writesWith(recovery("preview"))); → return cell("D8", { reason }, writesWith(recovery("preview")));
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

// witness: packages/client-runtime/src/zerops/work/workStep.ts |     !watcher && reader.canRecover === true ? workRecoveryPress(row.ask, failure, mate) : undefined; →     !watcher && reader.canRecover === true ? workRecoveryPress({ kind: "fix", since: "" }, failure, mate) : undefined;
it("WSA-MATEFIXES: A failed check its Mate still has to repair, which HQ asks nobody to fix, waits on nobody and offers no press to ask the Mate; breaks: the sheet offers Ask ‹Mate› to fix it while the Mate HQ told is already fixing it, and a press sends it the same request again", () => {
  check(
    {
      ...change,
      detail: {
        ...draft,
        ...standingLiterals.failed,
        next: { who: "mate", move: "describe" },
      },
      failed: ["preview"],
    },
    { cell: "D6", primary: null, menu: ["accept", "drop"], waits: false },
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

// witness: packages/client-runtime/src/zerops/work/workStep.ts | if (!own && ask === undefined && writes.length === 0) { → if (!own && ask !== undefined && writes.length === 0) {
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

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return { actor: changePastActor(detail?.draftBy, reader) ?? "someone" }; → return { actor: changePastActor(undefined, reader) ?? "someone" };
it("WSA-PUSHER: A person's push to a Draft through HQ's Git names that person, not the Mate or the change's author", () => {
  check(
    {
      ...change,
      state: "making",
      detail: {
        ...accepted,
        ...standingLiterals.newerWorkReader,
        draftReason: "pushed_by_person",
        draftBy: "ada",
      },
    },
    { cell: "D11", primary: null, waits: false, explains: "Ada" },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | if (reason !== "pushed_by_person") return {}; → if (reason !== "pushed_by_person") return undefined;
it("WSA-OUTSIDE: A draft reason this client does not know reads as work from outside, never as the Mate's newer version", () => {
  check(
    {
      ...change,
      state: "making",
      detail: { ...accepted, ...standingLiterals.newerWorkReader, draftReason: "moved_by_hq_core" },
    },
    { cell: "D11", primary: null, waits: false },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | goesOn === undefined ? "C1" : "C2" → goesOn === undefined ? "C2" : "C2"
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

// witness: packages/client-runtime/src/zerops/work/workStep.ts | goesOn === undefined ? "C1" : "C2" → goesOn === undefined ? "C1" : "C1"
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

// witness: packages/client-runtime/src/zerops/standingTable.ts | if (acceptWish === "merge" || note === "then merges") return "merges"; → if (note !== undefined) return "merges";
it("WSA-CLASHNOTE: A running Accept whose Draft HQ notes clashes with main runs as far as HQ says that Accept goes: a plain Accept's check, or one that then merges where its wish says so; breaks: the first clash HQ notes turns an Accept into Accept and merge, or an Accept and merge into a plain one", () => {
  const standing = decodeDraftStanding({
    kind: "accepting",
    reason: "building",
    note: "clashes with main",
    repo: "web",
  });
  for (const [acceptWish, cell] of [
    ["change", "C1"],
    ["merge", "C2"],
    ["live", "C2"],
  ] as const)
    check(
      {
        ...change,
        detail: {
          ...draft,
          ...standingLiterals.acceptingBuilding,
          acceptWish,
          standing: { draft: standing, change: null },
          previewBuild: acceptingPreviewBuild,
        },
        busy: ["preview"],
      },
      { cell, tone: "busy", secondary: "stop", menu: ["drop"], waits: false },
    );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | listWords(standingAsks.map( → listWords(standingAsks.slice(1).map(
it("WSA26: C4 names everybody asked to merge it who hasn't answered, and never one who said not now; breaks: a change waits for somebody who already declined", () => {
  check(
    {
      ...change,
      detail: {
        ...accepted,
        ...standingLiterals.mergeableAuthorHasAsked,
        mergeAsks: [
          { userId: "ada", by: "dana", at },
          { userId: "sam", by: "dana", at, declinedAt: at },
        ],
      },
    },
    {
      cell: "C4",
      composer: "receipt",
      primary: null,
      menu: ["drop"],
      explains: "Ada",
    },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("C4b", → return cell("C4",
it("WSA27: C4b waits for somebody to be asked, its ask on the card alone; breaks: a change nobody was asked about is told apart from none who may ask", () => {
  check(
    {
      ...change,
      detail: {
        ...accepted,
        ...standingLiterals.mergeableAuthorMayAsk,
        mergeCandidates: ["ada", "sam"],
      },
    },
    { cell: "C4b", menu: ["drop"] },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("C5", → return cell("C3",
it("WSA28: C5 puts Merge on the reader’s turn when they were asked", () => {
  check(
    {
      ...change,
      detail: { ...mergeable, mergeAsks: [{ userId: "dana", by: "ada", at }] },
      ask: ask("merge"),
    },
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
        repos: accepted.repos.map((repo) => ({
          ...repo,
          pullRequest: { number: 11, url: address.url, state: "open" as const },
        })),
      },
    },
    { cell: "C6b", primary: "open-pr", tone: "quiet" },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | "C6c", → "C6",
it("WSA31: C6c opens the recorded base while it must merge first, also where the change holds the recipe beside its code; breaks: a change built on another one that changes the setup offers no way to what it waits for, or opens the setup's repository", () => {
  const detail = {
    ...accepted,
    ...standingLiterals.mergeWaitsBase,
    next: { move: "wait-base", who: null },
    base: { number: 4, version: 1 },
  } as const;
  const setup = { ...accepted.repos[0]!, repo: "group" };
  for (const repos of [accepted.repos, [setup, ...accepted.repos]]) {
    const row = { ...change, detail: { ...detail, repos } };
    check(row, { cell: "C6c", primary: "open-base" });
    expect(workStep({ standing: row.detail.standing, ...row }, reader).primary?.action).toEqual({
      kind: "open-base",
      number: 4,
    });
  }
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | if (change?.kind === "sending") { → if (change?.kind === "conflict") {
it("WSA32: C7 lets the reader distinguish sending from merging", () => {
  check(
    { ...change, detail: { ...accepted, ...standingLiterals.sendingBehind } },
    { cell: "C7", menu: ["drop"], tone: "busy" },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | githubTurn: githubTurn(evidence?.next), → githubTurn: "mate",
it("WSA-GITHUBWORK: A change whose GitHub branch has commits its Mate lacks says who HQ gives them to: its Mate, the people named where that Mate is stopped, or its Mate once updated; breaks: the card tells a person to ask a Mate that is stopped", () => {
  const next = (move: HqChangeNext | null) => ({
    ...change,
    detail: { ...accepted, ...standingLiterals.sendingDiverged, next: move },
  });
  const step = (move: HqChangeNext | null) => {
    const row = next(move);
    return workStep({ standing: row.detail.standing, ...row }, reader);
  };
  const said = (move: HqChangeNext | null) => step(move).explain;
  expect(said({ who: "mate", move: "describe" })).toMatch(
    /^Someone pushed to its branch on GitHub\. .+ brings that work in next, as a new version to accept\.$/u,
  );
  expect(said({ who: ["ada"], move: "review" })).toMatch(
    /can’t bring that work in now\. Ada reviews it\.$/u,
  );
  expect(said({ who: "mergers", move: "review" })).toMatch(/now\. A merger reviews it\.$/u);
  expect(said({ who: null, move: "wait-mate" })).toMatch(
    /brings that work in after its update\.$/u,
  );
  expect(step({ who: "mate", move: "merge-main" }).cell).toBe("C8");
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | && evidence?.next?.move !== "accept") → && false)
it("WSA-CLASHACCEPT: A ready Draft that clashes offers Accept first only while HQ asks for it, and keeps it in the menu otherwise; breaks: a person is asked to accept what cannot be merged", () => {
  const draft = {
    ...accepted,
    ...standingLiterals.ready,
    standing: {
      ...standingLiterals.ready.standing,
      draft: { kind: "ready" as const, note: CLASHES_WITH_MAIN, repo: "web" },
    },
    next: { who: ["someone-else"], move: "review" as const },
  };
  const step = workStep({ standing: draft.standing, ...change, detail: draft }, reader);
  expect([step.cell, step.primary, step.menu.map(({ id }) => id)]).toEqual([
    "D3",
    undefined,
    expect.arrayContaining(["accept"]),
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts |     if (unpublished !== undefined) →     if (unpublished === "never")
it("WSA-GITHUB-REFUSED: GitHub's refusal of the accepted version's push reads as GitHub refused it, in GitHub's own words, with Check again for the refused repository; breaks: the card says Mate is still putting it on GitHub while GitHub refused it and nothing will move", () => {
  const refused = {
    ...accepted,
    ...standingLiterals.sendingPending,
    repos: accepted.repos.map((repo) => ({
      ...repo,
      mergeRoute: {
        via: "github" as const,
        publicationRefusal: "github_refused",
        githubSaid: "push declined due to repository rule violations",
      },
    })),
  };
  check(
    { ...change, detail: refused },
    {
      cell: "C7",
      tone: "failed",
      primary: "check-github",
      menu: ["drop"],
      explains: "“push declined due to repository rule violations”",
    },
  );
  const step = workStep({ standing: refused.standing, ...change, detail: refused }, reader);
  expect(step.primary?.action).toEqual({ kind: "check-github", repo: accepted.repos[0]?.repo });
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | "C8", → "C3",
it("WSA33: C8 reads a conflict HQ reports as its Mate bringing main in, with no press of the reader's for it; breaks: the card asks a person to press for a repair HQ already told the Mate to make", () => {
  check(
    {
      ...change,
      detail: {
        ...accepted,
        ...standingLiterals.conflictAuthor,
        may: ["review", "drop"],
        next: { who: "mate", move: "merge-main" },
      },
    },
    { cell: "C8", menu: ["drop"], tone: "busy" },
  );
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

// witness: packages/client-runtime/src/zerops/work/workStep.ts |       draft?.kind !== "accepting" →       draft?.kind !== "working"
it("WSA-NEWER-ACCEPT: An Accepted version whose recheck failed stands at the newer revision's check while that revision is being accepted; breaks: the check just pressed is hidden behind the old version's \"No longer builds on main\" and its fix press", () => {
  check(
    {
      ...change,
      detail: {
        ...accepted,
        ...standingLiterals.acceptingBuilding,
        standing: {
          draft: { kind: "accepting", reason: "building" },
          change: { kind: "rebuild-failed" },
        },
      },
      busy: ["preview"],
    },
    { cell: "C1", menu: ["drop"], tone: "busy" },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("C10-not-yet", {}, writesWith(again)); → return cell("C10-not-yet", {}, writesWith(write("accept") ?? write("accept-merge")));
it("WSA-MIGRATED: Rebuild is the primary action for an accepted version that predates Preview", () => {
  check(
    {
      ...change,
      detail: {
        ...accepted,
        ...standingLiterals.rebuildFailedAuthor,
        previewBuild: cutoverPreviewBuild,
      },
      ask: ask("rebuild"),
    },
    { cell: "C10-not-yet", primary: "rebuild", menu: ["drop"] },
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

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("C11", { repo: reposToldApart(sideRepos(change), repos) }); → return cell("C1");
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

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("M1", → return cell("M6",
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
      detail: {
        ...accepted,
        repos: accepted.repos.map((repo) => ({
          ...repo,
          mergedSha: acceptingPreviewBuild.repos[0].head,
        })),
      },
      stage: {
        kind: "git",
        place,
        branch: "staging",
        pushes: [
          {
            id: "push",
            kind: "push",
            service: "web",
            sha: acceptingPreviewBuild.repos[0].head,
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

// witness: packages/client-runtime/src/zerops/work/workStep.ts | "M2", → "M14b",
it("WSA42: M2 keeps Stage recovery on the merge whose build failed", () => {
  check(
    { ...merged, failed: ["stage"], ask: ask("fix") },
    { cell: "M2", primary: "recover", tone: "failed", waits: true },
  );
});

const mergedVerdict = (fields: object) =>
  Schema.decodeUnknownSync(HqWorkVerdict)({
    key: "c:25",
    title: "Postcards",
    state: "merged",
    stands: null,
    mine: true,
    ...fields,
  });

// witness: packages/shared/src/hqWorkVerdict.ts | failed: Schema.optionalKey(HqWorkFailures), → failures: Schema.optionalKey(HqWorkFailures),
it("WSA157: A merged change whose own Work record says its Stage deploy failed reads M2 with its Fix press; breaks: the chat card, sheet, Board and Overview read plain Merged with no way to fix Stage", () => {
  const work = mergedVerdict({ ask: ask("fix"), busy: [], failed: ["stage"] });
  const step = changeWorkStep({ number: ref, state: "merged", work }, reader);
  expect({ cell: step.cell, primary: step.primary?.id, tone: step.tone }).toEqual({
    cell: "M2",
    primary: "recover",
    tone: "failed",
  });
});

// witness: packages/shared/src/hqWorkVerdict.ts | busy: Schema.optionalKey(HqWorkActivity), → running: Schema.optionalKey(HqWorkActivity),
it("WSA158: A merged change whose own Work record says Stage deploys it reads M1; breaks: the chat card, sheet, Board and Overview read plain Merged while Stage deploys", () => {
  const work = mergedVerdict({ ask: null, busy: ["stage"], failed: [] });
  const step = changeWorkStep({ number: ref, state: "merged", work }, reader);
  expect({ cell: step.cell, tone: step.tone }).toEqual({ cell: "M1", tone: "busy" });
});

// witness: packages/shared/src/hqWorkVerdict.ts | end: Schema.optionalKey(Schema.String), → ends: Schema.optionalKey(Schema.String),
// witness: packages/client-runtime/src/zerops/work/workStep.ts | PUT_LIVE_MOVED[goal.refusal] ?? → undefined ??
it("WSA-PUTLIVE-STOPPED: A merged change whose Merge and put live stopped reads M20 and says why HQ stopped it, a reason or a refusal this build does not know as not live alone, a running one as merged, and a merged design never of Production; breaks: a person who asked to put it live reads plain Merged and waits for a release nobody starts", () => {
  const said = (goal: object, change: object = {}) => {
    const work = mergedVerdict({ ask: null, busy: [], failed: [], goal: { tag: null, ...goal } });
    const step = changeWorkStep({ number: ref, state: "merged", work, ...change }, reader);
    return [step.cell, step.explain];
  };
  const stopped = (end: string, refusal?: string) =>
    said({ step: "stopped", end, ...(refusal === undefined ? {} : { refusal }) });
  expect(stopped("no_production")).toEqual([
    "M20",
    "It didn’t go live: this project has no Production yet.",
  ]);
  expect(stopped("needs_review")).toEqual([
    "M20",
    "It didn’t go live by itself: its release waits for a person’s review.",
  ]);
  expect(stopped("no_right", "forbidden")).toEqual([
    "M20",
    "It didn’t go live: whoever asked for it may not release.",
  ]);
  expect(stopped("refused", "git-unsettled")).toEqual([
    "M20",
    "It didn’t go live. The last production hand-over needs to be settled.",
  ]);
  for (const code of ["production_moved", "release_plan_changed"])
    expect(stopped("refused", code)[1]).toBe(
      "It didn’t go live. Production changed meanwhile. Release it from Production.",
    );
  for (const code of ["group_moved", "candidate_moved"])
    expect(stopped("refused", code)[1]).toBe(
      "It didn’t go live. What goes out changed meanwhile. Release it from Production.",
    );
  expect(stopped("refused", "a_new_refusal")).toEqual(["M20", "It didn’t go live."]);
  expect(stopped("a_new_end")).toEqual(["M20", "It didn’t go live."]);
  expect(said({ step: "releasing" })[0]).toBe("M15");
  const DESIGN = { title: `${DESIGN_CHANGE_TITLE}Checkout`, repos: [{ repo: RECIPE_REPO }] };
  expect(said({ step: "stopped", end: "no_production" }, DESIGN)[0]).toBe("S5");
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | goal.refusal === "vault_unknown" → goal.refusal === "vault"
it("PL-OLD-GOAL: A Merge and put live that stopped at values nobody read says so; breaks: a merged change says only that a review waits", () => {
  const said = (refusal: string) => {
    const goal = { step: "stopped", tag: null, end: "needs_review", refusal };
    const work = mergedVerdict({ ask: null, busy: [], failed: [], goal });
    return changeWorkStep({ number: ref, state: "merged", work }, reader).explain;
  };
  const review = "It didn’t go live by itself: its release waits for a person’s review.";
  expect(said("vault_unknown")).toBe(`${review} Mate couldn’t read Production’s values.`);
  expect(said("a_new_refusal")).toBe(review);
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("M6", → return cell("M15",
it("WSA46: M6 keeps the release press out while membership is pending", () => {
  check(
    { ...merged, stands: { ...carried, release: "pending" } },
    { cell: "M6", primary: null, composer: "none" },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("M7", → return cell("M6",
it("WSA47: M7 keeps a receipt for a work outside the selected release", () => {
  check({ ...merged, stands: outside }, { cell: "M7", primary: null, composer: "receipt" });
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | "M10", → "M7",
it("WSA50: M10 points to Places when Production is managed elsewhere", () => {
  check(
    { ...merged, stands: { ...outside, reason: "outside-production" } },
    { cell: "M10", primary: null, menu: ["places"], composer: "receipt" },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("M14b", → return cell("M15",
it("WSA55: M14b keeps a failed release on its work without a recovery press: the release is recovered where it runs", () => {
  check(
    { ...included, failed: ["release"], ask: ask("fix") },
    { cell: "M14b", primary: null, composer: "none" },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("M15", → return cell("M6",
it("WSA57: M15 keeps a receipt for merged work whose release standing HQ has not said", () => {
  check({ ...merged, stands: null }, { cell: "M15", primary: null, composer: "receipt" });
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("M16", → return cell("M6",
it("WSA58: M16 keeps unknown Production history away from the release offer", () => {
  check(
    { ...merged, stands: { ...carried, release: "pending", reason: "history-unknown" } },
    { cell: "M16", primary: null, composer: "receipt" },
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
it("WSA62: L1 keeps the latest landing's receipt and offers no link", () => {
  check({ ...live }, { cell: "L1", primary: null, composer: "receipt" });
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | earlier ? "L2" : "L1" → earlier ? "L1" : "L1"
it("WSA63: L2 keeps the earlier landing separate from the current production tag", () => {
  check(
    { ...live, stands: { ...carried, liveIn: "v1.3.0" } },
    { cell: "L2", primary: null, composer: "none" },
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

// witness: packages/client-runtime/src/zerops/work/workStep.ts | (draft == null && failed.includes("preview")) → (draft == null && ask !== "review" && failed.includes("preview"))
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

// witness: packages/client-runtime/src/zerops/work/changeReviewOffers.ts | !MERGE_ASK_PRESSES.has(action.press), → !MERGE_ASK_PRESSES.has(action.press) && action.press !== "rebuild",
it("WSA77: HQ rebuild keeps the admitted rebuild write pinned to its accepted version", () => {
  const detail = { ...accepted, ...standingLiterals.rebuildFailedAuthor };
  expect(
    workStep({ ...change, detail, ask: ask("rebuild") }, reader).primary?.action,
  ).toMatchObject({
    write: { kind: "rebuild-version", expectedVersion: detail.acceptedVersion!.number },
  });
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | const freeing = githubFreeMove(ask); → const freeing = githubFreeMove(ask ?? evidence?.next?.move);
it("WSA78: HQ reconnect leaves the right to reconnect with the admitted reader", () => {
  const detail = { ...accepted, ...standingLiterals.blockedGitHubDisconnected };
  check({ ...change, detail, ask: ask("reconnect") }, { cell: "C13", primary: "reconnect" });
  check(
    { ...change, detail, ask: null },
    { cell: "C13", primary: null, waits: false, explains: "organisation owner or admin" },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | canReconnect && move === "unarchive" → canReconnect && move === "disconnect"
it("WSA-DISCONNECT: HQ's disconnect and unarchive moves give the reader it asks their own press on C13, Unarchive with Disconnect beside it, and anyone else none; breaks: a gone or archived repository's change offers Reconnect, which cannot free it", () => {
  const gone = { ...accepted, ...standingLiterals.blockedGitHubGone };
  const archived = { ...accepted, ...standingLiterals.blockedGitHubArchived };
  check(
    { ...change, detail: gone, ask: ask("disconnect") },
    { cell: "C13", primary: "disconnect", waits: true },
  );
  check(
    { ...change, detail: archived, ask: ask("unarchive") },
    { cell: "C13", primary: "unarchive", secondary: "disconnect", waits: true },
  );
  check({ ...change, detail: archived, ask: null }, { cell: "C13", primary: null, waits: false });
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

// witness: packages/client-runtime/src/zerops/work/workStep.ts |     phrase: (what: string) => `Review ${what}`, →     phrase: (what: string) => `Accept ${what}`,
it("WSA-ASKREVIEW: A review HQ asks for says Review and never Accept, which HQ does not offer there; breaks: Needs you and the pill ask the reader to accept a change whose card offers no Accept", () => {
  const { word, label, phrase } = WORK_ASK_PRESSES.review;
  expect([word, label(), phrase("Menu")]).toEqual(["Review", "Review", "Review Menu"]);
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts |     word: RECONNECT_GITHUB, →     word: NEED_WORDS.fix,
it("WSA146: Every Work ask a press of the work's own step answers says its need in that press's word; breaks: a change GitHub's lost connection holds reads Fix on the Board, in Needs you and in the pill while its press is Reconnect GitHub…", () => {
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
    asked("merge", { ...change, detail: mergeable }, "merge"),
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
    const step = workStep({ standing: row.detail?.standing, ...row }, reader);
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

// witness: packages/client-runtime/src/zerops/work/workStep.ts | const several = repos.length > 1; → const several = false;
it('WSA210: A change touching several repositories names, while it merges, the repository being merged, and where its Merge was refused, the repository that refused and those already in their main; a change of one repository names none; breaks: a person reads "Merging into main" while one repository waits behind another, or a refusal hides that some repositories already merged', () => {
  const repos = [
    { ...accepted.repos[0]!, repo: "api", mergedSha: "e".repeat(40) },
    { ...accepted.repos[0]!, repo: "web" },
  ];
  const across = { ...accepted, repos };
  const explained = (detail: HqChange) =>
    workStep({ ...change, standing: detail.standing, detail }, reader).explain;
  const merging = (detail: HqChange) =>
    explained({
      ...detail,
      standing: { draft: null, change: { kind: "merging", reason: "claimed", repo: "web" } },
    });
  const refused = (detail: HqChange) =>
    explained({
      ...detail,
      standing: { draft: null, change: { kind: "not-merged", reason: "refused" } },
      mergeRefusal: { reason: "conflict", repo: "web" },
    });
  expect({
    merging: merging(across),
    one: merging(accepted),
    refused: refused(across),
    refusedOne: refused(accepted),
  }).toEqual({
    merging: "Merging web… You can close this.",
    one: "Merging. You can close this.",
    refused: "web didn’t merge. It conflicted with the merged code. api is already merged.",
    refusedOne: "It conflicted with the merged code.",
  });
});

// witness: packages/client-runtime/src/zerops/mergeRefusal.ts | const notTriedIn = inState("not_run"); → const notTriedIn: string[] = [];
it('WSA-MERGE-UNTRIED: A Merge across three repositories refused in the second names the one in main, the refused one, and the one it never tried, and one whose merge HQ has not learned is named as such; breaks: "web didn’t merge" reads as the whole change not merging while admin still waits untried', () => {
  const repos = [
    { ...accepted.repos[0]!, repo: "api", mergedSha: "e".repeat(40) },
    { ...accepted.repos[0]!, repo: "web" },
    { ...accepted.repos[0]!, repo: "admin" },
  ];
  const attempt = (states: ReadonlyArray<string>) => ({
    id: "m1",
    version: 1,
    by: "u1",
    state: "refused" as const,
    repo: "web",
    repos: ["api", "web", "admin"].map((repo, index) => ({
      repo,
      via: "hq" as const,
      state: states[index] as "merged",
    })),
  });
  const refused = (states: ReadonlyArray<string>) =>
    workStep(
      {
        ...change,
        standing: { draft: null, change: { kind: "not-merged", reason: "refused" } },
        detail: {
          ...accepted,
          repos,
          standing: { draft: null, change: { kind: "not-merged", reason: "refused" } },
          mergeRefusal: { reason: "conflict", repo: "web" },
          merge: attempt(states),
        } as HqChange,
      },
      reader,
    ).explain;
  expect({
    notTried: refused(["merged", "refused", "not_run"]),
    unknown: refused(["merged", "refused", "unknown"]),
  }).toEqual({
    notTried:
      "web didn’t merge. It conflicted with the merged code. api is already merged. admin wasn’t tried; the next Merge takes it.",
    unknown:
      "web didn’t merge. It conflicted with the merged code. api is already merged. Whether admin merged isn’t known yet.",
  });
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | const several = new Set(parts.map(({ repo }) => repo)).size > 1; → const several = parts.length > 0;
it("WSA-FAILEDREPO: A change's failed check names the repository that did not pass where its Preview builds parts of several repositories, and none where it builds one repository's; breaks: a two-repository change says its check failed without saying where, or a one-repository Preview is named twice", () => {
  const part = (name: string, outcome: "ok" | "failed") =>
    ({ repo: name, part: name, setup: "dev", role: "changed", outcome }) as const;
  const build = (parts: ReadonlyArray<ReturnType<typeof part>>) => ({
    ...acceptingPreviewBuild,
    state: "failed" as const,
    parts,
  });
  expect([
    previewFailedRepo(build([part("api", "ok"), part("web", "failed")])),
    previewFailedRepo(build([part("web", "failed")])),
  ]).toEqual(["web", undefined]);
});

const GITHUB_PR = {
  number: 25,
  url: "https://github.example/postcards/web/pull/25",
  state: "open",
} as const;
const waitingOnGithub = (
  side: NonNullable<NonNullable<HqChange["standing"]>["change"]>,
  checks: "failing" | "pending" | "passing",
) => ({
  ...accepted,
  standing: { draft: null, change: side },
  repos: accepted.repos.map((entry) => ({ ...entry, pullRequest: { ...GITHUB_PR, checks } })),
});
const stepOf = (detail: HqChange) =>
  workStep({ ...change, detail, standing: detail.standing }, reader);

// witness: packages/client-runtime/src/zerops/phaseWords.ts | return required.failed.length > 0 → return required.failed.length >= 0
it("WSA-REQUIRED-CHECKS: A wait for GitHub checks reads as failed only when a required check HQ names failed, and names the check it waits on; breaks: an optional check's failure reads as GitHub checks failed while the required one never reported", () => {
  const never = { repo: "web", name: "never-reports", state: "waiting" };
  const waiting = stepOf(
    waitingOnGithub({ kind: "github-wait", reason: "checks", requiredChecks: [never] }, "failing"),
  );
  expect({ cell: waiting.cell, tone: waiting.tone }).toEqual({ cell: "C6", tone: "busy" });
  expect(waiting.explain).toContain(never.name);
  const failing = stepOf(
    waitingOnGithub(
      { kind: "github-wait", reason: "checks", requiredChecks: [{ ...never, state: "failed" }] },
      "failing",
    ),
  );
  expect({ cell: failing.cell, tone: failing.tone }).toEqual({ cell: "C6", tone: "failed" });
  expect(failing.explain).toContain(never.name);
  const unnamed = stepOf(waitingOnGithub({ kind: "github-wait", reason: "checks" }, "failing"));
  expect(unnamed.tone).not.toBe("failed");
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | const requested = requestedChangesOf(change); → const requested = undefined;
it("WSA-REVIEW-ASKED: A wait for review where a GitHub reviewer asked for changes says so with the reviewer's words and opens the review's own page; breaks: a request for changes reads the same as a review not yet given", () => {
  const review = {
    state: "changes_requested",
    said: "Please say draft G in capitals.",
    url: "https://github.example/postcards/web/pull/25#pullrequestreview-1",
  };
  const asked = stepOf(
    waitingOnGithub({ kind: "github-wait", reason: "review", githubReview: review }, "passing"),
  );
  expect({ cell: asked.cell, tone: asked.tone, primary: asked.primary?.id }).toEqual({
    cell: "C6b",
    tone: "failed",
    primary: "open-review",
  });
  expect(asked.explain).toContain(review.said);
  const notYet = stepOf(waitingOnGithub({ kind: "github-wait", reason: "review" }, "passing"));
  expect({ tone: notYet.tone, primary: notYet.primary?.id }).toEqual({
    tone: "quiet",
    primary: "open-pr",
  });
});

// witness: packages/client-runtime/src/zerops/work/changeSheetWords.ts | if (requested !== undefined) return { ...requested, branch: change.branch }; → if (requested === null) return { ...requested, branch: change.branch };
it("WSA-REVIEW-TO-MATE: The Mate's ask for a change a GitHub reviewer asked to change carries the reviewer's words and the review's page; breaks: the request for changes never reaches the Mate", () => {
  const review = {
    state: "changes_requested",
    said: "Please say draft G in capitals.",
    url: "https://github.example/postcards/web/pull/25#pullrequestreview-1",
  };
  const detail = waitingOnGithub(
    { kind: "merge-waits", reason: "review", githubReview: review },
    "passing",
  );
  const ask = reviewGithubRecovery(detail, undefined);
  expect(ask?.branch).toBe(detail.branch);
  expect(ask?.prompt).toContain(review.said);
  expect(ask?.prompt).toContain(review.url);
  expect(
    reviewGithubRecovery(
      waitingOnGithub({ kind: "merge-waits", reason: "review" }, "passing"),
      undefined,
    ),
  ).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts |         writesWith(both ?? write("rebuild"), both === undefined ? undefined : write("rebuild")), →         writesWith(write("rebuild")),
it("WSA-UPDATE-MERGE: A change behind main offers a merger Check again and merge first, carrying the merge wish, with plain Check again beside it for looking, and the author Check again alone; breaks: a merger presses Check again, waits, and comes back to press Merge", () => {
  const merger = { ...accepted, ...standingLiterals.mainMovedMerger };
  const step = workStep(
    { ...change, detail: merger, standing: merger.standing, ask: null },
    reader,
  );
  expect(step.primary?.action).toMatchObject({
    write: {
      kind: "rebuild-version",
      expectedVersion: merger.acceptedVersion!.number,
      wish: "merge",
    },
  });
  expect(step.primary?.label).toBe("Check again and merge");
  expect(step.secondary?.label).toBe("Check again");
  const author = { ...accepted, ...standingLiterals.mainMoved };
  expect(
    workStep({ ...change, detail: author, standing: author.standing, ask: null }, reader).primary
      ?.label,
  ).toBe("Check again");
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts |     detail === undefined || look === undefined →     detail === undefined || look === undefined || watcher
it("WSA-WATCHER-PRESSES: A person watching another's Mate gets the change presses HQ offers them, Update and merge behind main and Accept on a ready Draft, and still no composer, the conversation staying its operator's; breaks: an Owner watching a colleague's Mate sees Behind main or a ready Draft with nothing to press", () => {
  const watcher = { ...reader, watching: true };
  const merger = { ...accepted, ...standingLiterals.mainMovedMerger };
  const behind = workStep(
    { ...change, mine: false, detail: merger, standing: merger.standing, ask: null },
    watcher,
  );
  const draftStep = workStep(
    { ...change, mine: false, state: "making", detail: ready, standing: ready.standing },
    watcher,
  );
  expect([
    [behind.cell, behind.primary?.id, behind.secondary?.id, behind.composer],
    [draftStep.cell, draftStep.primary?.id, draftStep.composer],
  ]).toEqual([
    ["C10-main-moved", "rebuild-merge", "rebuild", "none"],
    ["D3", "accept", "none"],
  ]);
});

// witness: packages/client-runtime/src/zerops/standingTable.ts | if (item?.kind !== "accepting" && item?.kind !== "rebuilding") return undefined; → if (item?.kind !== "accepting") return undefined;
it("WSA-REBUILDGOESON: An update of an accepted version says it then merges where HQ's wish for it says so, and only then; breaks: a person watches an update run with no word that it merges by itself", () => {
  for (const [acceptWish, cell] of [
    [undefined, "C1"],
    ["change", "C1"],
    ["merge", "C2"],
  ] as const)
    check(
      {
        ...change,
        detail: {
          ...accepted,
          ...(acceptWish === undefined ? {} : { acceptWish }),
          standing: { draft: null, change: { kind: "rebuilding" } },
          may: ["review"],
          next: null,
        },
      },
      { cell, tone: "busy", waits: false },
    );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts |     if (change == null && evidence?.next?.move === "wait-core") →     if (evidence?.next?.move === "never")
it("WSA-JUDGING: A checked change Git has yet to compare with main says so and asks nobody to merge it, and one whose merge comes by itself says it merges; breaks: the card waits for a merger while no Merge is offered to anyone", () => {
  for (const [move, cell, menu] of [
    ["wait-core", "C3-judging", ["drop"]],
    ["wait-merge", "C11", []],
  ] as const)
    check(
      {
        ...change,
        detail: {
          ...accepted,
          standing: { draft: null, change: null },
          may: ["review", "drop"],
          next: { who: null, move },
        },
      },
      { cell, tone: "busy", waits: false, menu: [...menu] },
    );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts |     if (next?.move === "review" && next.who === null) { →     if (next?.move === "never") {
it("WSA-SETUPNOBODY: A setup change HQ asks nobody to review says nobody may merge it, with Drop where HQ offers it; breaks: it waits for a reviewer HQ never named", () => {
  check(
    {
      ...change,
      detail: {
        ...accepted,
        repos: [{ repo: RECIPE_REPO, hasHead: true }],
        standing: { draft: null, change: { kind: "conflict" } },
        may: ["review", "drop"],
        next: { who: null, move: "review" },
      },
    } as never,
    { cell: "S8", primary: "drop", menu: [] },
  );
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts | "accept-installation": "github-settings", → "accept-installation": "accept-draft",
it("WSA-INSTALL: A connection ask opens GitHub settings for acceptance and the repository for other repairs, without accepting the change", () => {
  const detail = { ...accepted, ...standingLiterals.blockedGitHubDisconnected, next: null };
  const blocked = { ...change, detail, standing: detail.standing };
  for (const kind of ["accept-installation", "install", "resume-installation", "check"] as const) {
    const verdict = mergedVerdict({ state: "checked", ask: ask(kind) });
    const step = workStep({ ...blocked, ask: verdict.ask ?? null }, reader);
    expect(step.primary?.id).toBe(kind);
    const hold = workHold(step, verdict.ask, { mateName: "", who: { kind: "nobody" } });
    expect(hold?.press && pressRoute(hold.press, { hold, repo: "code" })).toEqual(
      kind === "accept-installation"
        ? { to: "github-settings" }
        : { to: "open-repository", repo: "code" },
    );
  }
  const unknown = workStep({ ...blocked, ask: null }, reader);
  expect(unknown.cell).toBe("C13");
  expect(unknown.github).toBeUndefined();
  expect(unknown.explain).not.toMatch(/reconnect/i);
});
