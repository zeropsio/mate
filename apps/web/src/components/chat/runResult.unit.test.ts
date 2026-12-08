import { baseNote, baseNoteSummary } from "@t3tools/client-runtime/zerops";
import {
  baseStandingLiterals,
  changeDetailLiteral,
  changeNoticeLiterals,
  navigationStandingLiteral,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { changeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import { changeCard } from "@t3tools/client-runtime/zerops/work/changeCard";
import { changeReviewWriteOffers } from "@t3tools/client-runtime/zerops/work/changeReviewOffers";
import { processSteps } from "@t3tools/client-runtime/zerops/work/processSteps";
import {
  changeWorkProcess,
  workCardHead,
  workStanding,
} from "@t3tools/client-runtime/zerops/work/workCard";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import { expect, it } from "vite-plus/test";

import {
  changeRow,
  chatStandingRow,
  replyPictures,
  type ResultFacts,
  type ResultPicture,
} from "./runResult.logic";

const reader = { mateName: "Opal", userId: "ada", person: () => "Ada", clock: () => "15:19" };

// witness: apps/web/src/components/chat/runResult.logic.ts |         detail?.state === "merged" || (detail?.task == null && detail?.state === "closed") →         detail?.task == null && (detail?.state === "merged" || detail?.state === "closed")
it("CS8: A merged change navigation no longer lists keeps its row in the conversation when HQ links it to a Board task, so its card stands in the task's chapter, and a dropped task change has none; breaks: the work card vanishes from its chapter the moment Merge lands", () => {
  const merged = changeNoticeLiterals.merged;
  const task: NonNullable<HqChange["task"]> = {
    id: "t1",
    title: "Store a hidden flag",
    source: { kind: "board", putBy: "ada", title: "Store a hidden flag" },
  };
  const rowOf = (detail: HqChange) => {
    const changes: NonNullable<ResultFacts["changes"]> = {
      groupId: "app",
      rows: [],
      ended: [detail],
      reader,
    };
    return changeRow({ repository: detail.repo, number: detail.number }, changes) !== null;
  };
  expect([
    rowOf({ ...merged, task }),
    rowOf(merged),
    rowOf({ ...merged, state: "closed", task }),
  ]).toEqual([true, true, false]);
});

/** Where a change's card in the conversation stands for Ada: its stop and its name; null: none. */
function cardStop(changes: NonNullable<ResultFacts["changes"]>, number: number) {
  const work = changeRow({ repository: "web", number }, changes)?.change?.work;
  if (work === undefined) throw new Error("no change row");
  const process = changeWorkProcess(
    { mate: { id: "opal", name: "Opal", tint: "violet" }, owner: work.owner },
    work.facts,
  );
  if (process === null) return null;
  const { stop, stopName } = workStanding(process, {
    person: work.reader,
    now: 0,
    clock: () => "",
  });
  return { stop, stopName };
}

/** Rolo's accepted Draft #3 as navigation lists it (no Work verdict), and its detail record. */
const acceptedDraft = navigationStandingLiteral(
  3,
  "Watchlist UI",
  standingLiterals.mergeableAuthor,
);
const { work: _work, ...acceptedNavigation } = acceptedDraft;

// witness: apps/web/src/components/chat/runResult.logic.ts |   const work = change === undefined ? undefined : detail?.work; →   const work = navigation === undefined ? detail?.work : undefined;
it("CS28: An open change's card in the conversation stands where the Work verdict on its detail record stands, the record its pill and sheet read: an accepted Draft HQ checked stands In review; breaks: the card reads In progress with a bare Accept while the pill and the sheet say In review", () => {
  const changes = {
    groupId: "app",
    rows: [acceptedNavigation],
    ended: [changeDetailLiteral(acceptedDraft)],
    reader,
  };
  expect(cardStop(changes, 3)).toEqual({ stop: 2, stopName: "In review" });
});

// witness: apps/web/src/components/chat/runResult.logic.ts |       work: work === undefined || work === "unknown" ? undefined : work, →       work: work === undefined || work === "unknown" ? "making" : work,
it("CS29: An open change whose Work verdict is not read yet draws no stop and no step on its card, never In progress; breaks: an accepted Draft reads In progress with an Accept nobody may press until its detail arrives", () => {
  expect(cardStop({ groupId: "app", rows: [acceptedNavigation], reader }, 3)).toBeNull();
});

/** A Draft's card in the conversation, as Ada reads it: its head and its Accept step. */
function draftCard(change: HqNavigationChange, authorUserId: string) {
  const work = chatStandingRow({ ...change, authorUserId }, "app", reader)?.change?.work;
  if (work === undefined) throw new Error("no work card");
  const process = changeWorkProcess(
    { mate: { id: "opal", name: "Opal", tint: "violet" }, owner: work.owner },
    work.facts,
  );
  if (process === null) throw new Error("no moment");
  const cardReader = { person: work.reader, now: 0, clock: () => "15:19" };
  const head = workCardHead({ place: "chat", title: change.title, process }, cardReader).line;
  const accept = processSteps(process, cardReader).steps.at(-1);
  return { head, accept };
}

// witness: apps/web/src/components/chat/runResult.logic.ts |       ...(change.heldBy === undefined ? {} : { heldBy: change.heldBy }), →       ...(change.heldBy !== undefined ? {} : { heldBy: change.heldBy }),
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

// witness: apps/web/src/components/chat/runResult.logic.ts |       accepts: draftAccepts(presses, pressContext), →       accepts: draftAccepts(presses, pressContext).slice(0, 1),
it("CS31: A Draft's card in the conversation offers the reader the Accepts its sheet offers on the same HQ record, Accept and Accept and merge where HQ offers both, in the sheet's order and words, HQ's first filled; breaks: the card drops the Accept and merge the sheet offers, so the person must open the sheet to accept and merge in one press", () => {
  /** The Accepts Ada's card and her sheet offer on one HQ record, in the order each draws them. */
  const offers = (answer: Parameters<typeof navigationStandingLiteral>[2]) => {
    const record = { ...navigationStandingLiteral(32, "Phone taps", answer), authorUserId: "ada" };
    const work = chatStandingRow(record, "app", reader)?.change?.work;
    if (work === undefined) throw new Error("no work card");
    const process = changeWorkProcess(
      { mate: { id: "opal", name: "Opal", tint: "violet" }, owner: work.owner },
      work.facts,
    );
    if (process === null) throw new Error("no moment");
    const card = changeCard(
      process,
      { person: work.reader, now: 0, clock: () => "15:19" },
      { number: 32, app: "web", production: true, stage: false },
    ).presses.filter(({ act }) => act === "accept-draft" || act === "accept-merge");
    // The sheet accepts the Draft's described revision: HQ answers it on the detail record.
    const detail = {
      ...changeDetailLiteral(record),
      revision: { head: "b".repeat(40), text: "phone taps", state: "ready" as const },
    };
    const sheet = changeReviewWriteOffers(detail, changeReviewLook(detail, undefined), {
      mateName: "Opal",
      nameOf: () => undefined,
    }).writes.filter(({ press }) => press === "accept" || press === "accept-merge");
    return {
      card: card.map(({ act, look }) => [act, look]),
      sheet: sheet.map(({ press }) => press),
      words: card.map(({ label }) => label),
      sheetWords: sheet.map(({ label }) => label),
    };
  };
  const stepByStep = offers(standingLiterals.readyAcceptFirst);
  const mergesByItself = offers(standingLiterals.readyMergeFirst);
  expect([stepByStep, mergesByItself]).toEqual([
    {
      card: [
        ["accept-draft", "primary"],
        ["accept-merge", "secondary"],
      ],
      sheet: ["accept", "accept-merge"],
      words: stepByStep.sheetWords,
      sheetWords: stepByStep.sheetWords,
    },
    {
      card: [
        ["accept-merge", "primary"],
        ["accept-draft", "secondary"],
      ],
      sheet: ["accept-merge", "accept"],
      words: mergesByItself.sheetWords,
      sheetWords: mergesByItself.sheetWords,
    },
  ]);
});

// witness: apps/web/src/components/chat/runResult.logic.ts |   return rows.some((row) => row.change !== undefined) →   return rows.some((row) => row.change === undefined)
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
      page: "apppool-3d0d-4001.prg1.zerops.app/",
      device: null,
      failed: false,
      ratio: 1.6,
      label: "/ in the browser",
    },
    { kind: "file", key: "file-1", path: "shots/home.png", name: "home.png", label: "home.png" },
  ];
  const keys = (rows: Parameters<typeof replyPictures>[1]) =>
    replyPictures(pictures, rows).map(({ key }) => key);
  expect([keys([draft]), keys([])]).toEqual([["file-1"], ["take-1", "file-1"]]);
});
