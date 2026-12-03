/**
 * The Board in a conversation: Send's split with **Put on board**, the board ask card from the
 * proposal to the task it becomes (its row following the task: queued, in progress by the pool or
 * a person's Mate, asking its putter with the answer field, Draft, merged, stopped), a
 * taken task's own chat — its header with Done and Release, and its card saying where it came from
 * (a conversation, or the Board itself) — and, in the Mate's conversation, a Take whose
 * conversation did not open, with Open its conversation.
 *
 * Served by the dev server at `/design-board.html` (`?theme=dark`; `?state=<name>` draws one state
 * alone). Open it at the owner's 1786 × 1000; the column is the conversation's 760 px.
 *
 * Fixtures only. Nothing here ships — `design-board.html` is not `index.html`, and no route imports
 * this module.
 */
import type { ConversationSource, MateTaskSource } from "@t3tools/contracts";
import { taskAnswerInputs } from "@t3tools/client-runtime/data/fixtures";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import { StrictMode, type ReactNode } from "react";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { createRoot } from "react-dom/client";

import type { AskState } from "~/components/ask/ask.logic";
import { ComposerPrimaryActions } from "~/components/chat/ComposerPrimaryActions";
import { ComposerPutOnBoardButton } from "~/components/chat/ComposerPutOnBoardButton";
import { NoticeLine } from "~/components/chat/ConversationRows";
import { BarFrame } from "./taskColumnHarness";
import { strandedTakeNotice } from "~/components/chat/conversationNotices";
import { MateTaskBarView, TaskChapterView, TaskHeadingEnd } from "~/components/zerops/MateTaskCard";
import { BoardAskCardView } from "~/components/zerops/board/BoardAskCard";
import { TaskLeadMark } from "~/components/zerops/board/TaskLine";
import {
  taskHolderWords,
  taskLife,
  type TaskProposal,
} from "~/components/zerops/board/taskLife.logic";
import { Button } from "~/components/ui/button";
import { BoardPlanCardView } from "~/components/zerops/board/BoardPlanCard";
import { useBoardWaits } from "~/zerops/useTaskSourceSettings";
import {
  boardAskState,
  boardPlanState,
  planNeedsWords,
} from "~/components/zerops/board/boardAsk.logic";
import {
  boardOf,
  type BoardContext,
  type BoardRow,
} from "~/components/zerops/projectAutomation/taskBoard.logic";
import type { TaskSession } from "~/zerops/taskSession.logic";
import type { BoardFace } from "~/zerops/useBoardTasks";
import "../index.css";
import { minutesAgo as ago, NOW } from "./time.fixtures";
import { legacyStateElement } from "./mount";
import { projectApp, projectEvidence, projectFixtureOrg } from "./project-page.fixtures";

const params = new URLSearchParams(location.search);
const STATE = params.get("state");
const nothing = () => {};

/** A made-up plant shop: Mara's Lark proposes, Rhea's Moss takes, Wren is the pool's. */
const ME = "u-mara";
const PEOPLE: Readonly<Record<string, string>> = { [ME]: "Mara", "u-rhea": "Rhea" };
const FACES: Readonly<Record<string, BoardFace>> = {
  "p-lark": { name: "Lark", tint: "violet", shape: "gem" },
  "p-moss": { name: "Moss", tint: "rose", shape: "seal" },
  "p-wren": { name: "Wren", tint: "sky", shape: "pick" },
};
const TITLE = "Offer gift wrapping at checkout";
const BRIEF =
  "Let a shopper add gift wrapping to any order at checkout, for a flat €3.\n\nShow it as a checkbox under the delivery options, carry it into the order summary and the confirmation e-mail, and add it to the order export. Keep the price in one setting so the shop can change it.";
const SOURCE: ConversationSource = {
  kind: "conversation",
  putBy: ME,
  mateProjectId: "p-lark",
  conversationId: "c-lark",
  title: TITLE,
};

const task = (patch: Partial<HqAppTask>): HqAppTask => ({
  id: "50",
  title: TITLE,
  label: "a conversation",
  url: null,
  state: "queued",
  mate: null,
  position: 1,
  requestedBy: null,
  createdAt: ago(3),
  startedAt: null,
  endedAt: null,
  spentUsd: null,
  workedMs: null,
  detail: null,
  change: null,
  pullRequest: null,
  link: null,
  source: SOURCE,
  brief: BRIEF,
  taker: null,
  ...patch,
});

