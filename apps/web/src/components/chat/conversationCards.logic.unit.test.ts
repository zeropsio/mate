import { engineRun } from "@t3tools/client-runtime/data/fixtures";
import {
  changeDetailLiteral,
  changeNoticeLiterals,
  navigationStandingLiteral,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { MessageId, TurnId } from "@t3tools/contracts";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { handedChanges } from "../../design/handed-work.fixtures";
import type { TimelineEntry } from "../../session-logic";
import { changeAnchor, rowCardAnchors } from "./conversationCards.logic";
import { deriveMessagesTimelineRows } from "./MessagesTimeline.logic";
import type { MessagesTimelineRow } from "./timelineRows/row";
import { type DrawnWork, drawsChangeCard, useDrawnWork } from "./drawnWork";
import { resultRows, type ResultFacts } from "./runResult.logic";
import { HandedResultFactsContext } from "./runResultFacts";
import { turnRunCards } from "./__fixtures__/runCards";

/** Where a conversation draws its runs' changes (`useDrawnWork`), from the facts handed to it. */
function conversationDrawn(
  rows: ReadonlyArray<MessagesTimelineRow>,
  facts: ResultFacts,
): DrawnWork | undefined {
  let drawn: DrawnWork | undefined;
  const Probe = () => {
    drawn = useDrawnWork(null, undefined, rows).drawn;
    return null;
  };
  renderToStaticMarkup(
    createElement(HandedResultFactsContext.Provider, { value: facts }, createElement(Probe)),
  );
  return drawn;
}

/** Draft #8 of the conversation's application, as its card is anchored. */
const eight = { appId: "app", number: 8 } as const;

const at = (time: string) => `2026-03-02T${time}:00.000Z`;
const turnId = TurnId.make("turn-filter");

const said = (
  id: string,
  time: string,
  role: "user" | "assistant",
  text: string,
): TimelineEntry => ({
  id,
  kind: "message",
  createdAt: at(time),
  message: {
    id: MessageId.make(id),
    role,
    text,
    turnId: role === "user" ? null : turnId,
    streaming: false,
    createdAt: at(time),
    updatedAt: at(time),
  },
});

/** The Draft the turn opened: a deploy that left change #8 of the shop's repository. */
const opened: TimelineEntry = {
  id: "open-draft",
  kind: "operation",
  createdAt: at("10:03"),
  operation: {
    key: "op:open-draft",
    kind: "deploy",
    phase: "done",
    anchorAt: at("10:03"),
    anchorActivityId: "activity-open-draft",
    settledAt: at("10:03"),
    turnId,
    subject: "stage",
    kicker: "Deploy · stage",
    voice: "Deploying to stage",
    voiceSource: "mate",
    statusWord: "Deployed",
    steps: [],
    links: [],
    callIds: ["call-open-draft"],
    target: { hostname: "stage" },
    hasResult: true,
    pullRequest: { number: 8 },
  },
};

// witness: apps/web/src/components/chat/conversationCards.logic.ts |     case "message": →     case "record":
it("CS13: A turn's change card is anchored to the row that draws it, the answer under whose words it stands, so a row of the Needs you list goes to that row and finds the card in it; breaks: the list goes to the turn's work line above a long answer, the card stays under the composer and never rings", () => {
  const timelineEntries = [
    said("ask-filter", "10:00", "user", "Hide the sold-out products from the shop."),
    opened,
    said("answer-filter", "10:05", "assistant", "The shop lists only what is in stock now."),
  ];
  const rows = deriveMessagesTimelineRows({
    runCards: turnRunCards(timelineEntries),
    isWorking: false,
    activeTurnStartedAt: null,
    mate: { name: "Lark", projectId: "p-lark" },
    timelineEntries,
  });
  const drawn: DrawnWork = () => ({ cards: [eight] });
  const holding = rows.filter((row) => rowCardAnchors(row, drawn).includes(changeAnchor(eight)));
  expect(holding.map((row) => row.id)).toEqual(["answer-filter"]);
});

// witness: apps/web/src/components/chat/cardAnchors.ts |   return `change:${change.appId}#${String(change.number)}`; →   return `change:#${String(change.number)}`;
it("CS-ANCHORAPP: A change's card is anchored by its application and its number, so a press on another application's Draft of the same number finds no row in this conversation; breaks: a link chip to another application's Draft #8, or the chip of a turn that worked on it before its Mate moved, scrolls to this application's #8 card", () => {
  const timelineEntries = [
    said("ask-filter", "10:00", "user", "Hide the sold-out products from the shop."),
    opened,
    said("answer-filter", "10:05", "assistant", "The shop lists only what is in stock now."),
  ];
  const rows = deriveMessagesTimelineRows({
    runCards: turnRunCards(timelineEntries),
    isWorking: false,
    activeTurnStartedAt: null,
    mate: { name: "Lark", projectId: "p-lark" },
    timelineEntries,
  });
  const drawn: DrawnWork = () => ({ cards: [eight] });
  const elsewhere = changeAnchor({ appId: "before-the-move", number: 8 });
  expect(rows.filter((row) => rowCardAnchors(row, drawn).includes(elsewhere))).toEqual([]);
});

/** A push of the turn's that left a change: of this application, or of another one's. */
const leftChange = (number: number, appId?: string): TimelineEntry => ({
  ...opened,
  id: `open-${String(number)}`,
  operation: {
    ...opened.operation,
    key: `op:open-${String(number)}`,
    callIds: [`call-open-${String(number)}`],
    pullRequest: appId === undefined ? { number } : { number, appId },
  },
});

/** An open Draft as HQ lists it, its Work verdict read from its detail. */
const openDraft = (number: number, extra: Pick<HqNavigationChange, "repos"> | object = {}) => {
  const listed = {
    ...navigationStandingLiteral(number, `Draft ${String(number)}`, standingLiterals.ready),
    ...extra,
  };
  const { work: _work, ...navigation } = listed;
  return { navigation, detail: changeDetailLiteral(listed) };
};

/** A change HQ closed unmerged, with or without a Board task. */
const closed = (number: number, extra: Pick<HqChange, "task"> | object = {}): HqChange => ({
  ...changeNoticeLiterals.closedOnGitHub,
  number,
  work: {
    key: `change:${String(number)}`,
    title: `Draft ${String(number)}`,
    state: "ended",
    stands: null,
  },
  ...extra,
});

// witness: apps/web/src/components/chat/conversationCards.logic.ts |   return drawn === undefined ? [] : drawn(outcome).cards.map(changeAnchor); →   return (outcome.cards ?? []).map(({ number }) => changeAnchor({ appId: "app", number }));
it("CS-CLAIMDRAWN: A conversation's row claims a change's card only where it draws that card, so a press on the change's number lands on a drawn card: a setup change's card is drawn and claimed as a Draft's, and a dropped Board task's change as its ended row, while a change of another application, one HQ lists nowhere and one whose Work verdict is not read are claimed by no row; breaks: the press scrolls to a row that draws nothing and the person is left with a dead press", () => {
  const holder = openDraft(8);
  const setup = openDraft(9, { repos: [{ repo: RECIPE_REPO, hasHead: true }] });
  const unread = openDraft(3);
  const timelineEntries = [
    said("ask-filter", "10:00", "user", "Hide the sold-out products from the shop."),
    ...[8, 4, 6, 9, 7, 3].map((number) => leftChange(number)),
    leftChange(5, "another-app"),
    said("answer-filter", "10:05", "assistant", "The shop lists only what is in stock now."),
  ];
  const rows = deriveMessagesTimelineRows({
    runCards: turnRunCards(timelineEntries),
    isWorking: false,
    activeTurnStartedAt: null,
    mate: { name: "Lark", projectId: "p-lark" },
    timelineEntries,
  });
  const facts: ResultFacts = {
    changes: handedChanges({
      groupId: "app",
      rows: [holder.navigation, setup.navigation, unread.navigation],
      ended: [
        holder.detail,
        setup.detail,
        closed(6, {
          task: {
            id: "t6",
            title: "Banner",
            source: { kind: "board", putBy: "ada", title: "Banner" },
          },
        }),
      ],
      mate: { id: "lark", name: "Lark", tint: "violet" },
      userId: "ada",
      people: { ada: "Ada" },
    }),
  };
  const parts = (row: MessagesTimelineRow) => (row.kind === "card" ? row.parts : [row]);
  const claimed = rows
    .flatMap(parts)
    .flatMap((row) => rowCardAnchors(row, conversationDrawn(rows, facts)));
  const drawn = rows.flatMap(parts).flatMap((row) => {
    const outcome =
      row.kind === "message" ? row.report : row.kind === "outcome" ? row.outcome : undefined;
    return outcome == null
      ? []
      : resultRows(outcome, facts).flatMap((drawnRow) =>
          drawnRow.change === undefined || !drawsChangeCard(drawnRow.change)
            ? []
            : [changeAnchor(drawnRow.change.link)],
        );
  });
  // Where, not in which order: a report groups its rows, those waiting on the person first.
  expect(claimed.toSorted()).toEqual(drawn.toSorted());
  expect(claimed).toEqual([
    changeAnchor(eight),
    changeAnchor({ appId: "app", number: 6 }),
    changeAnchor({ appId: "app", number: 9 }),
  ]);
});

/** The Mate offered a release mid-run, then went on working: an offer, nothing waits on it. */
const { pullRequest: _changeOpened, ...anOperation } = opened.operation;
const offered: TimelineEntry = {
  id: "offer-release",
  kind: "operation",
  createdAt: at("10:03"),
  operation: {
    ...anOperation,
    key: "op:offer-release",
    kind: "proposal",
    anchorAt: at("10:03"),
    anchorActivityId: "activity-offer-release",
    callIds: ["call-offer-release"],
    subject: "production",
    kicker: "Propose · production",
    voice: "Offering the release",
    statusWord: "Proposed",
    proposal: {
      id: "offer-v0.1.1",
      kind: "release.offer",
      summary: "Release v0.1.1 to production",
      params: { head: "4f".repeat(20), suggestion: "v0.1.1" },
    },
  },
};

const offerRows = (isWorking: boolean) => {
  const timelineEntries = [
    said("ask-offer", "10:00", "user", "Put the new opening hours live."),
    offered,
    ...(isWorking
      ? []
      : [said("answer-offer", "10:05", "assistant", "Release v0.1.1 is ready for you.")]),
  ];
  return deriveMessagesTimelineRows({
    runCards: turnRunCards(timelineEntries, isWorking),
    isWorking,
    activeTurnStartedAt: isWorking ? at("10:00") : null,
    mate: { name: "Lark", projectId: "p-lark" },
    timelineEntries,
  }).flatMap((row) => rowCardAnchors(row));
};

// witness: apps/web/src/components/chat/timelineRows/asks.logic.ts | if (atWork && item.operation.proposal → if (!atWork && item.operation.proposal
it("CS33: A release the Mate offers mid-run stands in the conversation only once that run stops working, under its answer; breaks: the release card stands under a run still working, as if the Mate were done", () => {
  expect(offerRows(true)).not.toContain("offer-v0.1.1");
  expect(offerRows(false)).toContain("offer-v0.1.1");
});

// witness: apps/web/src/components/chat/timelineRows/turns.logic.ts |       const name = input.runCards[turn.turnId ?? ""]?.agent; →       const name = input.runCards[turn.turnId ?? ""]?.openerMessageId;
it("CS-RUNAGENT: A turn's line names the agent its run's card names (`EngineRunCard.agent`), and a turn whose card names none says none; breaks: after a reload a turn written on Grok reads only its time, and after Load earlier turns the same turn reads on Grok", () => {
  const inTurn = (id: string, time: string, turn: string, text: string): TimelineEntry => {
    const entry = said(id, time, "assistant", text);
    return entry.kind === "message"
      ? { ...entry, message: { ...entry.message, turnId: TurnId.make(turn) } }
      : entry;
  };
  const timelineEntries = [
    said("ask-1", "10:00", "user", "Add a footer."),
    inTurn("answer-1", "10:01", "turn-1", "The footer is in."),
    said("ask-2", "10:02", "user", "Make it darker."),
    inTurn("answer-2", "10:03", "turn-2", "It is darker now."),
  ];
  const cards = turnRunCards(timelineEntries);
  const agents = deriveMessagesTimelineRows({
    runCards: { ...cards, "turn-2": { ...cards["turn-2"]!, agent: "Grok" } },
    isWorking: false,
    activeTurnStartedAt: null,
    mate: { name: "Lark", projectId: "p-lark" },
    timelineEntries,
  }).flatMap((row) => ("agent" in row && row.agent !== undefined ? [row.agent] : []));
  expect(agents).toEqual(["Grok"]);
});

// witness: apps/web/src/components/chat/timelineRows/tail.logic.ts |   if (input.compactingSince != null) { →   if (input.compactingSince === -1) {
it("CS-COMPACTING: While the engine summarises the earlier conversation on its own, the conversation's end says so on the line a typed /compact draws, its clock from when it began, and nothing works; once it ends the line goes; breaks: messages queued behind it wait under a conversation that shows nothing happening", () => {
  const since = Date.parse("2026-12-21T00:15:56.000Z");
  const rowsWith = (compactingSince: number | null) =>
    deriveMessagesTimelineRows({
      timelineEntries: [],
      runCards: {},
      isWorking: false,
      activeTurnStartedAt: null,
      compactingSince,
    });
  expect(rowsWith(since).at(-1)).toMatchObject({
    kind: "event",
    createdAt: "2026-12-21T00:15:56.000Z",
    event: { type: "command", command: { name: "compact" }, done: false },
  });
  expect(rowsWith(null).some((row) => row.kind === "event")).toBe(false);
});

// witness: apps/web/src/components/chat/conversation.logic.ts | Date.parse(entry.createdAt) < going → Date.parse(entry.createdAt) < going && going === Infinity
it("CS-PLAN: A plan the agent proposed stands in the conversation under its turn's card, before the words it closed with and whatever step followed it, also while a later turn of the card runs, and while its own turn runs it stays with the turn's work; breaks: the agent asks the person to review a plan folded away among its steps", () => {
  const planned = (isWorking: boolean, woken = false) => {
    const plan = said("plan", "10:02", "assistant", "# Plan: opening hours");
    const timelineEntries = [
      said("ask-plan", "10:00", "user", "Plan it first."),
      said("note", "10:01", "assistant", "Reading the page."),
      plan.kind === "message"
        ? { ...plan, message: { ...plan.message, plan: true as const } }
        : plan,
      { ...offered, operation: { ...anOperation, key: "op:step", callIds: ["call-step"] } },
      said("closing", "10:05", "assistant", "Tell me what to change."),
    ];
    const startedAt = Date.parse(at("10:06"));
    const next = engineRun("c1", 2, { startedAt, state: "running", end: null, endedAt: null });
    const cards = Object.entries(turnRunCards(timelineEntries, isWorking)).map(
      ([id, card]) => [id, woken ? { ...card, runs: [...card.runs, next] } : card] as const,
    );
    return deriveMessagesTimelineRows({
      runCards: Object.fromEntries(cards),
      isWorking: isWorking || woken,
      activeTurnStartedAt: isWorking ? at("10:00") : woken ? at("10:06") : null,
      mate: { name: "Lark", projectId: "p-lark" },
      timelineEntries,
    }).flatMap((row) => (row.kind === "message" ? [row.id] : []));
  };
  expect(planned(false)).toEqual(["ask-plan", "plan", "closing"]);
  expect(planned(false, true)).toEqual(["ask-plan", "plan", "closing"]);
  expect(planned(true)).not.toContain("plan");
});
