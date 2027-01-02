/**
 * The Board as its views draw it — the project page's short Board, the Board's own page and a
 * task's panel — every read already done and handed in, so the harness can draw it with no account.
 */
import type { BoardTaskOffer, MonthSpend } from "@t3tools/client-runtime/data";
import type { FlowPullRequest, LiveVersion } from "@t3tools/client-runtime/zerops";
import type { CrewOnTask } from "@t3tools/client-runtime/zerops/crew/crews";
import type { HqEditTaskRequest } from "@t3tools/shared/hqIntake";
import type { BoardFace } from "~/zerops/useBoardTasks";
import type { GitLink } from "~/components/zerops/gitBrowser/GitBrowserLink";

import type { BoardChangeMateOf, BoardChangeOverview } from "./boardChanges.logic";

import type { SourceKind } from "../automation/sourceKinds";
import type { RowPress, SourceRow } from "./projectAutomation.logic";
import type { ReleaseOffer } from "../ZeropsReleaseVerb";
import type { TakeMenu } from "./takeMenu.logic";
import type { Board, BoardRow, BoardStages, WordsPress } from "./taskBoard.logic";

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
  /**
   * Accepts a task held for approval onto the queue, in the words its sheet shows
   * (`BoardRow.wordsMark`), on HQ's `approve` ask (`approveAppTask`).
   */
  readonly onApprove: (taskId: string, wordsMark?: string) => void;
  /** Dismisses a task held for approval: it ends stopped (`dismissAppTask`). */
  readonly onDismiss: (taskId: string) => void;
  /** Lets a failed standalone task's Mate try it again, on HQ's `retry` ask. */
  readonly onRetry: (taskId: string) => void;
  /** Drops one of a held task's needs that broke (`dropNeed`). */
  readonly onDropNeed: (taskId: string, neededId: string) => void;
  /**
   * Puts a task that ended stopped or dropped back in line as a new task with its title and brief
   * (`putBackRequest`), its put under way or refused standing in its press (`pressOf`); `onPut` is
   * told the new task's id once the Board holds it.
   */
  readonly onPutBack: (taskId: string, onPut: (madeId: string) => void) => void;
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
    /** `unread`: how many of its tasks this build could not read; absent for none. */
    | { readonly state: "known"; readonly board: Board; readonly unread?: number | undefined }
    | { readonly state: "failed"; readonly words: string }
    | { readonly state: "none" };
  /** The application whose Board it is; absent where a harness draws one. */
  readonly appId?: string | undefined;
  /** The organization's spend this month against its budget (`monthSpend`); `null` unknown. */
  readonly spend: MonthSpend | null;
  readonly onReadAgain: () => void;
  /** Opens a task's conversation or its change, by its in-app path. */
  readonly onOpen: (route: string) => void;
  /** Opens the conversation a task was put from. */
  readonly onOpenConversation?:
    | ((conversation: NonNullable<BoardRow["origin"]["conversation"]>) => void)
    | undefined;
  /** Opens a Mate, by its project, at its Crew tab: where a taken task's crew is at work. */
  readonly onOpenCrew?: ((projectId: string) => void) | undefined;
  /** Opens a Mate, by its project, at its Code page's What changed: what its copy holds now. */
  readonly onOpenCode?: ((projectId: string) => void) | undefined;
  /** A Mate's face by its project: a pool Mate's, or a person's own; `undefined` unknown. */
  readonly faceOf?: ((projectId: string) => BoardFace | undefined) | undefined;
  /**
   * The crew of the reader's Mate that holds a row's task (`crewOnTask`), where the Board reads
   * that Mate's crews; absent or `null`: none known.
   */
  readonly crewOnOf?:
    | ((row: {
        readonly id: string;
        readonly holder: { readonly projectId: string } | null;
      }) => CrewOnTask | null)
    | undefined;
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
   * What goes to production next (`useReleaseOffer`), which the Merged lane's heading offers with
   * its tag, opening the release's review, or why HQ offers none. Absent: HQ said nothing of it, or
   * the view offers none (the project page's short Board).
   */
  readonly release?: ReleaseOffer | undefined;
  /**
   * Where the main lane's History leads in the Git browser, per repository (`mainHistoryLinks`).
   * Empty: the project's repositories are unread or none; absent: the view offers none (the
   * project page's short Board).
   */
  readonly mainHistory?: ReadonlyArray<GitLink> | undefined;
  /**
   * The versions Live offers to pick, newest first (`liveVersions`); Live holds what HQ says the
   * picked one brought live, and every live change while none is picked. Absent: no release is
   * known, or the view offers none (the
   * project page's short Board), and Live holds the week's like Merged. Until HQ has said the
   * application, the changes' read (`BoardChangesView.read`) stands reading.
   */
  readonly versions?: ReadonlyArray<LiveVersion> | undefined;
  /**
   * Live beyond what the application's detail holds (`useBoardHistory`): the version picked, HQ's
   * count of what each version brought, the live work not read yet and the reads of more, and of
   * older versions. Absent: the view reads none (the project page's short Board), and Live holds
   * what the detail holds, no version picked.
   */
  readonly history?: BoardLiveHistory | undefined;
}

/** Live's history as the Board's page reads it (`useBoardHistory`). */
interface BoardLiveHistory {
  /** The version Live holds; `null`: every one. */
  readonly picked: string | null;
  readonly onPick: (tag: string | null) => void;
  /** How many live changes each version brought, as HQ counts them; absent until read. */
  readonly brought?: ReadonlyMap<string, number> | undefined;
  /** How many live changes HQ holds that the Board has not read; unknown while HQ's count reads. */
  readonly unread: number | undefined;
  /** Reads the next page of live work. */
  readonly onShowEarlier: () => void;
  /** Older versions may follow the ones offered: the menu offers to read them. */
  readonly versionsMore: boolean;
  readonly onShowEarlierVersions: () => void;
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

/**
 * The application's open changes as the Board draws them, beside its tasks: HQ's standing of each
 * (`sections`: the ones that ask the reader, the rest open), the Mate each is by (`mateOf`, its
 * face) and the way into a change's review.
 */
export interface BoardChangesView {
  /**
   * How the changes' read stands, in the Board's own spelling (`BoardView.read`): `reading`
   * until HQ said the application's changes, the Work they stand in and the application itself
   * (what production runs and where its work ends), with the changes in hand where they are;
   * `known` once all have answered.
   */
  readonly read:
    | { readonly state: "reading"; readonly sections?: BoardChangeOverview | undefined }
    | { readonly state: "known"; readonly sections: BoardChangeOverview };
  readonly stages?: BoardStages;
  /** HQ's words where it refuses the changes; a read that retries on its own says none. */
  readonly failure?: string | undefined;
  /** HQ stopped answering the changes' read and it is tried again: what waits says so, quietly. */
  readonly reconnecting?: boolean;
  /** The application whose changes they are. */
  readonly appId: string;
  readonly mateOf: BoardChangeMateOf;
  readonly onOpenChange: (pull: FlowPullRequest, from: HTMLElement) => void;
  /** Opens where GitHub is connected again for a repository (`boardHold`'s press). */
  /** Frees a change GitHub holds: reconnect, or the repository's page to disconnect or unarchive. */
  readonly onReconnectGithub: (hold: { readonly need: string; readonly repo: string }) => void;
}
