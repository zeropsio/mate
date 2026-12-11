/**
 * The work sheet's task and Board steps, with made-up reads, for the work-sheet flow. Its change
 * steps are the flow's own fixtures (`work-sheet-kit.fixtures`). Fixtures only.
 */
import { DEFAULT_HOSTED_APP_URL } from "@t3tools/shared/hostedApp";
import type { ChangeSheetKitState } from "@t3tools/client-runtime/data/projections/work/__fixtures__/changeSheet";
import type { ReleaseStanding } from "@t3tools/client-runtime/data";
import { hqFiled } from "@t3tools/client-runtime/zerops/__fixtures__/hqTaskFiled";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import { useState, type ReactNode } from "react";

import type { BoardView } from "~/components/zerops/projectAutomation/boardView";
import type { BoardFace } from "~/zerops/useBoardTasks";
import { boardOf } from "~/components/zerops/projectAutomation/taskBoard.logic";
import { takeMenu } from "~/components/zerops/projectAutomation/takeMenu.logic";
import {
  boardRows,
  LiveTaskSheet,
  TaskSheetBesideView,
} from "~/components/zerops/projectAutomation/TaskSheet";
import { BoardPageView } from "~/components/zerops/projectAutomation/BoardPage";
import { ProjectAutomationView } from "~/components/zerops/projectAutomation/ProjectAutomation";
import { useWorkSheetWide, WorkSheetCard } from "~/components/zerops/review/WorkSheet";

import { minutesAgo, NOW } from "./time.fixtures";

/** Each made-up readout's diffs, by path: what unfolding a file reads from its repository. */
import {
  FOOTER_WORK,
  kitSheet,
  REVIEWS_WORK,
  SHEET_BUILT_MS,
  SHEET_LARK,
  SHEET_LIVE,
  SHEET_MERGED as SHEET_MERGED_CHANGE,
  SHEET_ON_STAGE,
  SHEET_READY,
  SHEET_SOL,
  type KitSheetHost,
} from "./work-sheet-kit.fixtures";

const noop = () => {};

/** Sol's merged change #20 as its task: put on the Board, its link to Sol. */
const SHEET_MERGED = {
  ...SHEET_MERGED_CHANGE,
  link: `${DEFAULT_HOSTED_APP_URL}/mate/p-sol`,
};

const SHEET_PEOPLE: Readonly<Record<string, string>> = { "u-dana": "Dana", "u-rhea": "Rhea" };
const SHEET_FACES: Readonly<Record<string, BoardFace>> = {
  "p-lark": { name: "Lark", tint: "violet", shape: "gem" },
  "p-sol": { name: "Sol", tint: "sky", shape: "squircle" },
};
const SHEET_BRIEF =
  "Let a shopper add gift wrapping to any plant at checkout, for a flat fee of $4.\n\nDone when the cart offers it, the total shows the fee, and the packing slip marks wrapped plants.";

function sheetTask(
  patch: Partial<HqAppTask> & Pick<HqAppTask, "id" | "title" | "state">,
): HqAppTask {
  return {
    label: "the Board",
    url: null,
    mate: null,
    requestedBy: null,
    createdAt: minutesAgo(2 * 24 * 60),
    startedAt: null,
    endedAt: null,
    spentUsd: null,
    workedMs: null,
    detail: null,
    change: null,
    pullRequest: null,
    link: null,
    source: { kind: "board", putBy: "u-rhea", title: patch.title },
    taker: null,
    ...hqFiled(patch.id, patch.title, patch.state, patch.change ?? null, patch.work),
    ...patch,
  };
}

/**
 * A Board of one task, as Dana reads it, with what the rules offer her on it; a merged one where
 * its release stands, where that is said (`released`).
 */
