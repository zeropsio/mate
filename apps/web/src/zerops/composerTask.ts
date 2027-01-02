/**
 * The composer's task entry: one mode chip whose menu holds Chat and the two ways a task reaches
 * the application's Board, each with its one line.
 *
 * - **Chat**: a message to the Mate, as always.
 * - **Task: Moss writes it** (`auto`): the words go as the person's message marked for the Board
 *   (`/board`, `PUT_ON_BOARD_NOTE`); the Mate reads the conversation and the code and proposes the
 *   whole task through `zerops_board_propose`, whose card puts it.
 * - **Task: exactly as I write it** (`manual`): a title line over the text; Put on board is the
 *   person's own put through HQ, from this conversation, and runs no Mate turn. In this mode the
 *   menu also holds who takes it (any Mate, or one of the application's Mates) and Urgent.
 *
 * The Board's New task is the same put from no conversation (`manualTaskPut` without `from`): one
 * check and one write for both doors (`useManualTaskPut`).
 *
 * Offered only where the conversation's Mate may put on its Board (`boardOffers.putFrom`, never a
 * Reader's); elsewhere the composer is Chat alone.
 */
import type { TaskWriteAction } from "@t3tools/client-runtime/data";
import type { HqPutTaskRequest, HqTaskPut } from "@t3tools/shared/hqIntake";
import { BOARD_BRIEF_MAX, BOARD_TITLE_MAX } from "@t3tools/shared/hqIntake";

import type { ComposerTaskDraft } from "~/composerDraftStore";

import type { BoardFace } from "./useBoardTasks";

/** Said where something other than a picture would go with a task. */
export const ONLY_PICTURES_GO = "Only pictures go with a task.";

export type ComposerMode = "chat" | "auto" | "manual";

/** Said where a task waits for HQ's word on whether the reader may put it. */
export const CHECKING_ACCESS = "Checking your access…";

/**
 * The mode the composer stands in, from the one the person `chose`: theirs where a task may be
 * put, Chat elsewhere and while a question waits on them (`answers`: its answer is never a task).
 * `held`: they chose a task and whether it may be put is still read, so nothing goes, least of all
 * as a message.
 */
export function composerStanding(input: {
  readonly chose: ComposerMode;
  readonly offered: boolean;
  readonly reading: boolean;
  readonly answers: boolean;
}): { readonly mode: ComposerMode; readonly held: boolean } {
  const mode = input.offered && !input.answers ? input.chose : "chat";
  const held = input.reading && !input.answers && input.chose !== "chat";
  return { mode, held };
}

/** Who takes a manual task and whether it goes first: the menu's lower part. */
export interface ComposerTaskChoice {
  /** The Mate that takes it, by project id; `null`: any Mate. */
  readonly forMate: string | null;
  readonly urgent: boolean;
}

export const ANY_MATE_NORMAL: ComposerTaskChoice = { forMate: null, urgent: false };

/** A draft that is to become no task: what one begun starts from, under a card of its own. */
export const NO_TASK: ComposerTaskDraft = {
  mode: "chat",
  title: "",
  choice: ANY_MATE_NORMAL,
  card: "",
};

export function taskModeExit(title: string, reason: "chat" | "auto" | "put") {
  return {
    mode: "chat" as const,
    title: reason === "put" ? "" : title,
    choice: ANY_MATE_NORMAL,
  };
}

/**
 * The card the composer's next put goes under, after HQ's `answer` to one under `card`: a card
 * stands for the one task it made, and a put with no answer yet is sent again under its own.
 */
export function cardAfterPut(card: string, answer: HqTaskPut | null, makeCard: () => string) {
  return answer === null ? card : makeCard();
}

interface TaskContent {
  readonly title: string;
  readonly prompt: string;
  readonly images: ReadonlyArray<{ readonly id: string }>;
  readonly choice: ComposerTaskChoice;
}

/** Whether the composer still holds what was sent: words changed while HQ answered are not on the Board. */
export function draftStands(sent: TaskContent, current: TaskContent | null) {
  return (
    current?.title === sent.title &&
    current.prompt === sent.prompt &&
    current.choice.forMate === sent.choice.forMate &&
    current.choice.urgent === sent.choice.urgent &&
    current.images.length === sent.images.length &&
    sent.images.every((image, index) => image === current.images[index])
  );
}

