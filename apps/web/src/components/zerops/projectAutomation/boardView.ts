/**
 * The Board as its views draw it — the project page's short Board, the Board's own page and a
 * task's panel — every read already done and handed in, so the harness can draw it with no account.
 */
import type { BoardTaskOffer, MonthSpend } from "@t3tools/client-runtime/data";
import type { LiveVersion } from "@t3tools/client-runtime/zerops";
import type { HqEditTaskRequest } from "@t3tools/shared/hqIntake";
import type { BoardFace } from "~/zerops/useBoardTasks";

import type { OpenLineChange } from "../system/ProjectLineParts";
import type { RowPress, SourceKind, SourceRow } from "./projectAutomation.logic";
import type { GateStepView, MergedGateView } from "@t3tools/client-runtime/zerops/work/mergedGate";
import type { MergedGateActs, MergedGateAsk } from "../board/MergedGate";
import type { TakeMenu } from "./takeMenu.logic";
import type {
  Board,
  BoardChanges,
  BoardHeadingsRead,
  BoardRow,
  HeadingPress,
} from "@t3tools/client-runtime/data/projections/work";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { type BoardStages, type WordsPress } from "./taskBoard.logic";

/** What the reader may do with each task on the Board, and the presses; absent: a reader only. */
export interface BoardVerbs {
  /** The task's verbs as the rules offer them (`boardOffers`); `undefined`: none known. */
  readonly offerOf: (taskId: string) => BoardTaskOffer | undefined;
  /** What the task's Take offers: the reader's Mates, and the crews of each that can take it (`takeMenu`). */
  readonly takeMenuOf: (taskId: string) => TakeMenu;
  /** Where the task's press stands: its Stop asking, a write under way or refused (`taskRowPress`). */
  readonly pressOf: (taskId: string) => RowPress;
  readonly onAsk: (taskId: string) => void;
  readonly onKeep: () => void;
  readonly onStop: (taskId: string) => void;
  readonly onTake: (taskId: string, mateProjectId: string) => void;
  /** Gives the task to one of the Mate's crews, as the Crew tab's *Give it a task* does. */
  readonly onGive: (taskId: string, mateProjectId: string, crewId: string) => void;
  readonly onRelease: (taskId: string) => void;
  readonly onDone: (taskId: string) => void;
  /** Accepts a task held for approval onto the queue, on HQ's `approve` ask (`approveAppTask`). */
  readonly onApprove: (taskId: string) => void;
  /** Dismisses a task held for approval: it ends stopped (`dismissAppTask`). */
  readonly onDismiss: (taskId: string) => void;
  /** Lets a failed standalone task's Mate try it again, on HQ's `retry` ask (`retryAppTask`). */
  readonly onRetry: (taskId: string) => void;
  /** Hands the task to another Mate of its application (`handAppTask`). */
  readonly onHand: (taskId: string, mateProjectId: string) => void;
  /** Moves a queued task to the top of Backlog (`topAppTask`). */
  readonly onTop: (taskId: string) => void;
  /** Drops one of a held task's needs that broke (`dropNeed`). */
  readonly onDropNeed: (taskId: string, neededId: string) => void;
  /** Where the task's words stand in its panel: read, edited in place, or told (`taskWordsPress`). */
  readonly wordsOf: (taskId: string) => WordsPress;
  /** Opens its words for an edit in place, or its message box to tell its Mate. */
  readonly onWords: (taskId: string, kind: "editing" | "telling") => void;
  /** Closes them again, the words as they were. */
  readonly onWordsClose: () => void;
  /** Saves its edited words (`edit`): they close once HQ answers with them. */
  readonly onSaveWords: (taskId: string, request: HqEditTaskRequest) => void;
}

/**
 * The Board as its views draw it: what HQ answered, or how its read stands (`reading`, with how
 * many rows navigation says each lane will hold, so the Board keeps its height when they land;
 * `none` where the reader may not read it).
 */
