/**
 * An automated Mate's task conversation as its column draws it: the task's card, the run's card,
 * the Mate's answer ending on its question, and what a person said of the task after, each row in
 * the timeline's own frame (`TimelineRowContent`), so their edges can be measured against each
 * other. Served by `/design-automated.html?unit=column` (`?theme=dark`), at the owner's
 * 1786 × 1000 beside the 435 px menu; the column is the conversation's (max-w-3xl).
 *
 * Fixtures only. Nothing here ships.
 */
import { emptyAgentPanelModel } from "@t3tools/client-runtime/state/subagentRuntime";
import { EnvironmentId, MessageId, TurnId, type MateTaskSource } from "@t3tools/contracts";
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { assembleRecordCard, rowChapters, rowGap } from "~/components/chat/MessagesTimeline.logic";
import type { MessagesTimelineRow, RecordItem } from "~/components/chat/MessagesTimeline.logic";
import { TimelineRowContent } from "~/components/chat/TimelineRowFrame";
import {
  TimelineRowActivityCtx,
  TimelineRowCtx,
  type TimelineRowSharedState,
} from "~/components/chat/timelineContext";
import { MateTaskBarView, TaskChapterView, type TaskActs } from "~/components/zerops/MateTaskCard";
import { TASK_BAR_READ_LINE, taskBarCard } from "~/components/zerops/taskCardSight";
import type { TaskSession } from "~/zerops/taskSession.logic";
import { BoardPlanCardView } from "~/components/zerops/board/BoardPlanCard";
import { RegistryContext } from "@effect/atom-react";
import { emptyInventoryRegistry } from "./harnessKit";
import { stepOf } from "~/zerops/runSteps/steps";
import type { WorkLogEntry } from "~/session-logic";
import { harnessAppearance } from "./harnessPage";

const NOW = Date.now();
const ago = (seconds: number) => new Date(NOW - seconds * 1000).toISOString();
const TURN = TurnId.make("turn-question");

const TASK: MateTaskSource = {
  kind: "board",
  putBy: "u-dana",
  title: "Pick a number for the welcome banner",
};

const command = (id: string, text: string, at: number): RecordItem => {
  const entry: WorkLogEntry = {
    id,
    createdAt: ago(at + 2),
    label: "Command run",
    tone: "tool",
    sourceActivityKind: "tool.completed",
    toolLifecycleStatus: "completed",
    itemType: "command_execution",
    command: text,
    startedAt: ago(at + 2),
    updatedAt: ago(at),
  };
  return { kind: "step", key: `step:${id}`, at: ago(at), step: stepOf(entry, undefined, false) };
};

const ITEMS: ReadonlyArray<RecordItem> = [
  command("c1", "cat src/banner.tsx", 40),
  command("c2", "cat src/copy.ts", 30),
];

const QUESTION_RECORD = {
  kind: "record",
  id: "record:question",
  createdAt: ago(45),
  turnKey: "question",
  live: false,
  items: ITEMS,
  ...assembleRecordCard({ items: ITEMS, now: null, answering: false, outcome: null }),
  now: null,
  answering: false,
  status: {
    live: false,
    face: "idle",
    startedAt: ago(45),
    endedAt: ago(5),
    waitedMs: 0,
    waitingSince: null,
    worked: true,
  },
  outcome: null,
  card: "top",
  cardWhole: true,
} satisfies MessagesTimelineRow;

/** A run's card whole: its head row and its edge's. */
const runCard = (key: string): ReadonlyArray<MessagesTimelineRow> => [
  { ...QUESTION_RECORD, id: `record:${key}`, turnKey: key },
  { kind: "card-end", id: `card-end:${key}`, createdAt: ago(5), card: "bottom", cardWhole: true },
];

const answer = (key: string, text: string, turnId: TurnId): MessagesTimelineRow => ({
  kind: "message",
  id: `message:${key}`,
  createdAt: ago(5),
  message: {
    id: MessageId.make(`message-${key}`),
    role: "assistant",
    text,
    turnId,
    streaming: false,
    createdAt: ago(5),
    updatedAt: ago(5),
  },
  receipt: null,
  aside: false,
  imageOnly: false,
  showAssistantMeta: true,
});