/** One Mate a manual task may be for: its project id and its face in the menu. */
export interface ComposerTaskTaker {
  readonly projectId: string;
  readonly face: BoardFace;
}

/** One entry of the mode menu: its name and its one line, the Mate named in it. */
export interface ComposerModeEntry {
  readonly mode: ComposerMode;
  readonly label: string;
  readonly line: string;
}

export function composerModeEntries(mateName: string): ReadonlyArray<ComposerModeEntry> {
  return [
    { mode: "chat", label: "Chat", line: `Talk with ${mateName}.` },
    {
      mode: "auto",
      label: `Task: ${mateName} writes it`,
      line: `Say what you want; ${mateName} reads this conversation and the code and writes the whole task for the Board.`,
    },
    {
      mode: "manual",
      label: "Task: exactly as I write it",
      line: "Goes on the Board as written, no analysis.",
    },
  ];
}

/**
 * What the chip says and the menu holds in `mode`: the chip's words, whether the taker and Urgent
 * stand in the menu (a manual task's own choices), and the taker and Urgent the chip names because
 * they are not the default. The words the person sent in `auto` carry no taker: the Mate's proposal
 * has no field for one (`zerops_board_propose`).
 */
export function composerModeChip(
  mode: ComposerMode,
  mateName: string,
  choice: ComposerTaskChoice,
): {
  readonly label: string;
  readonly taskChoices: boolean;
  readonly forMate: string | null;
  readonly urgent: boolean;
} {
  switch (mode) {
    case "chat":
      return { label: "Chat", taskChoices: false, forMate: null, urgent: false };
    case "auto":
      return {
        label: `Task · ${mateName} writes it`,
        taskChoices: false,
        forMate: null,
        urgent: false,
      };
    case "manual":
      return {
        label: "Task · as written",
        taskChoices: true,
        forMate: choice.forMate,
        urgent: choice.urgent,
      };
  }
}

/**
 * A manual task's put from conversation `from` (none: the Board's New task, source `board`): its
 * title and the brief it sends, the taker and Urgent where chosen; or why it cannot go yet. The title is one line HQ keeps whole; the brief is
 * counted with its pictures (`briefOverBy` gives `over`).
 */
export function manualTaskPut(input: {
  readonly title: string;
  readonly brief: string;
  /** How many characters the brief runs past what HQ keeps, its pictures counted. */
  readonly over: number;
  readonly from?:
    | {
        readonly mateProjectId: string;
        readonly conversationId: string;
        /** The conversation's last item when it was put: its trace card stands after it. */
        readonly itemId?: string | undefined;
      }
    | undefined;
  readonly choice: ComposerTaskChoice;
  /** Taken in the put's own write: a New task written for a crew. */
  readonly take?: HqPutTaskRequest["take"];
  /** Why its pictures are not what the person sees yet (`picturesBlockReason`). */
  readonly waits?: string | null;
  /** How much stands beside its text that the Board does not take: files, contexts, comments. */
  readonly besidePictures?: number;
}):
  | { readonly kind: "ready"; readonly request: HqPutTaskRequest }
  | { readonly kind: "blocked"; readonly reason: string } {
  const title = input.title.replace(/\s+/g, " ").trim();
  const brief = input.brief.trim();
  if (title === "") return { kind: "blocked", reason: "Give the task a title." };
  if (title.length > BOARD_TITLE_MAX)
    return {
      kind: "blocked",
      reason: `The title holds ${String(BOARD_TITLE_MAX)} characters.`,
    };
  if (brief === "") return { kind: "blocked", reason: "Say how it should be done." };
  const waits = input.waits ?? null;
  if (waits !== null) return { kind: "blocked", reason: waits };
  if ((input.besidePictures ?? 0) > 0) return { kind: "blocked", reason: ONLY_PICTURES_GO };
  if (input.over > 0)
    return {
      kind: "blocked",
      reason: `${input.over.toLocaleString("en")} characters past the ${BOARD_BRIEF_MAX.toLocaleString("en")} a brief holds.`,
    };
  return {
    kind: "ready",
    request: {
      title,
      brief,
      ...(input.from === undefined
        ? {}
        : {
            from: {
              mateProjectId: input.from.mateProjectId,
              conversationId: input.from.conversationId,
              ...(input.from.itemId === undefined ? {} : { itemId: input.from.itemId }),
            },
          }),
      ...(input.choice.forMate === null ? {} : { forMate: input.choice.forMate }),
      ...(input.choice.urgent ? { urgent: true } : {}),
      ...(input.take === undefined ? {} : { take: input.take }),
    },
  };
}