function sheetBoard(
  tasks: HqAppTask | ReadonlyArray<HqAppTask>,
  released?: ReleaseStanding,
): BoardView {
  const listed: ReadonlyArray<HqAppTask> = "id" in tasks ? [tasks] : tasks;
  const [task] = listed;
  const queued = (id: string) => listed.find((each) => each.id === id)?.state === "queued";
  // Mark done is its taker's while it is taken: Dana's.
  const done = (id: string) => {
    const each = listed.find((one) => one.id === id);
    return (
      each?.state === "taken" && each.taker?.kind === "person" && each.taker.userId === "u-dana"
    );
  };
  return {
    read: {
      state: "known",
      board: boardOf(listed, NOW, {
        appId: "plant-shop",
        ...(released === undefined ? {} : { released: () => released }),
        viewerId: "u-dana",
        // Lark rests: no task of Dana's is at work.
        working: () => false,
        mayMarkDone: done,
        personName: (userId) => SHEET_PEOPLE[userId],
        mateName: (projectId) => SHEET_FACES[projectId]?.name,
        mateOpens: () => true,
      }),
    },
    spend: null,
    onReadAgain: noop,
    onOpen: noop,
    faceOf: (projectId) => SHEET_FACES[projectId],
    selected: task?.id,
    verbs: {
      // Take and Edit while it waits for someone; Stop until it ends.
      offerOf: (id) => ({
        takeInto: queued(id) ? ["p-lark"] : [],
        release: false,
        done: done(id),
        stop: listed.find((each) => each.id === id)?.endedAt === null,
        dropNeed: false,
        words: queued(id) ? "edit" : "none",
      }),
      takeMenuOf: (id) =>
        takeMenu({
          takeInto: queued(id) ? ["p-lark"] : [],
          mateName: () => "Lark",
          crewsOf: () => undefined,
        }),
      pressOf: () => ({ kind: "idle" }),
      onAsk: noop,
      onKeep: noop,
      onStop: noop,
      onTake: noop,
      onGive: noop,
      onRelease: noop,
      onDone: noop,
      onApprove: noop,
      onDismiss: noop,
      onRetry: noop,
      onDropNeed: noop,
      wordsOf: () => ({ kind: "reading" }),
      onWords: noop,
      onWordsClose: noop,
      onSaveWords: noop,
    },
  };
}

function SheetTask({
  task,
  released,
}: {
  readonly task: HqAppTask;
  readonly released?: ReleaseStanding | undefined;
}) {
  const board = sheetBoard(task, released);
  const rows = boardRows(board);
  const row = rows.get(task.id);
  return row === undefined ? null : (
    <HarnessSheetCard label={row.title}>
      <LiveTaskSheet board={board} onClose={noop} row={row} rows={rows} />
    </HarnessSheetCard>
  );
}

/**
 * A task opened beside a conversation, in the side panel's width: the sheet it opens as, its
 * change's (`kitSheet` at `state`, drawing `work`), the same as the chat opens it.
 */
function BesideTask({
  task,
  state,
  sheet,
  released,
}: {
  readonly task: HqAppTask;
  readonly state: ChangeSheetKitState;
  readonly sheet: KitSheetHost;
  readonly released?: ReleaseStanding | undefined;
}) {
  return (
    <div className="ms-auto flex h-dvh w-110 min-w-0 flex-col overflow-hidden border-s border-rule bg-background">
      <TaskSheetBesideView
        board={sheetBoard(task, released)}
        changeSheet={() => kitSheet(state, sheet)}
        taskId={task.id}
      />
    </div>
  );
}

/** Dana's Board of the plant shop: a task in every lane the Board draws, each lane's rows. */
/** Dana took it into her Lark, which answered it without a change: her Mark done waits. */
const REPLIED_TASK = sheetTask({
  id: "83",
  title: "Which plants are safe for cats?",
  state: "taken",
  brief: "List the plants in the shop that are safe for cats, so we can tag them.",
  mate: { projectId: "p-lark", name: "Lark" },
  startedAt: minutesAgo(40),
  takenAt: minutesAgo(41),
  taker: { kind: "person", userId: "u-dana", mateProjectId: "p-lark" },
  link: `${DEFAULT_HOSTED_APP_URL}/mate/p-lark`,
  source: { kind: "board", putBy: "u-dana", title: "Which plants are safe for cats?" },
});

const LANES_TASKS: ReadonlyArray<HqAppTask> = [
  sheetTask({ id: "70", title: "Show opening hours", state: "queued", position: 1 }),
  sheetTask({
    id: "77",
    title: "Add a gift message field to the cart",
    state: "queued",
    position: 2,
  }),
  sheetTask({
    id: "78",
    title: "Translate the checkout, its emails and the packing slip into German and Czech",
    state: "queued",
    position: 3,
  }),
  sheetTask({
    id: "73",
    title: FOOTER_WORK.title,
    state: "review",
    brief: "Tidy the footer: group its links and drop the ones that lead nowhere.",
    mate: { projectId: "p-lark", name: "Lark" },
    startedAt: minutesAgo(26),
    takenAt: minutesAgo(26),
    workedMs: 14 * 60_000,
    taker: { kind: "person", userId: "u-dana", mateProjectId: "p-lark" },
    link: `${DEFAULT_HOSTED_APP_URL}/mate/p-lark`,
    change: { repo: "shop", number: FOOTER_WORK.number },
  }),
  sheetTask({
    id: "72",
    title: "Print the order number on the receipt",
    state: "working",
    brief: "Print the order number under the shop's name on every receipt.",
    mate: { projectId: "p-lark", name: "Lark" },
    startedAt: minutesAgo(3),
    taker: { kind: "person", userId: "u-dana", mateProjectId: "p-lark" },
    link: `${DEFAULT_HOSTED_APP_URL}/mate/p-lark`,
  }),
  sheetTask({ id: "74", state: "merged", ...SHEET_MERGED }),
  sheetTask({
    id: "79",
    state: "merged",
    ...SHEET_MERGED,
    title: "Group plants by the light they need",
    endedAt: minutesAgo(30 * 60),
    change: { repo: "shop", number: 18 },
    pullRequest: null,
  }),
  sheetTask({
    id: "80",
    state: "merged",
    ...SHEET_MERGED,
    title: "Keep the cart when a shopper signs in",
    endedAt: minutesAgo(50 * 60),
    change: { repo: "shop", number: 17 },
    pullRequest: null,
  }),
  sheetTask({
    id: "81",
    title: "Show the delivery date before checkout",
    state: "stopped",
    endedAt: minutesAgo(5 * 60),
    detail: "Dropped: the carrier gives no dates yet.",
  }),
  sheetTask({
    id: "82",
    title: "Offer a plant care newsletter",
    state: "closed",
    endedAt: minutesAgo(8 * 60),
  }),
];