/** Each row's room above it as the timeline gives it (`rowGap`), under the row before it. */
const spaced = (
  rows: ReadonlyArray<MessagesTimelineRow>,
  first?: MessagesTimelineRow,
): ReadonlyArray<MessagesTimelineRow> =>
  rows.map((row, index) => {
    const previous = index === 0 ? first : rows[index - 1];
    return { ...row, gap: row.kind === "card-end" ? "none" : rowGap(previous, row) };
  });

/** The task's card heads the conversation: the rows under it are spaced from it. */
const TASK_ASK = { kind: "task-ask", id: "task-ask:31" } as MessagesTimelineRow;

/**
 * The task's conversation as the owner saw Raya's: a run that ends on its question alone, the
 * answer given on the Board, then the next run, ending on words and a question after them.
 */
const ROWS = spaced(
  [
    ...runCard("question"),
    answer("question", "QUESTION: Which number do you prefer, 1 or 2?", TurnId.make("turn-asked")),
    {
      kind: "task-message",
      id: "task-message:answer",
      createdAt: ago(2),
      message: { id: "m1", from: "reply", author: "Dana Novak", text: "2" },
      taskId: "task-31",
      source: TASK,
    },
    ...runCard("again"),
    answer(
      "again",
      "The banner reads its number from the copy file, and both fit.\n\nQUESTION: Should the home page say it too?",
      TURN,
    ),
  ],
  TASK_ASK,
);

const settled = {
  live: false,
  face: "idle",
  waitedMs: 0,
  waitingSince: null,
} as const;

/**
 * A Mate's ordinary conversation, as the owner saw Mira's: a run that worked (its card holds its
 * line alone), its answer; a run that only wrote (nothing to show), its answer; the plan it puts
 * on the Board.
 */
const NORMAL_ROWS = spaced([
  ...runCard("normal"),
  answer(
    "normal-1",
    "The banner reads its number from the copy file now.",
    TurnId.make("turn-normal-1"),
  ),
  {
    kind: "work-line",
    id: "work-line:normal-2",
    createdAt: ago(30),
    stretchKey: "normal-2",
    turnId: TurnId.make("turn-normal-2"),
    ...settled,
    startedAt: ago(30),
    endedAt: ago(26),
    worked: false,
    wrote: true,
  },
  answer(
    "normal-2",
    "Here is the plan: two tasks, the second after the first.",
    TurnId.make("turn-normal-2"),
  ),
]);

const PLAN = [
  {
    key: "a",
    title: "Write the banner's copy",
    brief: "Two lines, the number first.",
    after: null,
    task: null,
  },
  {
    key: "b",
    title: "Show the banner on the home page",
    brief: "Above the fold.",
    after: "after 1",
    task: null,
  },
];

const nothing = () => undefined;

const SHARED: TimelineRowSharedState = {
  timestampFormat: "24-hour",
  routeThreadKey: "harness",
  threadRef: null,
  markdownCwd: undefined,
  resolvedTheme: harnessAppearance,
  workspaceRoot: undefined,
  skills: [],
  activeThreadEnvironmentId: EnvironmentId.make("environment-local"),
  onRunShellCommand: undefined,
  onImageExpand: () => undefined,
  speaker: { name: "Raya", tint: "amber" },
  standUpAsk: null,
  livePauseId: null,
  usagePause: null,
  agentPanelModel: emptyAgentPanelModel(),
  onOpenAgents: () => undefined,
  onSteerQueuedMessage: () => undefined,
  steerQueuedMessageShortcutLabel: null,
  onRemoveQueuedMessage: () => undefined,
  arrivedAfter: null,
  syncing: false,
  onHoldReading: () => undefined,
  automatedTask: { source: TASK, taskId: "task-31" },
};

const inventoryRegistry = emptyInventoryRegistry();

