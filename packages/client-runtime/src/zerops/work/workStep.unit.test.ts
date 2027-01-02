import { handOffers } from "@t3tools/shared/__fixtures__/changeOffers";
import { offeredHold } from "./workCard.ts";
import { listChangeWords } from "../changeWords.ts";
import { pressRoute } from "./actPresses.ts";
import { HqEnvironmentId } from "@t3tools/contracts";
import type { HqChange } from "@t3tools/shared/hqChanges";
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
  namedWorkRow,
  WORK_ASK_PRESSES,
  workNeedWord,
  workStep as readStep,
  type WorkStepRow,
} from "./workStep.ts";
import { reviewGithubRecovery } from "./changeSheetWords.ts";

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

function workStep(row: WorkStepRow, who: Parameters<typeof readStep>[1]) {
  return readStep(row, who);
}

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

// witness: packages/client-runtime/src/zerops/work/workStep.ts | return cell("T4", → return cell("T5",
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

// witness: packages/client-runtime/src/zerops/work/workStep.ts | "T7", → "T4",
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

// witness: packages/client-runtime/src/zerops/work/workStep.ts | }).writes.map(writingPress); → }).writes.filter(({ write }) => write.kind !== "accept-revision" || !row.busy?.includes("preview")).map(writingPress);
it("WSA81: HQ's Accept offers stay available during Preview and while a revision is in progress", () => {
  const stale = {
    ...change,
    state: "making",
    ask: null,
    detail: ready,
    standing: ready.standing,
  } as const;
  const checking = workStep({ ...stale, ask: ask("accept"), busy: ["preview"] }, reader);
  expect(checking.primary?.id).toBe("accept");
  expect(checking.menu.map(({ id }) => id)).toEqual(["accept-merge", "drop"]);
  check(
    {
      ...change,
      state: "making",
      ask: ask("accept"),
      detail: { ...ready, ...standingLiterals.newerWorkAuthor },
    },
    {
      cell: "change",
      composer: "row",
      waits: true,
      primary: "accept",
      menu: ["send-back", "drop"],
    },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | reading?.now.word === "github-refused" → false
it("WSA-GITHUB-REFUSED: GitHub's refusal of the accepted version's push reads as GitHub refused it, in GitHub's own words, with Check again for the refused repository; breaks: the card says Mate is still putting it on GitHub while GitHub refused it and nothing will move", () => {
  const refused = {
    ...accepted,
    ...standingLiterals.sendingPending,
    said: {
      ...handOffers("drop"),
      facts: { side: "change", repos: [accepted.repos[0]!.repo] },
      now: {
        ...standingLiterals.sendingPending.said.now,
        word: "github-refused",
        tone: "danger" as const,
      },
    },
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
      cell: "change",
      tone: "failed",
      primary: "check-github",
      menu: ["drop"],
    },
  );
  const step = workStep({ standing: refused.standing, ...change, detail: refused }, reader);
  expect(step.primary?.action).toEqual({ kind: "check-github", repo: accepted.repos[0]?.repo });
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | item.id === seat → item.id === "accept"
it("WSA-MIGRATED: Rebuild is the primary action for an accepted version that predates Preview", () => {
  check(
    {
      ...change,
      detail: {
        ...accepted,
        ...standingLiterals.rebuildFailedAcceptAgain,
        said: {
          ...standingLiterals.rebuildFailedAcceptAgain.said,
          ...handOffers("rebuild", "drop"),
          now: standingLiterals.rebuildFailedAcceptAgain.said.now,
          facts: { side: "change" },
        },
        previewBuild: cutoverPreviewBuild,
      },
      ask: ask("rebuild"),
    },
    { cell: "change", primary: "rebuild", menu: ["drop"] },
  );
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | "dropped", → "M1",
it("WSA38: C12 keeps a receipt for work dropped on GitHub", () => {
  check(
    {
      ...change,
      state: "ended",
      title: "Refresh app search",
      detail: { ...accepted, ...standingLiterals.droppedOnGitHub, state: "closed" },
      ask: null,
    },
    { cell: "dropped", composer: "receipt", primary: null, menu: ["ask-mate-work"], waits: false },
  );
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
  const step = workStep(namedWorkRow({ number: ref, state: "merged", work }), reader);
  expect({ cell: step.cell, primary: step.primary?.id, tone: step.tone }).toEqual({
    cell: "M2",
    primary: "recover",
    tone: "failed",
  });
});

// witness: packages/shared/src/hqWorkVerdict.ts | busy: Schema.optionalKey(HqWorkActivity), → running: Schema.optionalKey(HqWorkActivity),
it("WSA158: A merged change whose own Work record says Stage deploys it reads M1; breaks: the chat card, sheet, Board and Overview read plain Merged while Stage deploys", () => {
  const work = mergedVerdict({ ask: null, busy: ["stage"], failed: [] });
  const step = workStep(namedWorkRow({ number: ref, state: "merged", work }), reader);
  expect({ cell: step.cell, tone: step.tone }).toEqual({ cell: "M1", tone: "busy" });
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | PUT_LIVE_MOVED[goal.refusal] ?? → undefined ??
it("WSA-PUTLIVE-STOPPED: A merged change whose Merge and put live stopped reads M20 and says why HQ stopped it, a reason or a refusal this build does not know as not live alone, a running one as merged, and a merged design never of Production; breaks: a person who asked to put it live reads plain Merged and waits for a release nobody starts", () => {
  const said = (goal: object, change: object = {}) => {
    const work = mergedVerdict({ ask: null, busy: [], failed: [], goal: { tag: null, ...goal } });
    const step = workStep(namedWorkRow({ number: ref, state: "merged", work, ...change }), reader);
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
  expect(stopped("refused", "a_new_refusal")).toEqual(["M20", "It didn’t go live."]);
  expect(stopped("a_new_end")).toEqual(["M20", "It didn’t go live."]);
  expect(said({ step: "releasing" })[0]).toBe("M15");
  const DESIGN = { title: `${DESIGN_CHANGE_TITLE}Checkout`, repos: [{ repo: RECIPE_REPO }] };
  expect(said({ step: "stopped", end: "no_production" }, DESIGN)[0]).toBe("setup-merged");
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | goal.refusal === "vault_unknown" → goal.refusal === "vault"
it("WSA-OLD-GOAL: A Merge and put live that stopped at values nobody read says so; breaks: a merged change says only that a review waits", () => {
  const said = (refusal: string) => {
    const goal = { step: "stopped", tag: null, end: "needs_review", refusal };
    const work = mergedVerdict({ ask: null, busy: [], failed: [], goal });
    return workStep(namedWorkRow({ number: ref, state: "merged", work }), reader).explain;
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

// witness: packages/client-runtime/src/zerops/work/changeReviewOffers.ts | action.press !== "ask" && action.press !== "take-back" → action.press !== "ask" && action.press !== "take-back" && action.press !== "rebuild"
it("WSA77: HQ rebuild keeps the admitted rebuild write pinned to its accepted version", () => {
  const detail = { ...accepted, ...standingLiterals.rebuildFailedAuthor };
  expect(
    workStep({ ...change, detail, ask: ask("rebuild") }, reader).primary?.action,
  ).toMatchObject({
    write: { kind: "rebuild-version", basis: "rebuild" },
  });
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | move === "unarchive" → false
it("WSA-DISCONNECT: HQ's disconnect and unarchive moves give the reader it asks their own press on C13, Unarchive with Disconnect beside it, and anyone else none; breaks: a gone or archived repository's change offers Reconnect, which cannot free it", () => {
  const gone = { ...accepted, ...standingLiterals.blockedGitHubGone };
  const archived = { ...accepted, ...standingLiterals.blockedGitHubArchived };
  check(
    { ...change, detail: gone, ask: ask("disconnect") },
    { cell: "change", primary: "disconnect", waits: true },
  );
  check(
    { ...change, detail: archived, ask: ask("unarchive") },
    { cell: "change", primary: "unarchive", secondary: "disconnect", waits: true },
  );
  check(
    { ...change, detail: { ...archived, asks: false }, ask: null },
    { cell: "change", primary: null, waits: false },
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
      cell: "change",
      tone: "busy",
      waits: false,
      menu: ["stop", "drop"],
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
    asked("fix", { ...merged, failed: ["stage"] }, "recover"),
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
  said: {
    ...standingLiterals.githubWaitReview.said,
    facts: {
      side: "change",
      ...("githubReview" in side && side.githubReview && { review: side.githubReview.said }),
    },
  },
  standing: { draft: null, change: side },
  repos: accepted.repos.map((entry) => ({ ...entry, pullRequest: { ...GITHUB_PR, checks } })),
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
    [behind.cell, behind.primary?.id, behind.menu[0]?.id, behind.composer],
    [draftStep.cell, draftStep.primary?.id, draftStep.composer],
  ]).toEqual([
    ["change", "rebuild", "rebuild-merge", "none"],
    ["change", "accept", "none"],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/workCard.ts | "accept-installation": "github-settings", → "accept-installation": "accept-draft",
it("WSA-INSTALL: A connection ask opens GitHub settings for acceptance and the repository for other repairs, without accepting the change", () => {
  const detail = { ...accepted, ...standingLiterals.blockedGitHubDisconnected, next: null };
  const blocked = { ...change, detail, standing: detail.standing };
  for (const kind of ["accept-installation", "install", "resume-installation", "check"] as const) {
    const verdict = mergedVerdict({ state: "checked", ask: ask(kind) });
    const step = workStep({ ...blocked, ask: verdict.ask ?? null }, reader);
    expect(step.primary?.id).toBe(kind);
    const hold = offeredHold(
      listChangeWords(detail, reader)!,
      step,
      { kind: "nobody" },
      [],
      detail.standing,
    );
    expect(hold?.press && pressRoute(hold.press, { hold, repo: "code" })).toEqual(
      kind === "accept-installation"
        ? { to: "github-settings" }
        : { to: "open-repository", repo: "code" },
    );
  }
  const unknown = workStep({ ...blocked, ask: null }, reader);
  expect(unknown.primary).toBeUndefined();
});
