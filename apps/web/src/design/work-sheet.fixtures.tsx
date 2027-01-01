import { reviewCrewTask } from "@t3tools/client-runtime/zerops/__fixtures__/changeReview";
import type { ChangeSheetKitState } from "@t3tools/client-runtime/data/projections/work/__fixtures__/changeSheet";
import { crewFeedDelivery, crewInDraft } from "@t3tools/client-runtime/data/fixtures";
import { crewSnapshotFixture } from "@t3tools/client-runtime/zerops/crew/testing/fixtures";
import type { CrewTask } from "@t3tools/contracts";
import type { ReactElement } from "react";

import { DraftlessWorkSheet } from "~/components/chat/DraftlessWorkSheet";
import type { DraftlessPanelRead } from "~/components/chat/draftlessPanel";
import { CrewTaskReviewView } from "~/components/zerops/review/ZeropsCrewTaskReview";

import type { EvidenceFixture } from "./mount";
import type { ProjectBoardProps } from "./project-board.fixtures";
import { sketches } from "./request-pictures.fixtures";
import { minutesAgo, NOW } from "./time.fixtures";
import {
  ANSWERED_TASK,
  BACKLOG_TASK,
  CREW_TASK,
  DROPPED_TASK,
  LANES_TASKS,
  MERGED_BY_LARK,
  MERGED_TASK,
  READY_TASK,
  REPLIED_TASK,
  SCHEDULE_ASKS_TASK,
  WEBHOOK_FAILED_TASK,
  WEBHOOK_RETRY_TASK,
  SKETCH_TASK,
  workBeside,
  workBoard,
  WORKING_TASK,
  type TaskBesideProps,
} from "./work-board.fixtures";
import {
  SHEET_LARK,
  SHEET_SOL,
  SHEET_CREW,
  SHEET_BUILT_MS,
  SHEET_CREW_BUILT_MS,
  SHEET_READY,
  SHEET_READY_NO_DROP,
  SHEET_ON_STAGE,
  FOOTER_WORK,
  FOOTER_TASK_WORK,
  WRAP_WORK,
  REVIEWS_WORK,
  SHEET_MERGED,
  kitSheet,
  type KitSheetHost,
} from "./work-sheet-kit.fixtures";
import { dana, lark, readerAt } from "./work.fixtures";
import type states from "./work-sheet.states";

const noop = () => {};
const NONE_OPEN: ReadonlyArray<string> = [];

/**
 * Work Lark makes for Dana's request, no Draft yet: its sheet as its conversation hands it; with
 * `stopped`, once Lark stopped with no Draft.
 */
function making(words: string, more?: string, stopped = false, pictures = 0): WorkSheetStateProps {
  const read: DraftlessPanelRead = {
    name: {
      kind: "request",
      words,
      ...(more === undefined ? {} : { more: `${words}\n\n${more}` }),
    },
    pictures: pictures === 0 ? undefined : sketches(pictures),
    mate: lark,
    process: stopped
      ? null
      : { process: "work", mate: lark, owner: dana, at: "building", tookMs: 252_000 },
    reader: readerAt("16:40"),
    app: "weather",
    held: { files: 3, commits: 1 },
    copy: { repo: "weather", host: "webpool-2", branch: "mate/dashboard" },
    mateProjectId: undefined,
    groupId: undefined,
    onOpenCode: noop,
    onOpenDraft: noop,
  };
  return { sheet: <DraftlessWorkSheet onClose={noop} read={read} />, label: "work with no Draft" };
}

/** One step's change sheet as it stands over the page, in its card named `label`: beside, or opened wide. */
export type WorkSheetStateProps = {
  readonly sheet: ReactElement;
  readonly label: string;
  readonly opensWide?: true;
  /** The change state it shows, for `data-kit-state`. */
  readonly kit?: string;
};

/** A step as the app draws it: the Board's page, or a task beside its conversation. */
export type WorkSheetStageProps = WorkSheetStateProps | ProjectBoardProps | TaskBesideProps;

function change(
  state: ChangeSheetKitState,
  host: KitSheetHost,
  opensWide?: true,
): WorkSheetStateProps {
  return {
    sheet: kitSheet(state, host),
    label: `change ${state.id}`,
    kit: `change/${state.id}`,
    ...(opensWide === undefined ? {} : { opensWide }),
  };
}

const LARK_DRAFT = { face: SHEET_LARK, builtMs: SHEET_BUILT_MS, work: FOOTER_WORK };
const CREW_DRAFT = {
  face: SHEET_LARK,
  crew: SHEET_CREW,
  builtMs: SHEET_CREW_BUILT_MS,
  work: WRAP_WORK,
};

/**
 * Feature crew's run at work in Draft #12, as the Mate's crew feed tells it: the run's crew is the
 * Draft's, so its steps and the crew's line name the same crew.
 */
const CREW_FEED_ENVIRONMENT = "harness-feature-crew";
const CREW_FIXTURE = crewSnapshotFixture();
const CREW_AT_WORK_SNAPSHOT = crewSnapshotFixture({
  run:
    CREW_FIXTURE.run === null
      ? null
      : { ...CREW_FIXTURE.run, draft: { number: WRAP_WORK.number, branch: "gift-wrap" } },
});
const CREW_AT_WORK = {
  ...CREW_DRAFT,
  crew: crewInDraft(CREW_FEED_ENVIRONMENT, CREW_AT_WORK_SNAPSHOT, WRAP_WORK.number),
};
/** The same run finished: the crew's part is the Draft's history, its Mate's the Draft. */
const CREW_DONE_SNAPSHOT = crewSnapshotFixture({
  run:
    CREW_AT_WORK_SNAPSHOT.run === null ? null : { ...CREW_AT_WORK_SNAPSHOT.run, state: "finished" },
});
const CREW_DONE = {
  ...CREW_DRAFT,
  crew: crewInDraft(CREW_FEED_ENVIRONMENT, CREW_DONE_SNAPSHOT, WRAP_WORK.number),
};