/** The contexts a conversation row reads, with nothing behind them. */
function Standins({ children }: { readonly children: ReactNode }) {
  return (
    <RegistryContext value={inventoryRegistry}>
      <TimelineRowCtx value={SHARED}>
        <TimelineRowActivityCtx
          value={{
            isWorking: false,
            isCompacting: false,
            latestTurnId: TURN,
            workingStepLabel: null,
          }}
        >
          {children}
        </TimelineRowActivityCtx>
      </TimelineRowCtx>
    </RegistryContext>
  );
}

/** Room for a task's bar, which stands over its column's top: here, over nothing. */
export function BarFrame({ children }: { readonly children: ReactNode }) {
  return <div className="relative h-16">{children}</div>;
}

export function TaskColumn() {
  return (
    <Standins>
      <div className="flex min-h-screen bg-background text-foreground">
        <div className="w-[435px] shrink-0 border-e border-border bg-sidebar" />
        <div className="grid min-w-0 flex-1 content-start gap-16 px-8 py-10">
          <div className="mx-auto w-full max-w-3xl" data-harness="normal-column">
            {NORMAL_ROWS.map((row) => (
              <TimelineRowContent key={row.id} row={row} />
            ))}
            {/* The plan's card stands as `rowInset` and `BoardRequestTimelineRow` frame it (no
                inset): its container reads the conversation, which the harness has not. */}
            <div className="pt-5" data-col-row="board-request">
              <div className="min-w-0 py-0.5">
                <BoardPlanCardView
                  appName="Tea Garden"
                  editable
                  mateName="Mira"
                  onBrief={nothing}
                  onNotNow={nothing}
                  onPut={nothing}
                  onTitle={nothing}
                  put={false}
                  ready
                  requestId="plan-normal"
                  state={{ kind: "waiting" }}
                  tasks={PLAN}
                />
              </div>
            </div>
          </div>
          <div className="mx-auto w-full max-w-3xl" data-harness="task-column">
            {/* The task's card stands in the timeline's frame as `rowInset` draws a task-ask row
                (no inset): its card needs its Mate, which the harness has not, so it is the view. */}
            <div data-col-row="task-ask">
              <TaskChapterView
                origin={{ words: "Put on board by you", here: true }}
                session={{
                  status: "waiting",
                  taskId: "task-31",
                  stoppable: true,
                  workedMs: 61_000,
                  spentUsd: 0.04,
                  change: null,
                  pullRequest: null,
                }}
                task={TASK}
                text="Pick a number for the welcome banner"
              />
            </div>
            {ROWS.map((row) => (
              <TimelineRowContent key={row.id} row={row} />
            ))}
          </div>
        </div>
      </div>
    </Standins>
  );
}

/** A task a person took from the Board for their Mate, with a Draft. */
const TAKEN_TASK: MateTaskSource = {
  kind: "board",
  putBy: "u-rhea",
  title: "Keep guestbook entries to 500 characters, with a counter under the field",
};
const TAKEN_SESSION: TaskSession = {
  status: "review",
  linkedStanding: "making",
  taskId: "task-50",
  stoppable: false,
  workedMs: null,
  spentUsd: null,
  change: { repo: "guestbook", number: 7 },
  pullRequest: null,
};
const ASKING_SESSION: TaskSession = {
  status: "waiting",
  taskId: "task-31",
  stoppable: true,
  workedMs: 61_000,
  spentUsd: 0.04,
  change: null,
  pullRequest: null,
};
const ON_BOARD = (taskId: string) => ({ groupId: "nebius-demo", taskId });
/** A second task the person took later, in the same long conversation. */
const LATER_TASK: MateTaskSource = {
  kind: "board",
  putBy: "u-dana",
  title: "Show the newest entries first",
};
const LATER_SESSION: TaskSession = {
  ...TAKEN_SESSION,
  status: "taken",
  taskId: "task-51",
  change: null,
};

/** The same rows again under other ids, so the conversation runs longer than the view. */
const again = (rows: ReadonlyArray<MessagesTimelineRow>, suffix: string) =>
  rows.map((row) => ({ ...row, id: `${row.id}:${suffix}` }) as MessagesTimelineRow);

