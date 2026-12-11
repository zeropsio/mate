/**
 * The Draft's look and the work sheet's steps, with made-up reads, for the work-sheet flow. The
 * change and release sheets' states are the change-review and release-review flows. Fixtures only.
 */
import { DEFAULT_HOSTED_APP_URL } from "@t3tools/shared/hostedApp";
import {
  CHANGE_SHEET_KIT,
  changeSheetKit,
  KIT_HEAD as HEAD,
  KIT_LINK,
  type ChangeSheetKitState,
} from "@t3tools/client-runtime/data/projections/work/__fixtures__/changeSheet";
import type { AppAddress } from "@t3tools/client-runtime/zerops";
import type { ReleaseStanding } from "@t3tools/client-runtime/data";
import { changeTokenFace } from "@t3tools/client-runtime/zerops/work/changeToken";
import type { CrewTask } from "@t3tools/contracts";
import { hqFiled } from "@t3tools/client-runtime/zerops/__fixtures__/hqTaskFiled";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import type { ProcessCrew } from "@t3tools/client-runtime/zerops/work/processSteps";
import type { HqChange } from "@t3tools/shared/hqChanges";
import { useState, type ReactNode } from "react";

import type { ChangeReviewViewProps } from "~/components/zerops/review/ZeropsChangeReview";
import { DraftPaneView } from "~/components/zerops/DraftPanel";
import { PreviewWake } from "~/components/zerops/mateBrowser/PreviewWake";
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
import {
  useWorkSheetWide,
  WORK_SHEET_CARD,
  WorkSheetCard,
} from "~/components/zerops/review/WorkSheet";
import { CrewTaskReviewView } from "~/components/zerops/review/ZeropsCrewTaskReview";
import type { ReviewFaceProps } from "~/components/zerops/review/ZeropsReviewSurface";

import { KitChangeSheet } from "./review.fixtures";
import {
  reviewCrewTask,
  reviewFiles,
  type KitReviewFiles,
} from "@t3tools/client-runtime/zerops/__fixtures__/changeReview";
import { minutesAgo, NOW } from "./time.fixtures";

/** Each made-up readout's diffs, by path: what unfolding a file reads from its repository. */

const noop = () => {};
const NONE_OPEN: ReadonlyArray<string> = [];

/** A Draft whose dev copy's pool sleeps: its pane wakes it where its frame would load. */
const ASLEEP_DRAFT = {
  key: "webpool-7.wren.example",
  host: "webpool-7.wren.example",
  url: "https://webpool-7.wren.example",
  place: "draft",
  kind: "draft",
  state: "live",
  answers: "stopped",
  open: false,
  sleep: "asleep",
  mate: { projectId: "wren", name: "Wren" },
  part: "webpool-7",
  change: { number: 7 },
  tab: "In progress #7",
  line: ["In progress", "Colours", "#7", "temporary", "asleep"],
  versionKey: "web:7",
} as const satisfies AppAddress;

/** The review and the pane in every Draft state, together at the reference viewport. */
export function DraftLookStage() {
  const frame = new URL("/draft-frame-fixture.html", window.location.href).href;
  const panes: ReadonlyArray<{
    readonly line?: string;
    readonly frame?: string;
    readonly acceptedVersion?: number;
    readonly asleep?: boolean;
  }> = [
    { line: "Reading this draft…" },
    { line: "This draft has no reported site." },
    { frame },
    { line: "This draft has been accepted.", acceptedVersion: 1 },
    { line: "This draft has ended." },
    { asleep: true },
  ];
  return (
    <div className="grid min-h-dvh gap-3 bg-muted p-3 sm:grid-cols-2 lg:grid-cols-5 lg:grid-rows-3">
      <div className="min-w-0 sm:col-span-2 lg:row-span-3">
        <ReviewStage label="B-first · First version ready">
          <KitChangeSheet {...changeSheetKit(SHEET_FIRST)} onClose={noop} />
        </ReviewStage>
      </div>
      {panes.map((face) => (
        <div className="min-h-36 overflow-hidden border" key={face.line ?? face.frame ?? "asleep"}>
          <DraftPaneView
            change={changeTokenFace(
              KIT_LINK.number,
              { state: "making", title: "Colours" },
              undefined,
            )}
            face={{
              frame: face.frame,
              line: face.line,
              reload: face.frame !== undefined,
              ...(face.acceptedVersion === undefined
                ? {}
                : { acceptedVersion: face.acceptedVersion }),
            }}
            {...(face.asleep === true
              ? { wake: <PreviewWake address={ASLEEP_DRAFT} appId={KIT_LINK.appId} /> }
              : {})}
          />
        </div>
      ))}
    </div>
  );
}