/**
 * The Board's page with a task in each lane: each row the pill's list's row, a press across it
 * opening its sheet over the page; the sheet a task with a Draft opens as is its change's, the
 * same as the chat opens it (`picked`: the task picked as the page opens).
 */
function BoardLanesState({
  picked = null,
  tasks = LANES_TASKS,
}: {
  readonly picked?: string | null;
  readonly tasks?: ReadonlyArray<HqAppTask>;
}) {
  const [selected, setSelected] = useState<string | null>(picked);
  const board: BoardView = { ...sheetBoard(tasks), selected, onPick: setSelected };
  const wide = useWorkSheetWide(selected);
  return (
    <BoardPageView
      board={board}
      changeSheet={(change, close) =>
        kitSheet(change.number === FOOTER_WORK.number ? SHEET_READY : SHEET_ON_STAGE, {
          face: change.number === FOOTER_WORK.number ? SHEET_LARK : SHEET_SOL,
          builtMs: change.builtMs,
          work: change.number === FOOTER_WORK.number ? FOOTER_WORK : REVIEWS_WORK,
          onClose: close,
        })
      }
      list={<ProjectAutomationView board={board} />}
      newTask={null}
      onClose={() => setSelected(null)}
      wide={wide}
    />
  );
}

/**
 * The Board's page with a merged task picked from its Merged lane: the sheet it opens as, its
 * change's (`TaskWorkSheet`), the same as beside a conversation.
 */
function BoardMergedTask() {
  // Dana put it on the Board and took it into her Lark, whose change #20 merged.
  const task = sheetTask({
    id: "76",
    state: "merged",
    ...SHEET_MERGED,
    mate: null,
    taker: { kind: "person", userId: "u-dana", mateProjectId: "p-lark" },
    takenAt: SHEET_MERGED.startedAt,
    link: `${DEFAULT_HOSTED_APP_URL}/mate/p-lark`,
    source: { kind: "board", putBy: "u-dana", title: SHEET_MERGED.title },
  });
  const [selected, setSelected] = useState<string | null>(task.id);
  const board: BoardView = { ...sheetBoard(task), selected, onPick: setSelected };
  const wide = useWorkSheetWide(selected);
  return (
    <BoardPageView
      board={board}
      changeSheet={(_change, close) =>
        kitSheet(SHEET_ON_STAGE, {
          face: SHEET_LARK,
          builtMs: SHEET_BUILT_MS,
          work: { ...REVIEWS_WORK, mateName: "Lark" },
          pullRequest: SHEET_MERGED.pullRequest,
          onClose: close,
        })
      }
      list={<ProjectAutomationView board={board} />}
      newTask={null}
      onClose={() => setSelected(null)}
      wide={wide}
    />
  );
}

/** The work sheet's steps its task sheet and Board draw, each as its holder draws it. */
export type HeldStep =
  | "p6-backlog-task"
  | "p9-backlog-task-sketch"
  | "p36-taken-on-the-board"
  | "p37-taken-with-crew"
  | "taken-with-draft"
  | "merged-with-pull-request"
  | "live-with-pull-request"
  | "ended-without-change"
  | "merged-on-the-board"
  | "board-lanes"
  | "board-ready-picked"
  | "board-draftless-picked"
  | "taken-replied"
  | "board-replied-picked";