/** The second task's brief, queued behind the first task's turn: the pending message, no card. */
const QUEUED_BRIEF: MessagesTimelineRow = {
  kind: "message",
  id: "message:queued-brief",
  createdAt: ago(1),
  message: {
    id: MessageId.make("message-queued-brief"),
    role: "user",
    text: LATER_TASK.title,
    turnId: TurnId.make("turn-later"),
    streaming: false,
    createdAt: ago(1),
    updatedAt: ago(1),
    task: LATER_TASK,
    taskId: "task-51",
    queued: true,
  },
  receipt: null,
  aside: true,
  imageOnly: false,
  showAssistantMeta: false,
};

/** Where the harness opens the column: at its top, between two task cards, or at its end. */
type BarAt = "top" | "middle" | "bottom";

/** A task's card, as the row heading its chapter. */
const headRow = (id: string, taskId: string, source: MateTaskSource): MessagesTimelineRow => ({
  kind: "task-ask",
  id,
  createdAt: ago(60),
  source,
  text: source.title,
  taskId,
  images: [],
  gap: "none",
});

/** The person's own question, naming no task: a turn of no chapter. */
const question = (key: string, text: string): MessagesTimelineRow => ({
  kind: "message",
  id: `message:${key}`,
  createdAt: ago(3),
  message: {
    id: MessageId.make(`message-${key}`),
    role: "user",
    text,
    turnId: null,
    streaming: false,
    createdAt: ago(3),
    updatedAt: ago(3),
  },
  receipt: null,
  aside: false,
  imageOnly: false,
  showAssistantMeta: false,
});

/** A question asked the next day, its run and its answer: no task's turn. */
const PLAIN_ROWS: ReadonlyArray<MessagesTimelineRow> = [
  question("plain", "Which browsers does the guestbook support?"),
  ...runCard("plain"),
  answer(
    "plain",
    "The last two versions of Chrome, Firefox and Safari: the build targets them in its browserslist.",
    TurnId.make("turn-plain"),
  ),
];

/**
 * A task's conversation as the app lays it out: the column scrolls under the header, a task's card
 * at the start of its turn, the bar over the column's top naming the task the real rules pick
 * (`rowChapters`, `taskBarCard`) from where the rows stand against the view, measured here as the
 * timeline reads them on each scroll, the column faded below it as the conversation's is
 * (`conversation-scroll-fade`). `?unit=bar&task=taken` (a task a person took, with a Draft),
 * `&task=automated` (an automated Mate's, asking), `&task=two` (a second task taken later in the
 * same conversation), `&task=queued` (a second task taken while the Mate is on the first: its
 * brief the pending message, no card yet) or `&task=plain` (questions of no task after the task's
 * turn); `&at=top|middle|bottom` (`&scrolled`: bottom) opens it at its start, a little past the
 * first card, or at its end.
 */