/**
 * One state as the work's sheet stands: 640 wide over the page (a change's card sheet 472),
 * nothing behind it dimmed.
 */
export function ReviewStage({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2" data-review-harness-state={label}>
      <span className="px-2 text-caption font-medium text-muted-foreground">{label}</span>
      <div className="flex justify-end rounded-card bg-background p-3">
        <div className={`w-160 ${WORK_SHEET_CARD}`}>{children}</div>
      </div>
    </section>
  );
}

/** The steps of the guide the work sheet answers, each one sheet as it stands over the page. */
export type WorkSheetStep =
  | "p4-draft-ready"
  | "p4-draft-ready-no-drop"
  | "p4-draft-at-work"
  | "task-change-with-brief"
  | "p6-backlog-task"
  | "p9-backlog-task-sketch"
  | "p36-taken-on-the-board"
  | "p37-taken-with-crew"
  | "taken-with-draft"
  | "merged-with-pull-request"
  | "live-with-pull-request"
  | "ended-without-change"
  | "p41-piece-review"
  | "p56-crew-draft-ready"
  | "p57-crew-draft-wide"
  | "p77-two-drafts-ready"
  | "change-with-pull-request"
  | "merged-on-the-board"
  | "board-lanes"
  | "board-ready-picked"
  | "board-draftless-picked"
  | "taken-replied"
  | "board-replied-picked";

const SHEET_LARK = { tint: "violet", shape: "gem", state: "idle" } as const;
const SHEET_PEOPLE: Readonly<Record<string, string>> = { "u-dana": "Dana", "u-rhea": "Rhea" };
const SHEET_FACES: Readonly<Record<string, BoardFace>> = {
  "p-lark": { name: "Lark", tint: "violet", shape: "gem" },
  "p-sol": { name: "Sol", tint: "sky", shape: "squircle" },
};
/** Sol's merged change #20, which GitHub mirrors as PR #386, put on the Board by Rhea. */
const SHEET_MERGED = {
  title: "Show the newest reviews first",
  brief: "List a plant's reviews newest first, so a shopper sees what people say about it now.",
  mate: { projectId: "p-sol", name: "Sol" },
  createdAt: minutesAgo(3 * 24 * 60),
  startedAt: minutesAgo(2 * 24 * 60),
  endedAt: minutesAgo(26 * 60),
  link: `${DEFAULT_HOSTED_APP_URL}/mate/p-sol`,
  change: { repo: "shop", number: 20 },
  pullRequest: { number: 386, url: "https://github.com/example-shop/shop/pull/386" },
  result:
    "Reviews are listed newest first on every plant's page, and the order holds as more load.",
} satisfies Partial<HqAppTask>;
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

const SHEET_CREW: ProcessCrew = {
  name: "Feature crew",
  lead: { id: "nell", name: "Nell", tint: "olive" },
  builders: [
    { id: "theo", name: "Theo", tint: "sky" },
    { id: "pax", name: "Pax", tint: "coral" },
    { id: "edda", name: "Edda", tint: "amber" },
  ],
};

/** A sheet step's own work: its title, words, number, Mate, files with their diffs and check. */
interface SheetWork {
  readonly title: string;
  readonly body: string;
  readonly number: number;
  readonly mateName: string;
  readonly files: KitReviewFiles;
  readonly build: HqChange["previewBuild"];
  /** How many versions it has had accepted; none, no Versions fold. */
  readonly versions?: number | undefined;
  /** Opened from its card's Description press (P4). */
  readonly openFold?: "what-changed" | undefined;
  /** The task it is for, as HQ names it on the change. */
  readonly task?: HqChange["task"];
}