/** The task's row as the card reads it from the Board, in Mara's words. */
function rowOf(
  record: HqAppTask,
  waits: BoardContext["waits"],
  released?: "unreleased" | "live",
  working?: boolean,
): BoardRow {
  const lanes = boardOf([record], NOW, {
    appId: "plant-shop",
    ...(waits === undefined ? {} : { waits }),
    ...(released === undefined
      ? {}
      : { released: () => (released === "live" ? ("live" as const) : ("waiting" as const)) }),
    openChanges: [
      { repo: "shop", number: 47, standing: { draft: { kind: "ready" }, change: null } },
      {
        repo: "shop",
        number: 46,
        standing: { draft: { kind: "ready" }, change: null },
        acceptedVersion: { number: 2, head: "4be1c0d", title: TITLE, acceptedAt: ago(20) },
      },
    ],
    viewerId: ME,
    personName: (userId) => PEOPLE[userId],
    mateName: (projectId) => FACES[projectId]?.name,
    ...(working === undefined ? {} : { working: () => working }),
  }).lanes;
  const row = Object.values(lanes).flat()[0];
  if (row === undefined) throw new Error("no row");
  return row;
}

const POOL = { kind: "pool" as const, mateProjectId: "p-wren" };
const WREN = { projectId: "p-wren", name: "Wren" };
const QUEUED = task({});
const AT_WORK = task({
  state: "working",
  mate: WREN,
  taker: POOL,
  startedAt: ago(12),
  workedMs: 11 * 60_000,
});
const ASKING = task({
  state: "waiting",
  mate: WREN,
  taker: POOL,
  startedAt: ago(20),
  detail: "Should gift wrapping be offered on orders that ship to a pickup point too?",
  history: [
    { kind: "asked", at: ago(16), question: "One wrapping style, or a choice of three?" },
    { kind: "answered", at: ago(14) },
    {
      kind: "asked",
      at: ago(6),
      question: "Should gift wrapping be offered on orders that ship to a pickup point too?",
    },
  ],
});
const TAKEN = task({
  state: "taken",
  taker: { kind: "person", userId: "u-rhea", mateProjectId: "p-moss" },
  takenAt: ago(40),
  startedAt: ago(40),
});
const REVIEW = task({
  state: "review",
  taker: { kind: "person", userId: "u-rhea", mateProjectId: "p-moss" },
  takenAt: ago(5 * 60),
  startedAt: ago(5 * 60),
  change: { repo: "shop", number: 47 },
});
const MERGED = task({
  state: "merged",
  mate: WREN,
  taker: POOL,
  endedAt: ago(90),
  change: { repo: "shop", number: 48 },
  pullRequest: { number: 48, url: "https://github.com/fernhill/plant-shop/pull/48" },
});
const STOPPED = task({ state: "stopped", endedAt: ago(30), detail: "Mara stopped it." });
/** Taken by Mara into Lark, the Mate whose conversation proposed it. */
const TAKEN_HERE = task({
  state: "taken",
  taker: { kind: "person", userId: ME, mateProjectId: "p-lark" },
  takenAt: ago(4),
  startedAt: ago(4),
});
/** Lark's crew builds it: 9 of 17 pieces added, or stopped on a question for Mara. */
const CREW_AT_WORK = task({
  ...TAKEN_HERE,
  progress: { state: "working", done: 9, total: 17, at: ago(1) },
});
const CREW_ASKS = task({
  ...TAKEN_HERE,
  progress: { state: "waiting", done: 9, total: 17, at: ago(1) },
});
/** Wren's Draft, then accepted: ready to merge. */
const POOL_DRAFT = task({
  state: "review",
  mate: WREN,
  taker: POOL,
  startedAt: ago(60),
  change: { repo: "shop", number: 47 },
});
const POOL_READY = task({ ...POOL_DRAFT, change: { repo: "shop", number: 46 } });
/** Merged and live in production, as the release standing says it. */
const LIVE = task({ ...MERGED, state: "merged", endedAt: ago(200) });
/** Put from a GitHub issue: no person behind it. */
const FROM_ISSUE = task({
  source: {
    kind: "github-issue",
    repo: "fernhill/plant-shop",
    number: 44,
    url: "https://github.com/fernhill/plant-shop/issues/44",
    author: "nova-dev",
    title: TITLE,
  },
  label: "fernhill/plant-shop#44",
  position: 2,
});
const HERE_SESSION: TaskSession = {
  status: "taken",
  taskId: "50",
  stoppable: false,
  workedMs: null,
  spentUsd: null,
  change: null,
  pullRequest: null,
};
/** Its presses from the conversation it was proposed in: Mark done, Put back, its panel. */
const HERE_ACTS = {
  board: { groupId: "acme-store", taskId: "50" },
  onDone: nothing,
  onRelease: nothing,
} as const;
/** Put by Mara from this very conversation. */
const HERE = { words: "Put on board by you", here: true } as const;