export function TaskBarColumn({
  kind,
  at,
}: {
  readonly kind: "taken" | "automated" | "two" | "queued" | "plain";
  readonly at: BarAt;
}) {
  const taken = kind !== "automated";
  const task = taken ? TAKEN_TASK : TASK;
  const session = taken ? TAKEN_SESSION : ASKING_SESSION;
  const acts: TaskActs = taken
    ? { board: ON_BOARD("task-50"), onDone: nothing, onRelease: nothing }
    : { board: ON_BOARD("task-31"), onStop: nothing };
  const laterActs: TaskActs = { board: ON_BOARD("task-51"), onDone: nothing, onRelease: nothing };
  const scroller = useRef<HTMLDivElement>(null);
  const firstId = taken ? "task-50" : "task-31";
  const rows = useMemo(() => barRows(kind, task), [kind, task]);
  const chapters = useMemo(
    () =>
      rowChapters(rows).map((chapter) =>
        chapter === null
          ? { chapter: null, head: false }
          : { chapter: chapter.task.taskId, head: chapter.head },
      ),
    [rows],
  );
  const [named, setNamed] = useState<string | null>(null);
  const read = useCallback(() => {
    const view = scroller.current;
    if (view === null) return;
    const placed = [...view.querySelectorAll<HTMLElement>("[data-bar-row]")];
    setNamed(
      taskBarCard(
        chapters,
        (index) => placed[index]?.offsetTop ?? null,
        view.scrollTop + TASK_BAR_READ_LINE,
      ),
    );
  }, [chapters]);
  useLayoutEffect(() => {
    const view = scroller.current;
    if (view === null) return;
    if (at === "bottom") view.scrollTop = view.scrollHeight;
    // A little past the first card: its chapter is read.
    const head = view.querySelector<HTMLElement>("[data-bar-row]");
    if (at === "middle" && head !== null) view.scrollTop = head.offsetTop + head.offsetHeight + 40;
    read();
  }, [at, read]);
  return (
    <Standins>
      <div className="flex h-screen bg-background text-foreground">
        <div className="w-[435px] shrink-0 border-e border-border bg-sidebar" />
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="h-13 shrink-0 border-b border-border bg-toolbar" />
          <div className="relative flex min-h-0 flex-1 flex-col">
            <div
              className="conversation-scroll-fade scrollbar-gutter-both relative min-h-0 flex-1 overflow-y-auto px-3 pt-6 pb-24 sm:px-5"
              data-harness={`bar-${kind}`}
              onScroll={read}
              ref={scroller}
            >
              <div className="mx-auto w-full max-w-3xl">
                {rows.map((row) => (
                  <div
                    className={row.id === "task-ask:second" ? "pt-16" : undefined}
                    data-bar-row=""
                    key={row.id}
                  >
                    {row.kind !== "task-ask" ? (
                      <TimelineRowContent row={row} />
                    ) : row.id === "task-ask:second" ? (
                      <TaskChapterView
                        acts={laterActs}
                        origin={{ words: "Put on board by you", here: true }}
                        session={LATER_SESSION}
                        task={LATER_TASK}
                        text={LATER_TASK.title}
                      />
                    ) : (
                      <TaskChapterView
                        acts={acts}
                        origin={
                          taken
                            ? { words: "Put on board by Rhea", putBy: "Rhea Lind" }
                            : { words: "Put on board by you", here: true }
                        }
                        session={kind === "queued" ? { ...session, status: "working" } : session}
                        task={task}
                        text={task.title}
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
            {named === "task-51" ? (
              <MateTaskBarView session={LATER_SESSION} task={LATER_TASK} />
            ) : named === firstId ? (
              <MateTaskBarView
                session={kind === "queued" ? { ...session, status: "working" } : session}
                task={task}
              />
            ) : null}
          </div>
        </div>
      </div>
    </Standins>
  );
}

/** The column's rows for `kind`: the first task's card and turns, and what follows them. */
function barRows(
  kind: "taken" | "automated" | "two" | "queued" | "plain",
  task: MateTaskSource,
): ReadonlyArray<MessagesTimelineRow> {
  const body =
    kind === "automated"
      ? [...ROWS, ...again(ROWS, "2")]
      : [
          ...NORMAL_ROWS,
          ...again(NORMAL_ROWS, "2"),
          ...again(NORMAL_ROWS, "3"),
          // Two tasks' cards stand more than a view apart.
          ...(kind === "two" ? again(NORMAL_ROWS, "3b") : []),
        ];
  return [
    headRow("task-ask:first", kind === "automated" ? "task-31" : "task-50", task),
    ...spaced(body, TASK_ASK),
    ...(kind === "queued" ? [{ ...QUEUED_BRIEF, gap: "part" as const }] : []),
    ...(kind === "two"
      ? [
          headRow("task-ask:second", "task-51", LATER_TASK),
          ...spaced(
            [...again(NORMAL_ROWS, "4"), ...again(NORMAL_ROWS, "5"), ...again(NORMAL_ROWS, "6")],
            TASK_ASK,
          ),
        ]
      : []),
    ...(kind === "plain"
      ? spaced([...PLAIN_ROWS, ...again(PLAIN_ROWS, "2"), ...again(PLAIN_ROWS, "3")], body.at(-1))
      : []),
  ];
}