/** A change's Accept build of its previews, passed: built, then deployed (P4). */
function sheetBuild(number: number, parts: ReadonlyArray<string>): HqChange["previewBuild"] {
  return {
    id: `accept-${String(number)}`,
    number,
    repos: [{ repo: KIT_LINK.repo, head: HEAD }],
    origin: "accept",
    state: "passed",
    steps: parts.flatMap((part) => [
      { part, phase: "build" as const, state: "passed" as const },
      { part, phase: "deploy" as const, state: "passed" as const },
    ]),
    at: minutesAgo(3),
  };
}

const FOOTER_DIFF = [
  "diff --git a/web/src/layout/Footer.tsx b/web/src/layout/Footer.tsx",
  "--- a/web/src/layout/Footer.tsx",
  "+++ b/web/src/layout/Footer.tsx",
  "@@ -8,14 +8,22 @@ export function Footer() {",
  "   return (",
  '     <footer className="site-footer">',
  '-      <a href="/press">Press</a>',
  '-      <a href="/careers">Careers</a>',
  '+      <FooterGroup title="Shop" links={SHOP_LINKS} />',
  '+      <FooterGroup title="Help" links={HELP_LINKS} />',
  '+      <FooterGroup title="About" links={ABOUT_LINKS} />',
  "     </footer>",
  "diff --git a/web/src/layout/footer.css b/web/src/layout/footer.css",
  "--- a/web/src/layout/footer.css",
  "+++ b/web/src/layout/footer.css",
  "@@ -1,4 +1,4 @@",
  "-.site-footer a { margin: 0 8px; }",
  "+.site-footer { display: grid; grid-template-columns: repeat(3, 1fr); }",
].join("\n");

/** Lark's Draft #11 for a chat request: the footer tidied (P4). */
const FOOTER_WORK: SheetWork = {
  title: "Tidy the footer links",
  body: "The footer has three groups now; four dead links are gone. Dead links: Press, Careers, the old blog and the 2023 sale.",
  number: 11,
  mateName: "Lark",
  files: reviewFiles(FOOTER_DIFF, [
    ["web/src/layout/Footer.tsx", 38, 52],
    ["web/src/layout/footer.css", 12, 9],
  ]),
  build: sheetBuild(11, ["web"]),
  openFold: "what-changed",
};

/** The same Draft, done for a task Dana put on the Board: the change names it and its brief. */
const FOOTER_TASK_WORK: SheetWork = {
  ...FOOTER_WORK,
  openFold: undefined,
  task: {
    id: "task-footer",
    title: FOOTER_WORK.title,
    source: { kind: "board", putBy: "u-dana", title: FOOTER_WORK.title },
    brief:
      "Group the footer's links under **Shop**, **Help** and **About**, and drop the ones that lead nowhere.\n\nKeep the newsletter sign-up where it is.",
  },
};

const WRAP_DIFF = [
  "diff --git a/web/src/cart/GiftWrap.tsx b/web/src/cart/GiftWrap.tsx",
  "new file mode 100644",
  "--- /dev/null",
  "+++ b/web/src/cart/GiftWrap.tsx",
  "@@ -0,0 +1,2 @@",
  "+export function GiftWrap({ checked, onChange }: Props) {",
  "+}",
  "diff --git a/web/src/cart/Cart.tsx b/web/src/cart/Cart.tsx",
  "--- a/web/src/cart/Cart.tsx",
  "+++ b/web/src/cart/Cart.tsx",
  "@@ -52,6 +52,10 @@ export function CartTotals({ order }: Props) {",
  '     <Row label="Items" amount={itemsTotal(order)} />',
  '     <Row label="Delivery" amount={order.delivery} />',
  "+    {order.lines.some((line) => line.giftWrap) ? (",
  '+      <Row label="Gift wrapping" amount={GIFT_WRAP_FEE} />',
  "+    ) : null}",
  '-    <Row label="Total" amount={add(itemsTotal(order), order.delivery)} strong />',
  '+    <Row label="Total" amount={orderTotal(order)} strong />',
  "diff --git a/api/src/orders/total.ts b/api/src/orders/total.ts",
  "--- a/api/src/orders/total.ts",
  "+++ b/api/src/orders/total.ts",
  "@@ -18,7 +18,17 @@ export function orderTotal(order: Order): Money {",
  "   const items = sum(order.lines.map(lineTotal));",
  "-  return add(items, order.delivery);",
  "+  const wrap = giftWrapFee(order);",
  "+  return add(items, order.delivery, wrap);",
  " }",
  " ",
  "+/** Gift wrapping is one flat fee per order, however many plants are wrapped. */",
  '+export const GIFT_WRAP_FEE = money(4, "USD");',
  "+",
  "+function giftWrapFee(order: Order): Money {",
  "+  const wrapped = order.lines.some((line) => line.giftWrap);",
  "+  return wrapped ? GIFT_WRAP_FEE : ZERO;",
  "+}",
  " ",
  " export function lineTotal(line: OrderLine): Money {",
].join("\n");

