import { handOffers, now } from "@t3tools/shared/__fixtures__/changeOffers";
import { baseNote, baseNoteSummary } from "@t3tools/client-runtime/zerops";
import {
  baseStandingLiterals,
  changeDetailLiteral,
  changeNoticeLiterals,
  navigationStandingLiteral as navigationLiteral,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { changeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import { changeCard, type ChangeCardModel } from "@t3tools/client-runtime/zerops/work/changeCard";
import { changeButtons } from "@t3tools/client-runtime/zerops/work/changeReviewOffers";
import { processSteps } from "@t3tools/client-runtime/zerops/work/processSteps";
import { cardStanding } from "@t3tools/client-runtime/zerops/work/workCard";
import type { HqChange } from "@t3tools/shared/hqChanges";
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import { EnvironmentId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { handedChanges } from "../../design/handed-work.fixtures";
import { drawsChangeCard } from "./drawnWork";
import { DEV_SERVER_RUNS, type OutcomeModel } from "./conversation.logic";
import type { ZeropsOperation } from "@t3tools/client-runtime/zerops/model";
import {
  resultRow,
  chatStandingRow,
  replyPictures,
  resultReading,
  resultRows,
  type ResultFacts,
  type ResultPicture,
  type ResultRow,
  type ResultServiceNow,
} from "./runResult.logic";

const reader = {
  mateName: "Opal",
  mate: { id: "opal", name: "Opal", tint: "violet" },
  userId: "ada",
  person: () => "Ada",
  clock: () => "15:19",
} as const;

// witness: packages/client-runtime/src/data/projections/work/workReading.ts |         detail?.state === "merged" || →         (detail?.state === "merged" && detail.task == null) ||
it("CS8: A merged change navigation no longer lists keeps its row in the conversation when HQ links it to a Board task, so its card stands in the task's chapter; breaks: the work card vanishes from its chapter the moment Merge lands", () => {
  const merged = changeNoticeLiterals.merged;
  const task: NonNullable<HqChange["task"]> = {
    id: "t1",
    title: "Store a hidden flag",
    source: { kind: "board", putBy: "ada", title: "Store a hidden flag" },
  };
  const rowOf = (detail: HqChange) => {
    const changes = handedOf([], [detail]);
    return resultRow({ number: detail.number }, changes) !== null;
  };
  expect([rowOf({ ...merged, task }), rowOf(merged)]).toEqual([true, true]);
});

// witness: apps/web/src/components/chat/runResult.logic.ts |         : step.state === "ended" →         : step.state === "merged"
it("CS-DROPROW: A chat's change HQ closed without merging keeps its card as the ended row, saying how it ended, while a merged one keeps its card on the ladder; breaks: a dropped Draft leaves nothing in its conversation, whose last words still call it ready to accept", () => {
  const closed = changeNoticeLiterals.closedOnGitHub;
  const merged = changeNoticeLiterals.merged;
  const dropped = {
    ...closed,
    work: { key: "change:4", title: "Footer", state: "ended", stands: null },
  };
  const rowOf = (detail: HqChange) =>
    resultRow({ number: detail.number }, handedOf([], [detail]))?.change;
  const drawn = [rowOf(dropped as HqChange), rowOf(merged)].map((change) => [
    change?.ended,
    change?.status.word,
  ]);
  expect(drawn).toEqual([
    [{ word: "Closed on GitHub", opens: closed.number }, "Closed on GitHub"],
    [undefined, "not live yet"],
  ]);
});

/** What HQ says to Ada of Opal's changes in the application: its navigation rows and its detail. */
function handedOf(rows: ReadonlyArray<HqNavigationChange>, ended?: ReadonlyArray<HqChange>) {
  return handedChanges({
    groupId: "app",
    rows,
    ended,
    mate: reader.mate,
    userId: reader.userId,
    people: { ada: "Ada" },
    clock: reader.clock,
  });
}

/** Where a change's card in the conversation stands for Ada: its stop and its name; null: none. */
function cardStop(changes: NonNullable<ResultFacts["changes"]>, number: number) {
  const work = resultRow({ number }, changes)?.change?.work;
  if (work === undefined) throw new Error("no change row");
  const process = work.process;
  if (process === null) return null;
  const { stop, stopName } = cardStanding(process);
  return { stop, stopName };
}

/** Rolo's accepted Draft #3 as navigation lists it (no Work verdict), and its detail record. */
function navigationStandingLiteral(...args: Parameters<typeof navigationLiteral>) {
  const change = navigationLiteral(...args);
  return change;
}

const acceptedDraft = navigationStandingLiteral(
  3,
  "Watchlist UI",
  standingLiterals.mergeableAuthor,
);
const { work: _work, ...acceptedNavigation } = acceptedDraft;

/** Opal's setup change #9 as navigation lists it with its Work verdict, in HQ's standing. */
function setupChange(
  state: "making" | "checked",
  answer: Pick<HqNavigationChange, "standing" | "may" | "asks" | "next">,
): HqNavigationChange & Pick<HqChange, "work"> {
  const title = "Production for the shop: adds the api part";
  const move = answer.next?.move;
  const word =
    move === "wait-core"
      ? "judging"
      : move === "describe"
        ? "refused-mate"
        : move === "merge-main"
          ? "clash-mate"
          : move === "merge"
            ? "setup-mergeable"
            : move === "wait-setup"
              ? "waits-setup"
              : answer.next?.who === null
                ? "nobody-merges"
                : "refused-people";
  return {
    ...navigationStandingLiteral(9, title, answer),
    said: {
      ...handOffers(...(answer.may ?? []).filter((act) => act !== "end-task")),
      now: { ...now, word },
      facts: { side: "setup", ...(word === "waits-setup" && { related: 12 }) },
    },
    repos: [{ repo: RECIPE_REPO, hasHead: true }],
    work: { key: "c:9", title, state, stands: null, ask: null },
  };
}

/** The presses a card offers its reader. */
const offersOf = ({ press }: ChangeCardModel) =>
  press !== undefined && "offers" in press ? press.offers : [];

/** Where the card of a setup change stands for Ada: its stop, its steps, its presses, its tiles. */
function setupCard(rows: ReadonlyArray<HqNavigationChange>, details: ReadonlyArray<HqChange>) {
  const work = resultRow({ number: 9 }, handedOf(rows, details))?.change?.work;
  const process = work?.process;
  if (process == null) return null;
  const ada = { person: { id: "ada", name: "Ada" }, now: 0, clock: reader.clock };
  const card = changeCard(process, ada);
  const drop = work?.actions?.some((action) => action.press === "drop" && "write" in action);
  expect(drop).toBe(rows[0]?.may?.includes("drop") ?? false);
  const steps = processSteps(process, ada).steps;
  const last = steps.at(-1);
  return {
    stop: cardStanding(process).stopName,
    steps: steps.map((step) => `${step.key}:${step.kind === "step" ? step.mark : "you"}`),
    presses: offersOf(card).map(({ act }) => act),
    tiles: card.links !== undefined,
    // The last step's words where nobody presses it, and its remark.
    ...(last?.kind === "step" && last.act.endsWith("automatically") ? { says: last.act } : {}),
    ...(last?.kind === "step" && last.remark !== undefined ? { remark: last.remark } : {}),
  };
}

// witness: packages/client-runtime/src/zerops/work/changeWork.ts |     setup: isRecipeChange({ repos }), →     setup: false,
it("CS-SETUPCARD: A setup change a turn left keeps one card in its conversation through every moment HQ gives it, never as a Draft: HQ merging it by itself, HQ's merge waiting for the change that brings the setup it builds on with Merge exactly where HQ offers it, its Mate repairing it, the reader's Merge only where HQ asks them, the review HQ asks of what it can't land, its Mate gone or placed but never told, of the reader by name or among every eligible merger HQ names, or of another person, with Merge and Drop exactly where HQ offers the reader them, or HQ letting nobody merge it, which it says, with Drop exactly where HQ offers it, then merged; breaks: a setup change the Mate opened and described has no card, its card offers Accept, an Accepted step, a Preview check or a Preview that never builds, or a setup wait's Merge names nobody and stands where HQ offers no Merge, or a review asked of several mergers, or of another person, offers no Drop HQ offers, or one HQ lets nobody merge says nothing of it or offers no Drop HQ offers", () => {
  const open = (
    state: "making" | "checked",
    answer: Pick<HqNavigationChange, "standing" | "may" | "asks" | "next">,
  ) => {
    const listed = setupChange(state, answer);
    return setupCard([listed], [changeDetailLiteral(listed)]);
  };
  const plain = { draft: null, change: null };
  const mergeable = { draft: null, change: { kind: "mergeable" as const } };
  const waitsSetup = {
    draft: null,
    change: { kind: "merge-waits" as const, reason: "setup" as const, with: 12 },
  };
  const listed = setupChange("checked", { standing: mergeable, may: ["review"], asks: false });
  const merged: HqChange = {
    ...changeDetailLiteral(listed),
    state: "merged",
    standing: { draft: null, change: { kind: "merged", reason: "in Mate" } },
    mergedAt: "2026-01-15T08:20:00.000Z",
    work: {
      key: "c:9",
      title: listed.title,
      state: "merged",
      stands: {
        stage: true,
        release: "not-carried",
        reason: "not-production",
        liveIn: null,
        since: null,
      },
    },
  };
  expect([
    open("making", {
      standing: plain,
      may: ["review", "drop"],
      asks: false,
      next: { who: null, move: "wait-core" },
    }),
    open("making", {
      standing: plain,
      may: ["review", "drop"],
      asks: false,
      next: { who: "mate", move: "describe" },
    }),
    open("checked", {
      standing: { draft: null, change: { kind: "conflict", notice: "waiting" } },
      may: ["review", "drop"],
      asks: false,
      next: { who: "mate", move: "merge-main" },
    }),
    open("checked", {
      standing: mergeable,
      may: ["review", "drop"],
      asks: false,
      next: { who: null, move: "wait-core" },
    }),
    open("checked", {
      standing: mergeable,
      may: ["review", "merge", "drop"],
      asks: true,
      next: { who: ["ada"], move: "merge" },
    }),
    open("checked", {
      standing: mergeable,
      may: ["review", "drop"],
      asks: false,
      next: { who: "mergers", move: "merge" },
    }),
    open("checked", {
      standing: waitsSetup,
      may: ["review", "drop"],
      asks: false,
      next: { who: null, move: "wait-setup" },
    }),
    open("checked", {
      standing: waitsSetup,
      may: ["review", "merge", "drop"],
      asks: false,
      next: { who: null, move: "wait-setup" },
    }),
    open("checked", {
      standing: mergeable,
      may: ["review", "merge", "drop"],
      asks: true,
      next: { who: ["ada"], move: "review" },
    }),
    // Its Mate is placed but never told: HQ asks the same review, with Drop alone where it can't merge.
    open("making", {
      standing: plain,
      may: ["review", "drop"],
      asks: true,
      next: { who: ["ada"], move: "review" },
    }),
    open("checked", {
      standing: mergeable,
      may: ["review"],
      asks: true,
      next: { who: ["ada"], move: "review" },
    }),
    // Its Mate is gone with no owner to ask: HQ names every eligible merger, the reader among them.
    open("checked", {
      standing: mergeable,
      may: ["review", "merge", "drop"],
      asks: false,
      next: { who: ["bo", "ada"], move: "review" },
    }),
    open("making", {
      standing: plain,
      may: ["review", "drop"],
      asks: false,
      next: { who: ["bo", "ada"], move: "review" },
    }),
    // HQ asks another merger, its Mate's owner: the reader keeps what HQ offers them.
    open("checked", {
      standing: mergeable,
      may: ["review", "merge", "drop"],
      asks: false,
      next: { who: ["bo"], move: "review" },
    }),
    // Its Mate won't repair it and HQ lets nobody merge it: a review by nobody, and Drop only where HQ offers it.
    open("checked", {
      standing: mergeable,
      may: ["review", "drop"],
      asks: false,
      next: { who: null, move: "review" },
    }),
    open("checked", {
      standing: mergeable,
      may: ["review"],
      asks: false,
      next: { who: null, move: "review" },
    }),
    setupCard([], [merged]),
  ]).toEqual([
    {
      stop: "Draft",
      steps: ["build:done", "merge:running"],
      presses: [],
      tiles: false,
      says: "Merging automatically",
    },
    {
      stop: "Draft",
      steps: ["build:done", "fix:running", "merge:waiting"],
      presses: [],
      tiles: false,
      says: "Merges automatically",
    },
    {
      stop: "Pull request",
      steps: ["build:done", "fix:running", "merge:waiting"],
      presses: [],
      tiles: false,
      says: "Merges automatically",
    },
    {
      stop: "Pull request",
      steps: ["build:done", "merge:running"],
      presses: [],
      tiles: false,
      says: "Merging automatically",
    },
    { stop: "Pull request", steps: ["build:done", "merge:you"], presses: ["merge"], tiles: false },
    { stop: "Pull request", steps: ["build:done", "merge:waiting"], presses: [], tiles: false },
    {
      stop: "Pull request",
      steps: ["build:done", "merge:waiting"],
      presses: [],
      tiles: false,
      says: "Merges automatically",
      remark: "Lands once #12 is merged",
    },
    {
      stop: "Pull request",
      steps: ["build:done", "merge:waiting"],
      presses: ["merge"],
      tiles: false,
      says: "Merges automatically",
      remark: "Lands once #12 is merged",
    },
    {
      stop: "Pull request",
      steps: ["build:done", "merge:you"],
      presses: ["merge"],
      tiles: false,
    },
    {
      stop: "Draft",
      steps: ["build:done", "merge:waiting"],
      presses: [],
      tiles: false,
    },
    { stop: "Pull request", steps: ["build:done", "merge:waiting"], presses: [], tiles: false },
    {
      stop: "Pull request",
      steps: ["build:done", "merge:you"],
      presses: ["merge"],
      tiles: false,
    },
    {
      stop: "Draft",
      steps: ["build:done", "merge:waiting"],
      presses: [],
      tiles: false,
    },
    {
      stop: "Pull request",
      steps: ["build:done", "merge:you"],
      presses: ["merge"],
      tiles: false,
    },
    {
      stop: "Pull request",
      steps: ["build:done", "merge:waiting"],
      presses: [],
      tiles: false,
      remark: "Nobody here may merge it",
    },
    {
      stop: "Pull request",
      steps: ["build:done", "merge:waiting"],
      presses: [],
      tiles: false,
      remark: "Nobody here may merge it",
    },
    { stop: "main", steps: ["in-main:done", "stage-build:done"], presses: [], tiles: false },
  ]);
});

// witness: packages/client-runtime/src/data/projections/work/workReading.ts |   const work = change === undefined ? undefined : detail?.work; →   const work = navigation === undefined ? detail?.work : undefined;
it("CS28: An open change's card in the conversation stands where the Work verdict on its detail record stands, the record its pill and sheet read: an accepted Draft HQ checked stands In review; breaks: the card reads In progress with a bare Accept while the pill and the sheet say In review", () => {
  const changes = handedOf([acceptedNavigation], [changeDetailLiteral(acceptedDraft)]);
  expect(cardStop(changes, 3)).toEqual({ stop: 2, stopName: "Pull request" });
});

// witness: packages/client-runtime/src/data/projections/work/workReading.ts |         : detail?.state === "open" →         : detail?.state === "never"
it("CS-ENDING: A checked change navigation stops listing while its detail record still says it is open stays on its card, its Merge running in place until the record says how it ended; breaks: the card leaves the conversation for a moment as Merge lands, or shows Merge again, and the turn jumps under the reader", () => {
  const changes = handedOf([], [changeDetailLiteral(acceptedDraft)]);
  const work = resultRow({ number: 3 }, changes)?.change?.work;
  const process = work?.process;
  expect(process?.at).toBe("checked");
  expect(process?.at === "checked" ? process.merging : undefined).toBe(true);
});

// witness: packages/client-runtime/src/zerops/work/changeWork.ts |     step, →     step: { ...step, state: step.state ?? "making" },
it("CS29: An open change whose Work verdict is not read yet draws no stop and no step on its card, never In progress; breaks: an accepted Draft reads In progress with an Accept nobody may press until its detail arrives", () => {
  expect(cardStop(handedOf([acceptedNavigation]), 3)).toBeNull();
});

/** A Draft's card in the conversation, as Ada reads it: its head and its Accept step. */
function draftCard(change: HqNavigationChange, authorUserId: string) {
  const work = chatStandingRow({ ...change, authorUserId }, "app", reader)?.change?.work;
  if (work === undefined) throw new Error("no work card");
  const process = work.process;
  if (process === null) throw new Error("no moment");
  const cardReader = { person: work.reader, now: 0, clock: () => "15:19" };
  const head = cardStanding(process);
  const accept = processSteps(process, cardReader).steps.at(-1);
  return { head, accept };
}

// witness: packages/client-runtime/src/zerops/work/changeWork.ts |     ...(change.heldBy === undefined ? {} : { heldBy: change.heldBy }), →     ...(change.heldBy !== undefined ? {} : { heldBy: change.heldBy }),
it("CS19: A Draft another Draft holds stands on its author's card in the conversation as a waiting row that says the Draft holding it, naming nobody, with no Accept, and its head does not wait on the author; breaks: the author is drawn an Accept HQ refuses, on work that was combined into another Draft", () => {
  const [held] = baseStandingLiterals.combinedChildren;
  if (held === undefined) throw new Error("no held Draft");
  const { head, accept } = draftCard(held, "ada");
  expect({
    kind: accept?.kind,
    mark: accept?.kind === "step" ? accept.mark : undefined,
    act: accept?.kind === "step" ? accept.act : undefined,
    actor: accept?.kind === "step" ? accept.actor : undefined,
    presses: accept?.kind === "step" ? accept.presses : undefined,
    waits: head?.waits,
  }).toEqual({
    kind: "step",
    mark: "waiting",
    act: baseNoteSummary(baseNote({ heldBy: baseStandingLiterals.combinedDraft.number })),
    actor: undefined,
    presses: [],
    waits: false,
  });
});

// witness: apps/web/src/components/chat/runResult.logic.ts |   const carried = fold?.carried === true ? fold : undefined; →   const carried = fold;
it("CS-HELDCARD: A Draft another open Draft holds keeps its card in the conversation, its own, read through the application's folds, and its card is no ended row; breaks: an open Draft folded into another loses its card, and its number leads nowhere the conversation draws", () => {
  const { combinedDraft } = baseStandingLiterals;
  const [held] = baseStandingLiterals.combinedChildren;
  if (held === undefined) throw new Error("no held Draft");
  const changes = handedOf(
    [combinedDraft, held],
    [changeDetailLiteral(combinedDraft), changeDetailLiteral(held)],
  );
  const change = resultRow({ number: held.number }, changes)?.change;
  expect({
    drawn: change === undefined ? false : drawsChangeCard(change),
    ended: change?.ended,
    at: change?.work.process?.at,
  }).toEqual({ drawn: true, ended: undefined, at: "draft" });
});

// witness: apps/web/src/components/chat/runResult.logic.ts | opens: foldLead(number, carried), → opens: number,
it("CS-CARRIEDROW: A change another change's landing carried, once HQ settled it, stays in the turn that left it as the ended row, standing at Merged and opening that change; until HQ settles it, the Draft reads as HQ stands it, held, its card standing; breaks: the change's card vanishes from its turn when the landing settles, or its ended row opens the closed change instead of the one its work went out with", () => {
  const draft = navigationStandingLiteral(7, "Colours", standingLiterals.ready);
  const holder = {
    ...changeDetailLiteral(navigationStandingLiteral(8, "Filter", standingLiterals.ready)),
    state: "merged" as const,
    mergedAt: "2026-12-16T10:00:00Z",
  } satisfies HqChange;
  const closed = {
    ...changeDetailLiteral(draft),
    state: "closed" as const,
    closedAt: "2026-12-16T10:01:00Z",
    landedWith: 8,
  } satisfies HqChange;
  const settled = resultRow({ number: 7 }, handedOf([], [closed, holder]))?.change;
  const unsettled = resultRow(
    { number: 7 },
    handedOf([{ ...draft, heldBy: 8 }], [changeDetailLiteral({ ...draft, heldBy: 8 }), holder]),
  )?.change;
  // The row stands at Merged, never the dropped mark, and opens the change that carried it.
  expect(
    [settled?.ended, unsettled?.ended].map((ended) => ended && [ended.stop, ended.opens]),
  ).toEqual([[3, 8], undefined]);
  expect(
    [settled, unsettled].map((change) => change !== undefined && drawsChangeCard(change)),
  ).toEqual([true, true]);
});

// witness: packages/client-runtime/src/zerops/work/changeFold.ts |       const gone = !listed.has(change.landedWith); →       const gone = false;
it("CS-CARRIERGONE: A change whose carrier HQ no longer lists keeps its row at Merged, and its number opens the change itself; breaks: the press opens Change unavailable, or the row says Dropped of work that is on main", () => {
  const closed = {
    ...changeDetailLiteral(navigationStandingLiteral(7, "Colours", standingLiterals.ready)),
    state: "closed" as const,
    closedAt: "2026-12-16T10:01:00Z",
    landedWith: 8,
  } satisfies HqChange;
  const ended = resultRow({ number: 7 }, handedOf([], [closed]))?.change?.ended;
  expect([ended?.stop, ended?.opens]).toEqual([3, 7]);
});

// witness: packages/client-runtime/src/zerops/work/processSteps.ts |   if (work.accepts.length > 0) return { kind: "reader", accepts: work.accepts }; →   if (owns && work.accepts.length > 0) return { kind: "reader", accepts: work.accepts };
it("CS20: A reader HQ offers a Draft's Accept who did not author it gets the Accept on its card in the conversation, their own step with Accept as its filled press, and its head waits on them; breaks: the reader HQ asks to accept sees only a row waiting on the author", () => {
  const { head, accept } = draftCard(
    navigationStandingLiteral(31, "Phone menu", standingLiterals.ready),
    "sam",
  );
  expect({
    kind: accept?.kind,
    filled:
      accept?.kind === "person" ? accept.presses.filter(({ look }) => look === "primary") : [],
    waits: head?.waits,
  }).toMatchObject({ kind: "person", filled: [{ act: "accept-draft" }], waits: true });
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | label: accept.label, → label: "Accept",
it("CS31: The card and sheet keep the order and labels of the offered Accepts.", () => {
  /** The Accepts Ada's card and her sheet offer on one HQ record: the card's main press first. */
  const offers = (answer: Parameters<typeof navigationStandingLiteral>[2]) => {
    const record = { ...navigationStandingLiteral(32, "Phone taps", answer), authorUserId: "ada" };
    const work = chatStandingRow(record, "app", reader)?.change?.work;
    if (work === undefined) throw new Error("no work card");
    const process = work.process;
    if (process === null) throw new Error("no moment");
    const card = offersOf(
      changeCard(process, { person: work.reader, now: 0, clock: () => "15:19" }),
    ).filter(({ act }) => act === "accept-draft" || act === "accept-merge");
    // The sheet accepts the Draft's described revision: HQ answers it on the detail record.
    const detail = {
      ...changeDetailLiteral(record),
      revision: { heads: { web: "b".repeat(40) }, text: "phone taps", state: "ready" as const },
    };
    const sheet = changeButtons(detail, changeReviewLook(detail, undefined), {
      mate: reader.mateName,
      reader: reader.userId,
      person: reader.person,
      now: 0,
    }).writes.filter(({ press }) => press === "accept" || press === "accept-merge");
    const sheetWords = Object.fromEntries(sheet.map(({ press, label }) => [press, label]));
    return {
      card: card.map(({ act }) => act),
      words: card.map(({ act, label }) => [
        label,
        sheetWords[act === "accept-draft" ? "accept" : act],
      ]),
    };
  };
  const stepByStep = offers(standingLiterals.readyAcceptFirst);
  const mergesByItself = offers(standingLiterals.readyMergeFirst);
  const same = (words: ReadonlyArray<ReadonlyArray<string | undefined>>) =>
    words.every(([card, sheet]) => card === sheet);
  expect({
    stepByStep: stepByStep.card,
    mergesByItself: mergesByItself.card,
    sameWords: same(stepByStep.words) && same(mergesByItself.words),
  }).toEqual({
    stepByStep: ["accept-draft", "accept-merge"],
    mergesByItself: ["accept-merge", "accept-draft"],
    sameWords: true,
  });
});

// witness: packages/client-runtime/src/zerops/changeWords.ts | case "rule-stopped": → case "rule-paused":
it("CS32: A Draft whose rule stopped its automatic Accept is no failed check: its card says the rule stopped it, with no cross, and keeps the Accept HQ offers the reader, with Let it try again; breaks: the card says the check failed and offers only to ask its Mate to fix it", () => {
  const stopped = navigationStandingLiteral(
    33,
    "Rule stop",
    standingLiterals.ruleStoppedWithResume,
  );
  const record = {
    ...stopped,
    said: {
      ...standingLiterals.ruleStoppedWithResume.said,
      now: {
        ...standingLiterals.ruleStoppedWithResume.said.now,
        word: "rule-stopped",
        label: "Rule stopped",
      },
    },
    authorUserId: "ada",
  };
  const work = chatStandingRow(record, "app", reader)?.change?.work;
  if (work === undefined) throw new Error("no work card");
  const process = work.process;
  if (process === null) throw new Error("no moment");
  const card = changeCard(process, { person: work.reader, now: 0, clock: () => "15:19" });
  expect({ status: card.status, presses: offersOf(card).map(({ act }) => act) }).toEqual({
    status: {
      says: "Rule stopped.",
      short: { says: "Rule stopped" },
    },
    presses: ["accept-draft", "try-again"],
  });
});

// witness: apps/web/src/components/chat/runResult.logic.ts |     (outcome.cards?.length ?? 0) > 0 && →     (outcome.cards?.length ?? 0) === 0 &&
it("CS30: A reply whose run left a change draws no page its run checked under its words, only the files the Mate looked at: the change's card under it carries the site's one picture; breaks: the reply draws a small picture of the Draft's site and the card right under it draws the same site again", () => {
  const draft = chatStandingRow(
    navigationStandingLiteral(2, "Weather dashboard", standingLiterals.ready),
    "app",
    reader,
  );
  if (draft === null) throw new Error("no change row");
  const pictures: ReadonlyArray<ResultPicture> = [
    {
      kind: "check",
      key: "take-1",
      src: "mate-asset:take-1",
      caption: "/",
      page: "apppool-75ef-4001.prg1.zerops.app/",
      device: null,
      failed: false,
      ratio: 1.6,
      label: "/ in the browser",
    },
    { kind: "file", key: "file-1", path: "shots/home.png", name: "home.png", label: "home.png" },
  ];
  const read = handedOf([
    navigationStandingLiteral(2, "Weather dashboard", standingLiterals.ready),
  ]);
  const keys = (cards: ReadonlyArray<{ readonly number: number }>, rows: ReadonlyArray<object>) =>
    replyPictures(pictures, { cards }, { changes: read }, rows).map(({ key }) => key);
  expect([keys([{ number: 2 }], [draft]), keys([], [])]).toEqual([
    ["file-1"],
    ["take-1", "file-1"],
  ]);
});

// witness: apps/web/src/components/chat/runResult.logic.ts |     (facts.changes === undefined || rows.some((row) => row.change !== undefined)); →     (facts.changes !== undefined && rows.some((row) => row.change !== undefined));
it("CS-PICTUREFIRST: A reply whose run recorded a change leaves the pages it checked to the change's card from its first paint, before HQ answers, and keeps them only once HQ, read, lists none of its changes; breaks: a reloaded reply shows the check's screenshot under its words and takes it back when HQ's answer names the change", () => {
  const pictures = [
    { kind: "check", key: "take-1" },
    { kind: "file", key: "file-1" },
  ] as const;
  const keys = (changes: ResultFacts["changes"]) =>
    replyPictures(pictures, { cards: [{ number: 2 }] }, { changes }, []).map(({ key }) => key);
  expect([keys(undefined), keys(handedOf([]))]).toEqual([["file-1"], ["take-1", "file-1"]]);
});

// witness: apps/web/src/components/chat/runResult.logic.ts |       (facts.changes === undefined || changesUnread( →       (facts.changes !== undefined || changesUnread(
it("CS-REPORTREADS: A run's report reads until the facts it draws are read — the services where it lists one left running, HQ's changes where it recorded a change, the Mate's runs report where it draws part tiles — and reads nothing outside a Zerops project or once they are read; breaks: a reloaded report is drawn, then grows a change card or drops a deleted service under the reader", () => {
  const mate = { projectId: "opal", groupId: "app" };
  const service: OutcomeModel["live"][number] = {
    hostname: "appdev",
    tone: "ok",
    word: "Dev server running",
    url: null,
    at: "2026-12-01T10:00:00Z",
    failure: null,
  };
  const later: OutcomeModel["later"] = {
    services: [],
    tasks: [],
    pages: [],
    views: [],
    files: [],
    answered: false,
  };
  const services = new Map();
  const changes = handedOf([]);
  const tiles = { drawn: true, read: false };
  const none = { drawn: false, read: false };
  expect([
    resultReading({ live: [service], later }, { mate }, none),
    resultReading({ live: [service], later }, { mate, services }, none),
    resultReading({ live: [service], later: { ...later, services: ["appdev"] } }, { mate }, none),
    resultReading({ live: [], later, cards: [{ number: 2 }] }, { mate }, none),
    resultReading({ live: [], later, cards: [{ number: 2 }] }, { mate, changes }, none),
    resultReading({ live: [], later }, { mate }, none),
    resultReading({ live: [], later }, { mate }, tiles),
    resultReading({ live: [], later }, { mate }, { drawn: true, read: true }),
    resultReading({ live: [service], later, cards: [{ number: 2 }] }, {}, tiles),
  ]).toEqual([true, false, false, true, false, false, true, false, false]);
});

// witness: apps/web/src/components/chat/runResult.logic.ts |       (facts.changes === undefined || changesUnread(outcome.cards ?? [], facts).length > 0)) || →       (facts.changes === undefined)) ||
it("CS-REPORTDETAIL: A run's report that recorded a change reads until HQ's detail has read that change, not only HQ's open changes, and is read once the detail holds it; breaks: a conversation opens with a merged change's reply bare, then its card and its #N grow under the reader", () => {
  const mate = { projectId: "opal", groupId: "app" };
  const later: OutcomeModel["later"] = {
    services: [],
    tasks: [],
    pages: [],
    views: [],
    files: [],
    answered: false,
  };
  const none = { drawn: false, read: false };
  const outcome = { live: [], later, cards: [{ number: acceptedDraft.number }] };
  expect([
    resultReading(outcome, { mate, changes: handedOf([acceptedDraft]) }, none),
    resultReading(
      outcome,
      { mate, changes: handedOf([acceptedDraft], [changeDetailLiteral(acceptedDraft)]) },
      none,
    ),
  ]).toEqual([true, false]);
});

/** A builder's run that worked its crew's piece 1. */
const CREW_RUN: OutcomeModel = {
  key: "run-1",
  turnKey: "turn-1",
  live: [],
  landed: [],
  checks: null,
  pictures: [],
  created: [],
  notDone: [],
  planLeft: [],
  changes: [],
  crewTask: { number: 1, title: "Gift wrap" },
  activity: [],
  later: { services: [], tasks: [], pages: [], views: [], files: [], answered: false },
};

// witness: apps/web/src/components/chat/runResult.logic.ts |       ? { tryIt: { environmentId: crew.environmentId, crewId: crew.crewId, handle: now.owner } } →       ? { tryIt: { environmentId: crew.environmentId, crewId: "", handle: now.owner } }
it("CS-CREWPIECE: A builder's finished piece in its own conversation offers Review and Try it on the crew that holds it, by name; breaks: on a Mate with several crews, Try it and the sheet's Accept reach the Mate's first crew, which has no such crewmate or piece, and refuse", () => {
  const [row] = resultRows(CREW_RUN, {
    crew: {
      environmentId: EnvironmentId.make("env-opal"),
      crewId: "docs",
      tasks: new Map([[1, { id: "task-1", state: "ready", yours: true, owner: "theo" }]]),
    },
  });
  expect([
    row?.action?.kind === "review" && row.action.target.kind === "crew-task"
      ? row.action.target.crewId
      : null,
    row?.tryIt?.crewId,
  ]).toEqual(["docs", "docs"]);
});

// witness: apps/web/src/components/chat/runResult.logic.ts | if (!now.yours) return null; → if (false) return null;
it("CS-CREWPIECEGOESIN: A builder's finished piece that its run or an earlier Accept lands by itself is no row of its run's result; breaks: it stands there as Ready to land, among what waits for the person, while they have nothing to press", () => {
  const rows = (yours: boolean) =>
    resultRows(CREW_RUN, {
      crew: {
        environmentId: EnvironmentId.make("env-opal"),
        crewId: "docs",
        tasks: new Map([[1, { id: "task-1", state: "ready", yours, owner: "theo" }]]),
      },
    }).map(({ words }) => words);
  expect([rows(true), rows(false)]).toEqual([["Ready to land"], []]);
});

// witness: apps/web/src/components/chat/runResult.logic.ts |   if (now?.pool === true && (stands === "stopped" || stands === "stopping")) { →   if (false) {
it("CS-POOLASLEEP: A dev pool a run left running that has since gone to sleep stands asleep in its report, with nothing to fix or open; breaks: every pool that sleeps reads Stopped in red with Ask its Mate to fix it", () => {
  const left: OutcomeModel["live"][number] = {
    hostname: "webpool",
    tone: "ok",
    word: "Deployed",
    url: "https://webpool-1.example.app",
    at: "2026-12-10T19:00:00Z",
    failure: null,
  };
  const outcome: OutcomeModel = {
    key: "outcome:t1",
    turnKey: "t1",
    live: [left],
    landed: [],
    checks: null,
    pictures: [],
    created: [],
    notDone: [],
    planLeft: [],
    changes: [],
    crewTask: null,
    activity: [],
    later: { services: [], tasks: [], pages: [], views: [], files: [], answered: false },
    cards: [],
  };
  const stopped = (pool: boolean): ResultFacts => ({
    services: new Map([
      ["webpool", { status: "STOPPED", since: "2026-12-10T20:45:00Z", versionAt: null, pool }],
    ]),
  });
  const [asleep] = resultRows(outcome, stopped(true)).filter((row) => row.service === "webpool");
  expect(asleep).toMatchObject({ mark: "asleep", words: "Asleep", action: null, url: null });
});

// witness: apps/web/src/components/chat/runResult.logic.ts | (stands === "failed" || stands === "stopped" || stands === "empty") → (stands === "failed" || stands === "stopped")
it("CS-STOPPEDRESTS: A service a run left running that somebody has stopped since stands Stopped in grey with nothing to fix, while one that failed or holds nothing is broken with its fix; breaks: a service a person stopped on purpose alarms in red and asks its Mate to repair it", () => {
  const outcome: OutcomeModel = {
    key: "outcome:t1",
    turnKey: "t1",
    live: [
      {
        hostname: "webstage",
        tone: "ok",
        word: "Deployed",
        url: "https://webstage-1.example.app",
        at: "2026-12-10T19:00:00Z",
        failure: null,
      },
    ],
    landed: [],
    checks: null,
    pictures: [],
    created: [],
    notDone: [],
    planLeft: [],
    changes: [],
    crewTask: null,
    activity: [],
    later: { services: [], tasks: [], pages: [], views: [], files: [], answered: false },
    cards: [],
  };
  const now = (status: ResultServiceNow["status"]) => {
    const since = "2026-12-10T20:45:00Z";
    const [row] = resultRows(outcome, {
      services: new Map([["webstage", { status, since, versionAt: null, pool: false }]]),
    }).filter(({ service }) => service === "webstage");
    return [row?.group, row?.tone, row?.words, row?.action?.kind ?? null];
  };
  expect(
    (["STOPPED", "SERVICE_STOPPED", "ACTION_FAILED", "READY_TO_DEPLOY"] as const).map((word) =>
      now(word),
    ),
  ).toEqual([
    ["running", "muted", "Stopped", null],
    ["running", "muted", "Stopped", null],
    ["broken", "failed", "Action failed", "fix"],
    ["broken", "failed", "Ready to deploy", "fix"],
  ]);
});

// witness: apps/web/src/components/chat/runResult.logic.ts |       tone: persons ? "failed" : "muted", →       tone: "failed",
it("CS-RUNFAILQUIET: A step of the run that did not work, a deploy it left failing or a push that did not go through, is a plain grey line with no press, and only a failure the person alone can fix stays broken; breaks: the report raises a red alarm and offers Ask its Mate to fix it for a failure its Mate saw and answered", () => {
  const failing = (hostname: string, forPerson: boolean): OutcomeModel["live"][number] => ({
    hostname,
    tone: "failed",
    word: "Deploy failed",
    url: null,
    at: "2026-12-20T11:00:00Z",
    failure: {
      reason: "The build ended with an error",
      at: "2026-12-20T11:00:00Z",
      logLines: [],
      ...(forPerson ? { forPerson: true as const } : {}),
    },
  });
  const outcome: OutcomeModel = {
    key: "outcome:t3",
    turnKey: "t3",
    live: [failing("appdev", false), failing("apidev", true)],
    landed: [],
    checks: null,
    pictures: [],
    created: [],
    notDone: [{ key: "op:push-1", subject: "appdev", word: "Push failed", reason: null }],
    planLeft: [],
    changes: [],
    crewTask: null,
    activity: [],
    later: { services: [], tasks: [], pages: [], views: [], files: [], answered: false },
    cards: [],
  };
  const look = (row: ResultRow | undefined) => [row?.group, row?.tone, row?.action?.kind ?? null];
  const rows = resultRows(outcome);
  expect([
    look(rows.find((row) => row.key === "service:appdev")),
    look(rows.find((row) => row.key === "not-done:op:push-1")),
    look(rows.find((row) => row.key === "service:apidev")),
  ]).toEqual([
    ["running", "muted", null],
    ["running", "muted", null],
    ["broken", "failed", null],
  ]);
});

// witness: apps/web/src/components/chat/runResult.logic.ts |     const own = pages.filter((page) => !page.failed && owners.get(page) === service.hostname); →     const own = pages.filter((page) => owners.get(page) === service.hostname);
it("CS-FAILEDCHECKQUIET: A page check that stayed failed adds nothing to the run's report, whether its page belongs to a service or not: no row, no page to open, no tool's error; breaks: a grey \"Browser check · Failed on iPhone 12\" row opening the page with the browser tool's timeout under it, or a failed check counted as its service's own check", () => {
  const failedCheck = (subject: string): ZeropsOperation => ({
    key: `op:browser:${subject}`,
    kind: "browser",
    phase: "failed",
    anchorAt: "2026-12-21T10:00:00.000Z",
    settledAt: "2026-12-21T10:00:40.000Z",
    anchorActivityId: `browser:${subject}`,
    turnId: "t4",
    subject,
    kicker: "Browser check",
    voice: "Checking the page.",
    voiceSource: "mate",
    statusWord: "Check failed",
    steps: [],
    links: [],
    callIds: [`browser:${subject}`],
    hasResult: true,
    deviceName: "iPhone 12",
    browserSummary: {
      stepCount: 1,
      failedStep: {
        id: "device",
        label: "set device iPhone 12",
        state: "failed",
        stateLabel: "Failed",
        note: "agent-browser got no answer within its client's read limit (30 s)",
      },
      errorCount: 0,
      failedRequestCount: 0,
      line: "",
    },
  });
  const outcome: OutcomeModel = {
    key: "outcome:t4",
    turnKey: "t4",
    live: [
      {
        hostname: "appdev",
        tone: "ok",
        word: DEV_SERVER_RUNS,
        url: null,
        at: "2026-12-21T09:59:00Z",
        failure: null,
      },
    ],
    landed: [],
    checks: {
      count: 2,
      views: 2,
      failures: 2,
      takes: [
        failedCheck("https://appdev-1f3c-3000.prg1.zerops.app/"),
        failedCheck("https://shop.example.com/"),
      ],
    },
    pictures: [],
    created: [],
    notDone: [],
    planLeft: [],
    changes: [],
    crewTask: null,
    activity: [],
    later: { services: [], tasks: [], pages: [], views: [], files: [], answered: false },
    cards: [],
  };
  expect(resultRows(outcome)).toEqual([]);
});

// witness: apps/web/src/components/chat/runResult.logic.ts |   for (const name of outcome.created.flatMap((subject) => subject.split(/,\s*/u))) { →   for (const name of outcome.created) {
it("CS-CREATEDPART: A run's report draws each service the run created as a part of its own, by its name, as it draws one it left running; breaks: a created service reads as a loose dot row under the part tiles, or two created together read as one part named after both", () => {
  const outcome: OutcomeModel = {
    key: "outcome:t2",
    turnKey: "t2",
    live: [],
    landed: [],
    checks: null,
    pictures: [],
    created: ["mailpit, cache"],
    notDone: [],
    planLeft: [],
    changes: [],
    crewTask: null,
    activity: [],
    later: { services: [], tasks: [], pages: [], views: [], files: [], answered: false },
    cards: [],
  };
  expect(resultRows(outcome).map((row) => [row.service, row.words])).toEqual([
    ["mailpit", "Created"],
    ["cache", "Created"],
  ]);
});