const OPEN = {
  state: "open" as const,
  put: { kind: "idle" as const },
  refusal: null,
  by: null,
  at: null,
};
/** On the Board: its card's asking is told; where the task stands is its line's. */
const PUT: AskState = boardAskState({ ...OPEN, state: "put" });

interface CardState {
  readonly id: string;
  readonly title: string;
  readonly state: AskState;
  /** Before the Board holds it: its proposal as it stands. */
  readonly proposal?: TaskProposal;
  readonly editable?: boolean;
  readonly record?: HqAppTask;
  readonly question?: "open" | "sent" | "refused";
  /** Where its change stands in production, for a merged task. */
  readonly released?: "unreleased" | "live";
  /** How the reader's menu draws the Mate that has it; absent: the menu does not list it. */
  readonly face?: "working" | "needs" | "idle";
  /** The Board offers Take into this conversation's Mate: the card's one press. */
  readonly takeable?: boolean;
  /** Taken into this conversation's Mate: the card heads the task here, its presses the head's. */
  readonly head?: TaskSession;
  /** Its own task title in place of the harness's one: a title that wraps. */
  readonly taskTitle?: string;
}

const CARDS: ReadonlyArray<CardState> = [
  {
    id: "waiting",
    title: "Proposed: its brief's first lines, Put on board and Edit",
    state: boardAskState(OPEN),
    proposal: "asking",
    editable: true,
  },
  {
    id: "putting",
    title: "Put on board pressed",
    state: boardAskState({ ...OPEN, put: { kind: "working", verb: "task-put" } }),
    proposal: "putting",
    editable: true,
  },
  {
    id: "refused",
    title: "HQ refused the put",
    state: boardAskState({
      ...OPEN,
      put: { kind: "failed", words: "That task is no longer on the Board." },
    }),
    proposal: "refused",
    editable: true,
  },
  {
    id: "queued",
    title: "On the Board, next in line: Take it into this Mate",
    state: PUT,
    record: QUEUED,
    takeable: true,
  },
  {
    id: "issue",
    title: "From a GitHub issue, 2nd in line: the issue's mark where a person's face stands",
    state: PUT,
    record: FROM_ISSUE,
  },
  {
    id: "pool",
    title: "An automated Mate at work: Wren took it",
    state: PUT,
    record: AT_WORK,
    face: "working",
  },
  {
    id: "asks",
    title: "Wren asks you: the answer field",
    state: PUT,
    record: ASKING,
    question: "open",
    face: "needs",
  },
  {
    id: "answered",
    title: "Answer sent",
    state: PUT,
    record: ASKING,
    question: "sent",
    face: "needs",
  },
  {
    id: "answer-refused",
    title: "Answer refused",
    state: PUT,
    record: ASKING,
    question: "refused",
    face: "needs",
  },
  {
    id: "taken",
    title: "A colleague's Mate has it: Rhea's Moss, at rest",
    state: PUT,
    record: TAKEN,
    face: "idle",
  },
  {
    id: "taken-unlisted",
    title: "A colleague's Mate your menu does not list: a neutral face",
    state: PUT,
    record: TAKEN,
  },
  {
    id: "taken-here",
    title: "Taken here, Lark at work: the head's ··· beside the title",
    state: PUT,
    record: TAKEN_HERE,
    face: "working",
    head: HERE_SESSION,
  },
  {
    id: "taken-here-answered",
    title: "Taken here, Lark answered it without a change: Mark done at the card's end",
    state: PUT,
    record: TAKEN_HERE,
    face: "idle",
    head: { ...HERE_SESSION, answered: true },
  },
  {
    id: "wrap-press",
    title: "A title that wraps, with a press: its ··· beside the press at the card's end",
    state: PUT,
    record: TAKEN_HERE,
    face: "idle",
    head: { ...HERE_SESSION, answered: true },
    taskTitle:
      "Give the landing pages an error popover template so a failed GitHub sign-up shows its error",
  },
  {
    id: "wrap-quiet",
    title: "A title that wraps, no press: its ··· alone at the card's end",
    state: PUT,
    record: MERGED,
    taskTitle:
      "Give the landing pages an error popover template so a failed GitHub sign-up shows its error",
  },
  {
    id: "crew",
    title: "Lark's crew at work: 9 of 17 pieces added",
    state: PUT,
    record: CREW_AT_WORK,
    face: "working",
    head: HERE_SESSION,
  },
  {
    id: "crew-asks",
    title: "Lark's crew waits on you",
    state: PUT,
    record: CREW_ASKS,
    face: "needs",
    head: HERE_SESSION,
  },
  {
    id: "review",
    title: "A Draft to look at: Moss linked its work",
    state: PUT,
    record: REVIEW,
    face: "idle",
  },
  {
    id: "pool-draft",
    title: "Wren's Draft: Review",
    state: PUT,
    record: POOL_DRAFT,
    face: "idle",
  },
  {
    id: "ready",
    title: "Accepted: ready to merge",
    state: PUT,
    record: POOL_READY,
    face: "idle",
  },
  {
    id: "merged",
    title: "Merged, waiting for the next release",
    state: PUT,
    record: MERGED,
    released: "unreleased",
  },
  {
    id: "live",
    title: "Live",
    state: PUT,
    record: LIVE,
    released: "live",
  },
  {
    id: "merged-unknown",
    title: "Merged, nothing says whether it went live: its line ends at Merged",
    state: PUT,
    record: MERGED,
  },
  { id: "stopped", title: "Stopped", state: PUT, record: STOPPED },
  {
    id: "not-now",
    title: "Not now",
    state: boardAskState({ ...OPEN, state: "declined", by: "Mara", at: "15:04" }),
    proposal: "declined",
  },
];