/** Feature crew's Draft #12, its six files (P56, P57). */
const WRAP_WORK: SheetWork = {
  title: "Offer gift wrapping at checkout",
  body: "Checkout offers gift wrapping for $4 an order.",
  number: 12,
  mateName: "Lark",
  files: reviewFiles(WRAP_DIFF, [
    ["web/src/cart/GiftWrap.tsx", 42, 0],
    ["web/src/cart/Cart.tsx", 4, 1],
    ["api/src/orders/total.ts", 11, 1],
    ["api/src/orders/packingSlip.ts", 6, 0],
    ["api/test/checkout.wrap.test.ts", 58, 0],
    ["web/src/cart/cart.css", 14, 0],
  ]),
  build: sheetBuild(12, ["web", "api"]),
  versions: 1,
};

/**
 * A task opened beside a conversation, in the side panel's width: the sheet it opens as, its
 * change's (`ChangeKitState` at `state`, drawing `work`), the same as the chat opens it.
 */
function BesideTask({
  task,
  state,
  sheet,
  released,
}: {
  readonly task: HqAppTask;
  readonly state: ChangeSheetKitState;
  readonly sheet: Pick<ChangeReviewViewProps, "builtMs"> & {
    readonly face: ReviewFaceProps;
    readonly work: SheetWork;
    readonly pullRequest?: { readonly number: number; readonly url: string } | undefined;
  };
  readonly released?: ReleaseStanding | undefined;
}) {
  return (
    <div className="ms-auto flex h-dvh w-110 min-w-0 flex-col overflow-hidden border-s border-rule bg-background">
      <TaskSheetBesideView
        board={sheetBoard(task, released)}
        changeSheet={() => <ChangeKitState sheet={{ ...sheet, held: {} }} state={state} />}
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
      changeSheet={(change, close) => (
        <ChangeKitState
          sheet={{
            face: change.number === FOOTER_WORK.number ? SHEET_LARK : SHEET_SOL,
            builtMs: change.builtMs,
            work: change.number === FOOTER_WORK.number ? FOOTER_WORK : REVIEWS_WORK,
            held: { onClose: close },
          }}
          state={change.number === FOOTER_WORK.number ? SHEET_READY : SHEET_ON_STAGE}
        />
      )}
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
      changeSheet={(_change, close) => (
        <ChangeKitState
          sheet={{
            face: SHEET_LARK,
            builtMs: SHEET_BUILT_MS,
            work: { ...REVIEWS_WORK, mateName: "Lark" },
            pullRequest: SHEET_MERGED.pullRequest,
            held: { onClose: close },
          }}
          state={SHEET_ON_STAGE}
        />
      )}
      list={<ProjectAutomationView board={board} />}
      newTask={null}
      onClose={() => setSelected(null)}
      wide={wide}
    />
  );
}

/** How long the Draft's run worked, as the conversation that opens its sheet counts it. */
const SHEET_BUILT_MS = (6 * 60 + 20) * 1000;
/** How long the crew took over the Draft, from its plan to its last piece (P56, P57). */
const SHEET_CREW_BUILT_MS = 38 * 60 * 1000;
const kitState = (id: string): ChangeSheetKitState =>
  CHANGE_SHEET_KIT.find((entry) => entry.id === id)!;