export interface BoardView {
  readonly read:
    | { readonly state: "reading" }
    | { readonly state: "known"; readonly board: Board }
    | { readonly state: "failed"; readonly words: string }
    | { readonly state: "none" };
  /** The application whose Board it is; absent where a harness draws one. */
  readonly appId?: string | undefined;
  /**
   * The organization's spend this month against its budget (`monthSpend`); `"reading"` while its
   * read is under way, when the head holds its place; `null` where it cannot be read.
   */
  readonly spend: MonthSpend | "reading" | null;
  readonly onReadAgain: () => void;
  /** Opens a task's conversation or its change, by its in-app path. */
  readonly onOpen: (route: string) => void;
  /** Opens the conversation a task was put from. */
  readonly onOpenConversation?:
    | ((conversation: NonNullable<BoardRow["origin"]["conversation"]>) => void)
    | undefined;
  /** Opens a Mate, by its project, at its Crew tab: where a taken task's crew is at work. */
  readonly onOpenCrew?: ((projectId: string) => void) | undefined;
  /** A Mate's face by its project: a pool Mate's, or a person's own; `undefined` unknown. */
  readonly faceOf?: ((projectId: string) => BoardFace | undefined) | undefined;
  readonly verbs?: BoardVerbs | undefined;
  /**
   * Picks a task: on the Board's page its panel opens beside the list; on the project page the
   * Board's page opens with it picked. `answer`: its answer field takes the focus as it opens.
   */
  readonly onPick?: ((taskId: string, answer?: boolean) => void) | undefined;
  /** The task whose panel stands open, on the Board's page; absent or `null`: none. */
  readonly selected?: string | null | undefined;
  /** Where picking a task leads, for a press opened elsewhere (a new tab); absent: in place only. */
  readonly pickHref?: ((taskId: string) => string) | undefined;
  /**
   * The Merged gate (`mergedGate`) and what its presses do here: Merged's first block. Absent: the
   * view draws no gate (the project page's short Board).
   */
  readonly gate?:
    | {
        readonly view: MergedGateView;
        readonly acts: MergedGateActs;
        /** Where the reader's ask to release stands; absent: not pressed. */
        readonly ask?: MergedGateAsk | undefined;
        /** The release on its way: its steps as HQ names them; absent: HQ names none. */
        readonly steps?: ReadonlyArray<GateStepView> | undefined;
      }
    | undefined;
  /**
   * Each phase's heading line (`boardHeadings`) and what its press does here. Absent: the view
   * draws its phases' names and counts only (the project page's short Board).
   */
  readonly headings?:
    | { readonly views: BoardHeadingsRead; readonly onAct: (press: HeadingPress) => void }
    | undefined;
  /**
   * The versions Live offers to pick, newest first (`liveVersions`); Live holds what HQ says the
   * picked one brought live, and every live change while none is picked. Absent: no release is
   * known, or the view offers none (the
   * project page's short Board), and Live holds the week's like Merged. `"reading"`: HQ has not
   * said the application yet, so neither what production runs, what goes next, nor where its work
   * ends is known, and the Board stands read only once it has (`boardRead`).
   */
  readonly versions?: ReadonlyArray<LiveVersion> | "reading" | undefined;
}

/** What an Owner or Admin does with the sources, on the Board's page. */
export interface SourceControls {
  /** A kind of source chosen from *Add*: its form. */
  readonly onTakeFrom: (kind: SourceKind) => void;
  /** A source's row, pressed: its form, where its Stop and its Delete are. */
  readonly onEdit: (row: SourceRow) => void;
  readonly onReadAgain: (source: Exclude<SourceKind, "github">) => void;
  readonly onOpenSettings: () => void;
}

/** A change's Mate as its row's face draws it; an automated Mate's rows name it, not a person. */
export type BoardChangeMateOf = (projectId: string) =>
  | {
      readonly name: string;
      readonly tint?: MateTintId | undefined;
      readonly shape?: MateShapeId | undefined;
      readonly automated?: boolean | undefined;
    }
  | undefined;

/**
 * The application's open changes as the Board draws them, beside its tasks: HQ's standing of each
 * (`sections`: the ones that ask the reader, the rest open), the Mate each is by (`mateOf`, its
 * face) and the way into a change's review.
 */
export interface BoardChangesView {
  /** `"reading"` until HQ said the application's changes and the Work they stand in. */
  readonly sections: BoardChanges | "reading";
  readonly stages?: BoardStages;
  /** HQ's words where the changes could not be read. */
  readonly failure?: string | undefined;
  readonly mateOf: BoardChangeMateOf;
  readonly onOpenChange: OpenLineChange;
}