function Card({ card }: { readonly card: CardState }) {
  const record = card.record;
  const waits = useBoardWaits();
  const row =
    record === undefined || card.proposal !== undefined
      ? null
      : rowOf(record, waits, card.released, card.face === "working");
  const face = row?.holder == null ? undefined : FACES[row.holder.projectId];
  const listed = card.face !== undefined;
  const life = taskLife({
    proposal: card.proposal ?? null,
    row,
    holder: face?.name ?? null,
  });
  const view = (head: { readonly press: ReactNode; readonly menu: ReactNode } | null) => (
    <BoardAskCardView
      brief={BRIEF}
      editable={card.editable === true}
      life={life}
      mark={
        <TaskLeadMark
          board="mark"
          face={listed ? face : undefined}
          holderWords={row === null ? null : taskHolderWords(row, face?.name ?? null)}
          row={row}
          size={20}
          state={card.face ?? "idle"}
        />
      }
      menu={head?.menu}
      onBoard={row === null ? null : { groupId: "plant-shop", taskId: row.id }}
      onBrief={nothing}
      onNotNow={nothing}
      onOpenTask={record === undefined ? undefined : nothing}
      onPut={nothing}
      onTitle={nothing}
      press={
        head !== null ? (
          head.press
        ) : card.takeable === true ? (
          <Button onClick={nothing} size="sm" variant="secondary">
            Take
          </Button>
        ) : row?.status === "review" ? (
          <Button onClick={nothing} size="sm" variant="secondary">
            Review
          </Button>
        ) : null
      }
      putBy={
        row === null
          ? { kind: "mate", face: FACES["p-lark"]! }
          : { kind: "origin", origin: row.origin }
      }
      question={
        row === null || row.question === null || row.act === undefined
          ? null
          : {
              asker: face?.name ?? "Its Mate",
              question: row.question,
              act: row.act,
            }
      }
      ready
      requestId={`board-${card.id}`}
      state={card.state}
      title={card.taskTitle ?? TITLE}
    />
  );
  if (card.head === undefined) return view(null);
  return (
    <TaskHeadingEnd
      acts={HERE_ACTS}
      origin={HERE}
      parts={view}
      quiet
      session={card.head}
      task={card.taskTitle === undefined ? SOURCE : { ...SOURCE, title: card.taskTitle }}
    />
  );
}

