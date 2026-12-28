/**
 * The left menu's projects: each a heading, then its Mates, each with its
 * crew and its open changes.
 *
 * A project's heading is its name and its chips — one for its stage or
 * stages, one for production, each its word alone, turning amber or red when
 * something is wrong — and, while the project is folded, the faces of its
 * Mates, each in its state.
 * Folding or unfolding it never moves the heading.
 *
 * Under it, its Mates: the menu's own kind of row, the way a messenger lists
 * people. The face in its colour wears the conversation's state on the name's
 * line; the owner's picture comes before the name; at the right edge, when
 * the Mate last did something, or the run's clock; under the name, what the
 * person last asked, then the Mate's last words — or the step it is on, the
 * question it waits on, the error it stopped on (`mateRowView`). No word says
 * the state: the face, a dot and the words do. One band, the list's own,
 * lights the open Mate and slides to the next one opened
 * (`SidebarSelectedBand`).
 *
 * A Mate's crew stands one line under it (`SidebarCrewMinis`), lit with it as
 * one (`MateUnit`). Its open change rides its own row: the change's mark and
 * title on its line, and *Review* — the one door to merging — in its time's
 * place where the change waits on the viewer.
 * After the Mates come those being created, and the ones untouched for a week
 * folded behind their count; the projects with no work lately fold behind
 * theirs at the list's end.
 *
 * A project collapses to its heading, the usual sidebar gesture, and the menu
 * remembers it; opening one of its Mates' conversations opens it again. A
 * reload paints what the sources say as they answer: nothing of them is kept.
 *
 * Membership is its row's (`mateRow.mate`: HQ holds its Mate record), never
 * stage or production — not the live connection, so a
 * container going to sleep changes a face rather than rearranging the menu.
 * Grouping is `buildCanonicalGroupTree`, the same derivation the projects screen
 * uses, so the two surfaces can never disagree about which project an
 * environment is in; the colours are each Mate's recorded face (`mateRow.face`), likewise
 * shared. Which pull requests are a Mate's to answer for, and what the
 * chips say, are read from `groupFlow` — the same derivation the projects
 * page draws from, including recipe changes, so a chip never says what the
 * page would not.
 *
 * Everything else about the account lives on the projects screen. This is
 * where you work; that is where you manage.
 */
import { RunShimmer } from "../chat/RunShimmer";
import { PencilLineIcon, SquareKanbanIcon } from "lucide-react";
import { useState } from "react";
import { cn } from "~/lib/utils";
import { useChangedSinceShown } from "~/hooks/useChangedSinceShown";
import { MateDraftWords } from "./SidebarMateDraftWords";
import type { MateDraftOf, MateRowAskLine, MateRowReply } from "./SidebarMateRow.logic";

/** The third line's inks: the answer in the third ink, unread in the second ink, a question in ink, an error red. */
const REPLY_TONE_CLASS: Record<"muted" | "ink-2" | "ink" | "failed" | "attention", string> = {
  muted: "text-muted-foreground/91",
  "ink-2": "text-sidebar-foreground/76",
  ink: "text-sidebar-foreground",
  failed: "text-status-failed-text",
  attention: "text-status-attention-text",
};

/**
 * The row's second line, the person's (`mateRowAskLine`): what they last asked, led by whose words
 * they are (`mateAsker`), rising in as they set it; or what they are about to send, led by
 * a pen's mark the way a messenger leads an unsent message — the ask kept under it in the same cell,
 * so clearing the draft replays no rise; or, its conversation read and nobody having asked it
 * anything, that fact in the muted ink.
 */
export function MateAskLine({
  line,
  draftOf,
  rises,
}: {
  readonly line: Exclude<MateRowAskLine, { readonly kind: "sign-in" } | undefined>;
  readonly draftOf: MateDraftOf;
  /** The ask is new since the row was shown: it rises in. */
  readonly rises: boolean;
}) {
  if (line.kind === "nothing-asked") {
    return (
      <span
        className="truncate block text-body leading-5.5 phone:text-line text-muted-foreground/91"
        data-zerops-surface="sidebar-mate-nothing-asked"
      >
        {NOTHING_ASKED_YET}
      </span>
    );
  }
  const ask = line.kind === "ask" ? line.text : line.ask;
  const drafting = line.kind === "draft";
  return (
    <span className="grid min-w-0 text-body leading-5.5 phone:text-line">
      {ask === undefined ? null : (
        <AskWords
          key={ask}
          ask={ask}
          by={line.kind === "ask" ? line.by : undefined}
          hidden={drafting}
          rises={rises}
          task={line.kind === "ask" && line.task === true}
        />
      )}
      {drafting ? (
        <span
          className="col-start-1 row-start-1 truncate text-muted-foreground/91"
          data-zerops-surface="sidebar-mate-draft"
        >
          {/* Unsent: a pen's mark, never the word "Draft", which names a Mate's change. */}
          <PencilLineIcon
            aria-label="Not sent"
            className="me-1.5 inline size-[1em] align-[-0.125em] text-sidebar-foreground"
            data-zerops-surface="sidebar-mate-unsent"
            role="img"
          />
          <MateDraftWords of={draftOf} />
        </span>
      ) : null}
    </span>
  );
}