const SHEET_FIRST = kitState("B-first");
const SHEET_READY = kitState("B-ready");
/** The same Draft where HQ offers the reader no Drop. */
const SHEET_READY_NO_DROP = {
  ...SHEET_READY,
  answer: { ...SHEET_READY.answer, may: SHEET_READY.answer.may.filter((may) => may !== "drop") },
};
const SHEET_ON_STAGE = kitState("B-merged-on-stage");
const SHEET_LIVE = kitState("B-merged-live");
const SHEET_SOL = { tint: "sky", shape: "squircle", state: "idle" } as const;

const REVIEWS_DIFF = [
  "diff --git a/web/src/plant/Reviews.tsx b/web/src/plant/Reviews.tsx",
  "--- a/web/src/plant/Reviews.tsx",
  "+++ b/web/src/plant/Reviews.tsx",
  "@@ -12,7 +12,7 @@ export function Reviews({ plant }: Props) {",
  "-  const reviews = plant.reviews;",
  "+  const reviews = plant.reviews.toSorted(newestFirst);",
  "   return <ReviewList reviews={reviews} />;",
].join("\n");

/** Sol's change #20: a plant's reviews, newest first. */
const REVIEWS_WORK: SheetWork = {
  title: SHEET_MERGED.title,
  body: SHEET_MERGED.result,
  number: 20,
  mateName: "Sol",
  files: reviewFiles(REVIEWS_DIFF, [["web/src/plant/Reviews.tsx", 1, 1]]),
  build: sheetBuild(20, ["web"]),
  versions: 1,
};

/**
 * One step's sheet at its own place over the page: a change's Draft (beside, wide, walked with
 * another), a Backlog task with its Take, a task a crew builds, a piece waiting on the reader.
 */
export function WorkSheetState({ step }: { readonly step: WorkSheetStep }) {
  switch (step) {
    case "p4-draft-ready":
      return (
        <ChangeKitState
          sheet={{ face: SHEET_LARK, builtMs: SHEET_BUILT_MS, work: FOOTER_WORK }}
          state={SHEET_READY}
        />
      );
    case "task-change-with-brief":
      return (
        <ChangeKitState
          sheet={{ face: SHEET_LARK, builtMs: SHEET_BUILT_MS, work: FOOTER_TASK_WORK }}
          state={SHEET_READY}
        />
      );
    case "p4-draft-ready-no-drop":
      return (
        <ChangeKitState
          sheet={{ face: SHEET_LARK, builtMs: SHEET_BUILT_MS, work: FOOTER_WORK }}
          state={SHEET_READY_NO_DROP}
        />
      );
    case "p4-draft-at-work":
      return (
        <ChangeKitState
          sheet={{ face: SHEET_LARK, builtMs: SHEET_BUILT_MS, work: FOOTER_WORK }}
          state={{ ...SHEET_READY, atWork: true }}
        />
      );
    case "p56-crew-draft-ready":
      return (
        <ChangeKitState
          sheet={{
            face: SHEET_LARK,
            crew: SHEET_CREW,
            builtMs: SHEET_CREW_BUILT_MS,
            work: WRAP_WORK,
          }}
          state={SHEET_READY}
        />
      );
    case "p57-crew-draft-wide":
      return (
        <ChangeKitState
          sheet={{
            face: SHEET_LARK,
            crew: SHEET_CREW,
            builtMs: SHEET_CREW_BUILT_MS,
            wide: true,
            work: WRAP_WORK,
          }}
          state={SHEET_READY}
        />
      );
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
    case "change-with-pull-request":
      // Sol's change #20, merged in Mate and on Stage, which GitHub mirrors as PR #386.
      return (
        <ChangeKitState
          sheet={{
            face: SHEET_SOL,
            builtMs: SHEET_BUILT_MS,
            work: REVIEWS_WORK,
            pullRequest: SHEET_MERGED.pullRequest,
          }}
          state={SHEET_ON_STAGE}
        />
      );
    case "p77-two-drafts-ready":
      return (
        <ChangeKitState
          sheet={{
            face: SHEET_LARK,
            builtMs: SHEET_BUILT_MS,
            queue: { words: "1/2", onNext: noop },
          }}
          state={SHEET_READY}
        />
      );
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
    case "p41-piece-review":
      return (
        <HarnessSheetCard label="Wrapped mark on the packing slip">
          <CrewTaskReviewView
            conflicts={NONE_OPEN}
            face={{ name: "Edda", tint: "amber", face: "idle" }}
            lead={{ name: "Nell", tint: "olive", face: "idle" }}
            mateName="Lark"
            onAsk={noop}
            onClose={noop}
            onLand={noop}
            piece={{ at: 2, of: 4 }}
            press={{ kind: "idle" }}
            builtMs={11 * 60_000}
            history={[
              { words: "Planned by Nell", at: "2026-12-06T14:03:00" },
              { words: "Accepted into the plan", at: "2026-12-06T14:04:00" },
              { words: "Built by Edda", at: "2026-12-06T14:16:00" },
            ]}
            reader={{
              person: { id: "u-dana", name: "Dana" },
              now: NOW,
              // The clock time each moment of the piece's history reads at.
              clock: (iso) => iso.slice(11, 16),
            }}
            task={reviewCrewTask({
              title: "Wrapped mark on the packing slip",
              owner: "edda" as CrewTask["owner"],
              state: "review",
              brief:
                "Mark each wrapped plant on the packing slip, so the packer wraps the right ones.",
              doneWhen: "The packing slip prints “Gift wrap” beside every wrapped plant.",
              report: "The packing slip marks wrapped plants now.",
              diffStat: { insertions: 27, deletions: 0 },
            })}
          />
        </HarnessSheetCard>
      );
  }
}