function cardView(card: CardState) {
  const view = <Card card={card} />;
  if (card.question === undefined || card.record === undefined) return view;
  const appId = "plant-shop";
  const taskId = card.record.id;
  const askedAt = ago(6);
  const commits =
    card.question === "open"
      ? []
      : taskAnswerInputs(
          { orgId: projectFixtureOrg, appId },
          taskId,
          askedAt,
          card.question === "sent"
            ? { kind: "sent" }
            : { kind: "refused", words: "That task moved meanwhile. Look at the Board again." },
        );
  return legacyStateElement(
    view,
    projectEvidence({
      apps: [
        projectApp(appId, "Plant Shop", { asksYou: [{ appId, taskId, title: TITLE, askedAt }] }),
      ],
      commits,
      viewerId: ME,
    }),
  );
}

/** Lark's plan for gift cards: modelled first, then sold, then emailed after both. */
const PLAN = [
  {
    key: "model",
    title: "Model gift cards in the database",
    brief:
      "Add a gift card with a code, an amount, a balance and who it is for. Codes are unique and hard to guess.",
    needs: [],
  },
  {
    key: "sell",
    title: "Sell gift cards at checkout",
    brief: "Offer gift cards of €25, €50 and €100 as products, and issue the card on payment.",
    needs: ["model"],
  },
  {
    key: "email",
    title: "Email each gift card to its recipient",
    brief:
      "Send the card's code and amount to the recipient the buyer named, on the day they chose.",
    needs: ["model", "sell"],
  },
];
const PLAN_KEYS = PLAN.map((task) => task.key);
const planTask = (id: string, at: number, patch: Partial<HqAppTask>): HqAppTask =>
  task({
    id,
    title: PLAN[at]?.title ?? "",
    brief: PLAN[at]?.brief ?? "",
    source: { ...SOURCE, title: PLAN[at]?.title ?? "" },
    ...patch,
  });
/** On the board: the first at work by the pool's Wren, the others held on what comes before. */
const PLAN_ON_BOARD = [
  planTask("70", 0, {
    state: "working",
    mate: WREN,
    taker: POOL,
    startedAt: ago(9),
    workedMs: 8 * 60_000,
  }),
  planTask("71", 1, {
    state: "held",

    needs: [{ taskId: "70", state: "waiting" }],
  }),
  planTask("72", 2, {
    state: "held",

    needs: [
      { taskId: "70", state: "waiting" },
      { taskId: "71", state: "waiting" },
    ],
  }),
];
/** Later: the first merged, the second taken by Rhea, the third still held on the second. */
const PLAN_LATER = [
  planTask("70", 0, {
    state: "merged",
    mate: WREN,
    taker: POOL,
    endedAt: ago(50),
    change: { repo: "shop", number: 51 },
    pullRequest: { number: 51, url: "https://github.com/fernhill/plant-shop/pull/51" },
  }),
  planTask("71", 1, {
    state: "taken",
    taker: { kind: "person", userId: "u-rhea", mateProjectId: "p-moss" },
    takenAt: ago(30),
    startedAt: ago(30),
    needs: [{ taskId: "70", state: "met" }],
  }),
  planTask("72", 2, {
    state: "held",

    needs: [
      { taskId: "70", state: "met" },
      { taskId: "71", state: "waiting" },
    ],
  }),
];

/** The plan's tasks as the card follows them, read from the whole Board as the card reads it. */
function planRows(records: ReadonlyArray<HqAppTask>): ReadonlyArray<BoardRow> {
  const lanes = boardOf(records, NOW, {
    viewerId: ME,
    personName: (userId) => PEOPLE[userId],
    mateName: (projectId) => FACES[projectId]?.name,
  }).lanes;
  const all = Object.values(lanes).flat();
  return records.flatMap((record) => all.filter((row) => row.id === record.id));
}