/** The sheet with its Mate's crew feed read, as the app's store holds a frame of it. */
function crewFeedRead(
  state: WorkSheetStateProps,
  snapshot = CREW_AT_WORK_SNAPSHOT,
): EvidenceFixture<WorkSheetStateProps> {
  return {
    kind: "evidence",
    props: state,
    evidence: {
      viewer: { user: null, activeOrganization: null },
      account: {
        orgId: "harness-feature-crew-org",
        commits: [crewFeedDelivery(CREW_FEED_ENVIRONMENT, snapshot)],
      },
    },
  };
}

/** The Board as a signed-in account holds it, whose answer can be written. */
function answerable(board: EvidenceFixture<ProjectBoardProps>): EvidenceFixture<ProjectBoardProps> {
  return { ...board, evidence: { ...board.evidence, boardPresses: true } };
}

export const workSheetFixtures = {
  "p4-draft-ready": change(SHEET_READY, LARK_DRAFT),
  "p4-draft-ready-no-drop": change(SHEET_READY_NO_DROP, LARK_DRAFT),
  "p4-draft-at-work": change({ ...SHEET_READY, atWork: true }, LARK_DRAFT),
  "making-request": making(
    "feel free to do the weather dashboard",
    "Show the next five days, the rain chance for each, and keep today's card the biggest one. Use the icons we already have.",
  ),
  "making-request-short": making("feel free to do the weather dashboard"),
  "making-request-pictures": making("make the dashboard look like this", undefined, false, 2),
  "making-request-picture": making("", undefined, false, 1),
  "making-stopped": making("feel free to do the weather dashboard", undefined, true),
  "task-change-with-brief": change(SHEET_READY, { ...LARK_DRAFT, work: FOOTER_TASK_WORK }),
  "p6-backlog-task": workBoard([BACKLOG_TASK], BACKLOG_TASK),
  "p9-backlog-task-sketch": workBoard([SKETCH_TASK], SKETCH_TASK),
  "p36-taken-on-the-board": workBoard([WORKING_TASK], WORKING_TASK),
  "p37-taken-with-crew": workBoard([CREW_TASK], CREW_TASK),
  "taken-with-draft": workBeside({
    ...READY_TASK,
    startedAt: minutesAgo(12),
    takenAt: minutesAgo(12),
    workedMs: null,
  }),
  "merged-with-pull-request": workBeside(MERGED_TASK),
  "live-with-pull-request": workBeside(MERGED_TASK, true),
  "ended-without-change": workBoard([ANSWERED_TASK], ANSWERED_TASK),
  "dropped-with-its-draft": workBoard([DROPPED_TASK], DROPPED_TASK),
  "p41-piece-review": {
    label: "Wrapped mark on the packing slip",
    sheet: (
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
          brief: "Mark each wrapped plant on the packing slip, so the packer wraps the right ones.",
          doneWhen: "The packing slip prints “Gift wrap” beside every wrapped plant.",
          report: "The packing slip marks wrapped plants now.",
          diffStat: { insertions: 27, deletions: 0 },
        })}
      />
    ),
  },
  "p56-crew-draft-ready": change(SHEET_READY, CREW_DRAFT),
  "p57-crew-draft-wide": change(SHEET_READY, CREW_DRAFT, true),
  "p58-crew-draft-at-work": crewFeedRead(change({ ...SHEET_READY, atWork: true }, CREW_AT_WORK)),
  "p59-crew-draft-after-run": crewFeedRead(change(SHEET_READY, CREW_DONE), CREW_DONE_SNAPSHOT),
  "p77-two-drafts-ready": change(SHEET_READY, {
    face: SHEET_LARK,
    builtMs: SHEET_BUILT_MS,
    queue: { words: "1/2", onNext: noop },
  }),
  // Sol's change #20, merged in Mate and on Stage, which GitHub mirrors as PR #386.
  "change-with-pull-request": change(SHEET_ON_STAGE, {
    face: SHEET_SOL,
    builtMs: SHEET_BUILT_MS,
    work: REVIEWS_WORK,
    pullRequest: SHEET_MERGED.pullRequest,
  }),
  "merged-on-the-board": workBoard([MERGED_BY_LARK], MERGED_BY_LARK),
  "board-lanes": workBoard(LANES_TASKS),
  "board-ready-picked": workBoard(LANES_TASKS, READY_TASK),
  "board-draftless-picked": workBoard(LANES_TASKS, WORKING_TASK),
  "taken-replied": workBoard([REPLIED_TASK], REPLIED_TASK),
  "board-replied-picked": workBoard([...LANES_TASKS, REPLIED_TASK], REPLIED_TASK),
  "board-outside-asks": workBoard([...LANES_TASKS, SCHEDULE_ASKS_TASK, WEBHOOK_FAILED_TASK]),
  "schedule-asks": answerable(workBoard([SCHEDULE_ASKS_TASK], SCHEDULE_ASKS_TASK)),
  "webhook-failed": workBoard([WEBHOOK_FAILED_TASK], WEBHOOK_FAILED_TASK),
  "webhook-retry": workBoard([WEBHOOK_RETRY_TASK], WEBHOOK_RETRY_TASK),
} satisfies Record<
  (typeof states.states)[number]["id"],
  | WorkSheetStateProps
  | EvidenceFixture<WorkSheetStateProps>
  | EvidenceFixture<ProjectBoardProps>
  | EvidenceFixture<TaskBesideProps>
>;