/** One ask's words: whether they rise in is settled as they are first drawn, never replayed. */
function AskWords({
  ask,
  by,
  task,
  hidden,
  rises,
}: {
  readonly ask: string;
  readonly by: string | undefined;
  readonly task: boolean;
  /** Kept under the draft. */
  readonly hidden: boolean;
  readonly rises: boolean;
}) {
  const [risesIn] = useState(rises);
  return (
    <span
      aria-hidden={hidden ? true : undefined}
      className={cn(
        "text-sidebar-foreground/76 col-start-1 row-start-1 truncate",
        hidden && "invisible",
        risesIn && "animate-words-in motion-reduce:animate-none",
      )}
    >
      {/* Whose words they are, as a messenger leads a message of yours with "You:". */}
      {by === undefined ? null : <span data-zerops-surface="sidebar-mate-asker">{`${by}:`}</span>}
      {by === undefined ? null : " "}
      {/* A task's brief: the Board's mark, as its heading in the conversation wears it. */}
      {task ? (
        <SquareKanbanIcon
          aria-label="Board task"
          className="me-1.5 inline size-[1em] align-[-0.125em] text-muted-foreground"
          data-zerops-surface="sidebar-mate-task-mark"
          role="img"
        />
      ) : null}
      <span data-zerops-surface={hidden ? undefined : "sidebar-mate-subject"}>{ask}</span>
    </span>
  );
}

const NOTHING_ASKED_YET = "Nothing asked yet";

/**
 * The Mate's words on its row's line (`mateRowView`): its last message in its state's ink — the
 * question it waits on, the error it stopped on — or, where nobody asked it anything, what its
 * first run does (a new Mate setting up), or an automated Mate's step after its task, under a
 * sweep of light (D5).
 */
export function MateReply({
  reply,
  known,
  task,
  by,
}: {
  readonly reply: Exclude<NonNullable<MateRowReply>, { readonly kind: "pending" }>;
  /** The task an automated Mate works on, named before its step. */
  readonly task?: string | undefined;
  /** Whose words they are, where not the Mate's own: a crewmate's, led by its name (`LINE_LEAD`). */
  readonly by?: string | undefined;
  /** The words are the Mate's as read, not what this browser remembered them saying. */
  readonly known: boolean;
}) {
  // The Mate's newest words rise into their line when they arrive, as its
  // status line's do in the chat; what the menu opened onto is simply there,
  // and remembered words give way to the read ones without a rise.
  const words = reply.kind === "words" ? reply.text : reply.kind === "live" ? reply.words : null;
  const wordsChanged = useChangedSinceShown(words, known);
  // Remembered as holding words to come: its place kept, empty — words on their way are only
  // true now, and an asleep face over them said the opposite.
  if (reply.kind === "held") {
    return (
      <span
        aria-hidden="true"
        className="block text-body leading-5.5 phone:text-line h-5.5"
        data-zerops-surface="sidebar-mate-held"
      />
    );
  }
  if (reply.kind === "live") {
    return (
      // The line rises as a new step arrives, and the sweep runs over its
      // words inside it: two animations, two elements — on one, the sweep's
      // took the rise's place and a new step never rose.
      // The task's title gives way, never the step: an ellipsis drawn over the sweeping step
      // read as a smear ("Thinki…" under the sweep). The step stands whole after the title.
      <span
        className={cn(
          "flex min-w-0 overflow-hidden text-body leading-5.5 phone:text-line whitespace-pre text-muted-foreground/91",
          wordsChanged && "animate-words-in motion-reduce:animate-none",
        )}
        data-zerops-surface="sidebar-mate-live-step"
        key={`live:${reply.words}`}
      >
        {task === undefined ? null : (
          <span
            className="min-w-0 truncate text-sidebar-foreground"
            data-zerops-surface="sidebar-mate-live-task"
          >
            {task}
          </span>
        )}
        <span className="shrink-0">
          {task === undefined ? null : " · "}
          <RunShimmer inline sweeps>
            {reply.words}
          </RunShimmer>
        </span>
      </span>
    );
  }
  if (by !== undefined) {
    return (
      <span
        className={cn(
          "flex min-w-0 text-body leading-5.5 phone:text-line",
          wordsChanged && "animate-words-in motion-reduce:animate-none",
        )}
        data-zerops-surface="sidebar-mate-snippet"
        key={`words:${reply.text}`}
      >
        <span className={LINE_LEAD} data-zerops-surface="sidebar-mate-said-by">{`${by}: `}</span>
        <span className={cn("min-w-0 truncate", REPLY_TONE_CLASS[reply.tone])}>{reply.text}</span>
      </span>
    );
  }
  return (
    <span
      className={cn(
        "truncate block text-body leading-5.5 phone:text-line",
        REPLY_TONE_CLASS[reply.tone],
        wordsChanged && "animate-words-in motion-reduce:animate-none",
      )}
      data-zerops-reply-tone={reply.tone}
      data-zerops-surface="sidebar-mate-snippet"
      key={`words:${reply.text}`}
    >
      {reply.text}
    </span>
  );
}

/**
 * Whose words a line says, before them, as a group chat's preview leads a message with its
 * sender: a project's row leading its Mate's, a Mate's row leading a crewmate's.
 */
export const LINE_LEAD = "shrink-0 whitespace-pre font-medium text-sidebar-foreground";