function PlanCard({
  id,
  state,
  records,
  reading = false,
}: {
  readonly id: string;
  readonly state: AskState;
  /** Put: its tasks on the Board; absent while it waits. */
  readonly records?: ReadonlyArray<HqAppTask>;
  /** Put, its tasks not read yet (a reload): each stands as its row's shape. */
  readonly reading?: boolean;
}) {
  const rows = records === undefined ? null : planRows(records);
  return (
    <BoardPlanCardView
      appName="Plant Shop"
      editable={rows === null && !reading}
      mateName="Lark"
      onBrief={nothing}
      onNotNow={nothing}
      onPut={nothing}
      onTitle={nothing}
      put={records !== undefined || reading}
      ready
      requestId={`plan-${id}`}
      state={state}
      tasks={PLAN.map((task, at) => {
        const row = rows?.[at];
        return {
          key: task.key,
          title: task.title,
          brief: task.brief,
          after: planNeedsWords(task.needs, PLAN_KEYS),
          task:
            row === undefined
              ? null
              : {
                  row,
                  face: row.holder === null ? undefined : FACES[row.holder.projectId],
                  question: null,
                  onOpen: nothing,
                },
        };
      })}
    />
  );
}

const planPut = (records: ReadonlyArray<HqAppTask>): AskState =>
  boardPlanState({ ...OPEN, state: "put", tasks: planRows(records) });

const PLAN_STATES = [
  {
    id: "plan-waiting",
    title: "A plan proposed: three tasks in order, each title and brief to read and change",
    view: <PlanCard id="waiting" state={boardPlanState({ ...OPEN, tasks: [] })} />,
  },
  {
    id: "plan-putting",
    title: "The plan's Put on board pressed: all of it or none",
    view: (
      <PlanCard
        id="putting"
        state={boardPlanState({ ...OPEN, put: { kind: "working", verb: "task-plan" }, tasks: [] })}
      />
    ),
  },
  {
    id: "plan-refused",
    title: "HQ refused the plan",
    view: (
      <PlanCard
        id="refused"
        state={boardPlanState({
          ...OPEN,
          put: {
            kind: "failed",
            words:
              "Tasks of this plan wait for each other, so it cannot go on the Board. Ask the Mate to propose it again.",
          },
          tasks: [],
        })}
      />
    ),
  },
  {
    id: "plan-reading",
    title: "On the board after a reload, its tasks not read yet: each stands as its row's shape",
    view: (
      <PlanCard
        id="reading"
        reading
        state={boardPlanState({ ...OPEN, state: "put", tasks: [null, null, null] })}
      />
    ),
  },
  {
    id: "plan-on-board",
    title: "On the board: the first at work, the others held on what comes before",
    view: <PlanCard id="on-board" records={PLAN_ON_BOARD} state={planPut(PLAN_ON_BOARD)} />,
  },
  {
    id: "plan-later",
    title: "Later: the first merged, the second taken by Rhea, the third held on it",
    view: <PlanCard id="later" records={PLAN_LATER} state={planPut(PLAN_LATER)} />,
  },
];

/** A taken task's chat: its header's pill with Done and Release, and its card at the top. */
const TAKEN_SESSION: TaskSession = {
  status: "taken",
  taskId: "50",
  stoppable: false,
  workedMs: null,
  spentUsd: null,
  change: null,
  pullRequest: null,
};
const TAKEN_SOURCE: MateTaskSource = { ...SOURCE, putBy: "u-rhea", mateProjectId: "p-moss" };
/** Where the taken task's panel opens on its Board. */
const TAKEN_ON_BOARD = { groupId: "acme-store", taskId: "50" } as const;
/** A taken task's presses, from its chat: Mark done, Put back, and its panel on the Board. */
const TAKEN_ACTS = { board: TAKEN_ON_BOARD, onDone: nothing, onRelease: nothing } as const;
/** The same task once its taker's Mate linked a Draft. */
const TAKEN_IN_REVIEW: TaskSession = {
  ...TAKEN_SESSION,
  status: "review",
  linkedStanding: "making",
  change: { repo: "shop", number: 47 },
};
/** A task Rhea put on the Board itself (New task): no conversation behind it. */
const TAKEN_FROM_BOARD: MateTaskSource = { kind: "board", putBy: "u-rhea", title: TITLE };

function Composer({ board, empty = false }: { readonly board: boolean; readonly empty?: boolean }) {
  return (
    <div className="flex items-center justify-end gap-2 rounded-card border border-border bg-card px-3 py-2">
      <span className="me-auto text-body text-muted-foreground">
        {empty ? "Ask Moss anything" : "Offer gift wrapping at checkout"}
      </span>
      {board ? <ComposerPutOnBoardButton disabled={empty} onPress={nothing} /> : null}
      <ComposerPrimaryActions
        away={null}
        compact={false}
        hasSendableContent={!empty}
        isConnecting={false}
        isPreparingWorktree={false}
        isRunning={false}
        isSendBusy={false}
        onImplementPlanInNewThread={nothing}
        onInterrupt={nothing}
        onPreviousPendingQuestion={nothing}
        pendingAction={null}
        promptHasText={!empty}
        sendDisabledReason={null}
        showPlanFollowUpPrompt={false}
        unavailableAgentName={null}
      />
    </div>
  );
}