/** One step as what holds it draws it: the Board's page, a conversation's side panel, a task's sheet. */
export function WorkSheetState({ step }: { readonly step: HeldStep }) {
  switch (step) {
    case "merged-on-the-board":
      return <BoardMergedTask />;
    case "board-lanes":
      return <BoardLanesState />;
    case "board-ready-picked":
      return <BoardLanesState picked="73" />;
    case "board-draftless-picked":
      return <BoardLanesState picked="72" />;
    case "board-replied-picked":
      return <BoardLanesState picked={REPLIED_TASK.id} tasks={[...LANES_TASKS, REPLIED_TASK]} />;
    case "taken-replied":
      return <SheetTask task={REPLIED_TASK} />;
    case "p6-backlog-task":
      return (
        <SheetTask
          task={sheetTask({
            id: "70",
            title: "Show opening hours",
            state: "queued",
            brief:
              "Show the shop's opening hours on the home page and in the footer.\n\nDone when both show today's hours and the whole week's.",
          })}
        />
      );
    case "p9-backlog-task-sketch":
      return (
        <SheetTask
          task={sheetTask({
            id: "71",
            title: "Offer gift wrapping at checkout",
            state: "queued",
            // Its sketch is an HQ picture (`TaskBrief`'s), which this page has no HQ to read.
            brief: SHEET_BRIEF,
          })}
        />
      );
    case "p36-taken-on-the-board":
      // The Board's own sheet knows no steps of the work: Now leads to where its Mate works.
      return (
        <SheetTask
          task={sheetTask({
            id: "72",
            title: "Print the order number on the receipt",
            state: "working",
            brief: "Print the order number under the shop's name on every receipt.",
            mate: { projectId: "p-lark", name: "Lark" },
            startedAt: minutesAgo(3),
            taker: { kind: "person", userId: "u-dana", mateProjectId: "p-lark" },
            link: `${DEFAULT_HOSTED_APP_URL}/mate/p-lark`,
          })}
        />
      );
    case "p37-taken-with-crew":
      return (
        <SheetTask
          task={sheetTask({
            id: "71",
            title: "Offer gift wrapping at checkout",
            state: "working",
            brief: SHEET_BRIEF,
            mate: { projectId: "p-lark", name: "Lark" },
            startedAt: minutesAgo(40),
            taker: { kind: "person", userId: "u-dana", mateProjectId: "p-lark" },
            // Its crew waits on Dana's answer, as its Mate told HQ.
            progress: { state: "waiting", done: 0, total: 4, at: minutesAgo(9) },
          })}
        />
      );
    case "taken-with-draft":
      // Dana took the task into her Lark, whose Draft #11 waits for her Accept.
      return (
        <BesideTask
          sheet={{ face: SHEET_LARK, builtMs: SHEET_BUILT_MS, work: FOOTER_WORK }}
          state={SHEET_READY}
          task={sheetTask({
            id: "73",
            title: FOOTER_WORK.title,
            state: "review",
            brief: "Tidy the footer: group its links and drop the ones that lead nowhere.",
            mate: { projectId: "p-lark", name: "Lark" },
            startedAt: minutesAgo(12),
            takenAt: minutesAgo(12),
            taker: { kind: "person", userId: "u-dana", mateProjectId: "p-lark" },
            link: `${DEFAULT_HOSTED_APP_URL}/mate/p-lark`,
            change: { repo: "shop", number: FOOTER_WORK.number },
          })}
        />
      );
    case "merged-with-pull-request":
      return (
        <BesideTask
          sheet={{
            face: SHEET_SOL,
            builtMs: SHEET_BUILT_MS,
            work: REVIEWS_WORK,
            pullRequest: SHEET_MERGED.pullRequest,
          }}
          state={SHEET_ON_STAGE}
          task={sheetTask({ id: "74", state: "merged", ...SHEET_MERGED })}
        />
      );
    case "live-with-pull-request":
      return (
        <BesideTask
          released="live"
          sheet={{
            face: SHEET_SOL,
            builtMs: SHEET_BUILT_MS,
            work: REVIEWS_WORK,
            pullRequest: SHEET_MERGED.pullRequest,
          }}
          state={SHEET_LIVE}
          task={sheetTask({ id: "74", state: "merged", ...SHEET_MERGED })}
        />
      );
    case "ended-without-change":
      // Sol found nothing to change: its answer is what it did.
      return (
        <SheetTask
          task={sheetTask({
            id: "75",
            title: "Check that the sitemap lists every plant",
            state: "done",
            brief: "Make sure the sitemap lists every plant page, the new ones included.",
            mate: { projectId: "p-sol", name: "Sol" },
            startedAt: minutesAgo(5 * 60),
            endedAt: minutesAgo(4 * 60),
            link: `${DEFAULT_HOSTED_APP_URL}/mate/p-sol`,
            result:
              "The sitemap already lists all 214 plant pages; it is rebuilt on every deploy, so new plants appear without a change.",
          })}
        />
      );
  }
}

/** A task's sheet on its own over the page, beside or wide as its reader asks. */
function HarnessSheetCard({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}) {
  const wide = useWorkSheetWide(label);
  return (
    <WorkSheetCard label={label} wide={wide}>
      {children}
    </WorkSheetCard>
  );
}