/**
 * A task that ended stopped or dropped put back in line (`BoardTaskOffer.putBack`): a new task with
 * its title and brief, put on the Board as a New task is, for any Mate; `null` where they would not
 * pass the put's check (`manualTaskPut`), as for a task read without its brief.
 */
export function putBackRequest(task: {
  readonly title: string;
  readonly brief: string | null;
}): HqPutTaskRequest | null {
  if (task.brief === null) return null;
  const checked = manualTaskPut({
    title: task.title,
    brief: task.brief,
    over: Math.max(0, task.brief.trim().length - BOARD_BRIEF_MAX),
    choice: ANY_MATE_NORMAL,
  });
  return checked.kind === "ready" ? checked.request : null;
}

/**
 * Where a Put back in line stands for the task it was pressed on, from its put (`appTaskPut`) and
 * the task HQ answered that it made (`made`, `null` until it answers): nothing pressed; the put
 * under way or refused, in the task's press; or, once the Board's read holds the task it made, that
 * task, where its sheet moves. A put done whose task is not known yet still stands under way.
 */
export type PutBackStanding =
  | { readonly kind: "rests" }
  | { readonly kind: "pressed"; readonly put: TaskWriteAction }
  | { readonly kind: "made"; readonly taskId: string };

export function putBackStanding(put: TaskWriteAction, made: string | null): PutBackStanding {
  if (put.kind === "idle") return { kind: "rests" };
  if (put.kind === "done")
    return made === null
      ? { kind: "pressed", put: { kind: "working", verb: put.verb } }
      : { kind: "made", taskId: made };
  return { kind: "pressed", put };
}

/**
 * Where in its conversation a task is put: at the conversation's last item, the newest of its
 * messages, never a thought (drawn inside its turn, no row of its own); none in a conversation
 * with none yet.
 */
export function putAtItem(
  messages: ReadonlyArray<{ readonly id: string; readonly role?: string }>,
): {
  readonly itemId?: string;
} {
  const last = messages.findLast((message) => message.role !== "reasoning")?.id;
  return last === undefined ? {} : { itemId: last };
}

/** A task put from this conversation by the person as written: its trace card's place. */
export interface BoardPutHere {
  readonly taskId: string;
  readonly createdAt: string;
  /** The item it was put at; `null` where its put named none. */
  readonly itemId: string | null;
}

/** What a trace card needs of a Board task: its id, when it was put, and where it came from. */
interface PutTask {
  readonly id: string;
  readonly createdAt: string;
  readonly source?:
    | {
        readonly kind: string;
        readonly mateProjectId?: string | undefined;
        readonly conversationId?: string | undefined;
        readonly itemId?: string | null | undefined;
      }
    | null
    | undefined;
}

/**
 * The tasks HQ's Board holds that were put from conversation `here` and that no board ask of the
 * conversation put (that ask's card follows its task already): each one's trace card, oldest first.
 */
export function boardPutsHere(
  tasks: ReadonlyArray<PutTask>,
  here: { readonly mateProjectId: string; readonly conversationId: string },
  asked: ReadonlySet<string>,
): ReadonlyArray<BoardPutHere> {
  return tasks
    .filter(
      (task) =>
        task.source?.kind === "conversation" &&
        task.source.mateProjectId === here.mateProjectId &&
        task.source.conversationId === here.conversationId &&
        !asked.has(task.id),
    )
    .map((task) => ({
      taskId: task.id,
      createdAt: task.createdAt,
      itemId: task.source?.itemId ?? null,
    }))
    .toSorted((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}