/** A sheet on its own over the stage, beside or wide as its reader asks. */
/**
 * One change state at the work sheet's own place over the page (beside, or opened wide), with what
 * its host hands the sheet: its Mate's face, its crew, the work it draws, its task.
 */
function ChangeKitState({
  state,
  sheet,
}: {
  readonly state: ChangeSheetKitState;
  readonly sheet: Pick<ChangeReviewViewProps, "queue" | "builtMs"> & {
    /** Its Mate's face, and its crew's beside it in the head. */
    readonly face?: ReviewFaceProps | undefined;
    readonly crew?: ProcessCrew | undefined;
    readonly wide?: boolean;
    /** The work the sheet's step draws, in place of the kit's colours change. */
    readonly work?: SheetWork | undefined;
    /** Its pull request on GitHub, where GitHub mirrors it. */
    readonly pullRequest?: { readonly number: number; readonly url: string } | undefined;
    /**
     * Drawn inside what holds it (a conversation's side panel, the Board's page), which frames
     * it: no card of its own, and the holder's Close, where it has one.
     */
    readonly held?: { readonly onClose?: (() => void) | undefined } | undefined;
  };
}) {
  const { work } = sheet;
  const review = (
    <KitChangeSheet
      {...changeSheetKit(state, {
        face: sheet.face,
        crew: sheet.crew,
        pullRequest: sheet.pullRequest,
        work: work === undefined ? undefined : { ...work, files: work.files.files },
      })}
      builtMs={sheet.builtMs}
      diffs={work?.files.diffs}
      onClose={sheet.held === undefined ? noop : sheet.held.onClose}
      queue={sheet.queue}
    />
  );
  return (
    <div data-kit-state={`change/${state.id}`}>
      {sheet.held === undefined ? (
        <HarnessSheetCard label={`change ${state.id}`} opensWide={sheet.wide}>
          {review}
        </HarnessSheetCard>
      ) : (
        review
      )}
    </div>
  );
}

function HarnessSheetCard({
  label,
  opensWide = false,
  children,
}: {
  readonly label: string;
  readonly opensWide?: boolean | undefined;
  readonly children: ReactNode;
}) {
  const wide = useWorkSheetWide(label, opensWide);
  return (
    <WorkSheetCard label={label} wide={wide}>
      {children}
    </WorkSheetCard>
  );
}