const STATES: ReadonlyArray<{
  readonly id: string;
  readonly title: string;
  readonly view: ReactNode;
}> = [
  { id: "composer", title: "Send, with Put on board beside it", view: <Composer board /> },
  {
    id: "composer-empty",
    title: "An empty draft: Put on board held back, its tooltip still there",
    view: <Composer board empty />,
  },
  {
    id: "composer-plain",
    title: "Send where the Mate cannot put on a Board",
    view: <Composer board={false} />,
  },
  ...CARDS.map((card) => ({
    id: `card-${card.id}`,
    title: `Card: ${card.title}`,
    view: cardView(card),
  })),
  ...PLAN_STATES,
  {
    id: "taken",
    title:
      "A task taken in from another chat: its card, Mark done and Put back, and where it came from",
    view: (
      <div className="grid gap-3">
        <TaskChapterView
          acts={TAKEN_ACTS}
          origin={{ words: "Put on board by Rhea in Moss’s chat", onOpen: nothing }}
          session={TAKEN_SESSION}
          task={TAKEN_SOURCE}
          text={`${TITLE}\n\n${BRIEF}`}
        />
        <BarFrame>
          <MateTaskBarView acts={TAKEN_ACTS} session={TAKEN_SESSION} task={TAKEN_SOURCE} />
        </BarFrame>
      </div>
    ),
  },
  {
    id: "taken-board",
    title: "A task taken in from the Board itself: its card, who put it, no chat to go back to",
    view: (
      <div className="grid gap-3">
        <TaskChapterView
          acts={TAKEN_ACTS}
          origin={{ words: "Put on board by Rhea" }}
          session={TAKEN_SESSION}
          task={TAKEN_FROM_BOARD}
          text={`${TITLE}\n\n${BRIEF}`}
        />
      </div>
    ),
  },
  {
    id: "stranded",
    title: "Where a Take lands, its conversation not opened: Open its conversation",
    view: (
      <NoticeLine
        notice={strandedTakeNotice({
          taskId: "t-stranded",
          title: TITLE,
          opening: false,
          open: nothing,
        })}
      />
    ),
  },
  {
    id: "stranded-opening",
    title: "Where a Take lands, its conversation opening",
    view: (
      <NoticeLine
        notice={strandedTakeNotice({
          taskId: "t-stranded",
          title: TITLE,
          opening: true,
          open: nothing,
        })}
      />
    ),
  },
  {
    id: "taken-review",
    title: "A taken task's chat, with a Draft",
    view: (
      <div className="grid gap-3">
        <TaskChapterView
          acts={TAKEN_ACTS}
          onOpenChange={nothing}
          origin={{ words: "Put on board by you" }}
          session={TAKEN_IN_REVIEW}
          task={{ ...SOURCE }}
          text={`${TITLE}\n\n${BRIEF}`}
        />
        <BarFrame>
          <MateTaskBarView acts={TAKEN_ACTS} session={TAKEN_IN_REVIEW} task={SOURCE} />
        </BarFrame>
      </div>
    ),
  },
];

function Harness() {
  const states = STATE === null ? STATES : STATES.filter((state) => state.id === STATE);
  return (
    <div className="min-h-screen bg-background p-8 text-foreground">
      <div className="mx-auto grid w-full content-start gap-8" style={{ maxWidth: 760 }}>
        {states.map((state) => (
          <section className="grid content-start gap-3" data-state={state.id} key={state.id}>
            <h2 className="text-caption font-medium tracking-wide text-muted-foreground uppercase">
              {state.title}
            </h2>
            {state.view}
          </section>
        ))}
      </div>
    </div>
  );
}

// The links the task's surfaces draw (to its Board) need a router; nothing here navigates.
const router = createRouter({
  routeTree: createRootRoute({ component: Harness }),
  history: createMemoryHistory({ initialEntries: ["/"] }),
});

const host = document.getElementById("design");
if (host) {
  createRoot(host).render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
}
