/**
 * The task card in a crewmate's chat (PRD §4.5, seam 19): the engine's
 * message that hands the crewmate its task, drawn as a task — never as the
 * person's bubble. A piece of the lead's plan is the lead's hand-out, drawn as
 * the lead's own words under its face and name, as every voice leads its turn
 * (P43). Above a stint's first card stands the seam that says why
 * this conversation began and links the one before it, unless the engine drew
 * that seam itself; the engine's seams (`crew.seam`) are `CrewSeamActivity`.
 *
 * The timeline knows only the card's text; the crew facts it needs — the
 * board, the stint's origin — come from `CrewTimelineContext`, which the chat
 * provides for a crew thread and nothing provides elsewhere.
 */
import {
  CREW_PREVIOUS_STINT_LINK,
  crewClearedWord,
  crewClosedOutcome,
  crewClosedWord,
  crewSavedLine,
  crewWentInOutcome,
  crewWentInWord,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type {
  CrewSeam,
  CrewTask,
  CrewTaskPage,
  CrewTaskPageInput,
  Crewmate,
  ThreadId,
} from "@t3tools/contracts";
import {
  CircleCheckIcon,
  GitMergeIcon,
  PenLineIcon,
  RotateCcwIcon,
  SaveIcon,
  UsersIcon,
} from "lucide-react";
import { createContext, use, useMemo, type ComponentProps, type ReactNode } from "react";

import ChatMarkdown from "../../ChatMarkdown";
import type { CrewCard } from "../../chat/conversation.logic";
import { ANSWER_CARD, ANSWER_CARD_EDGE } from "../../chat/runTray";
import { cn } from "~/lib/utils";
import { MateFace } from "../primitives";
import { crewToldOf } from "~/zerops/crew/crewTold";
import { countWords } from "@t3tools/shared/listWords";
import { crewTaskCardModel } from "./CrewTaskCard.logic";
import { CrewEventLine, CrewSeamLine } from "./CrewSeamLine";
import { useRecordedPerson } from "~/zerops/useZeropsMateOwners";
import { Text } from "~/components/ui/text";
import { ChapterCaption, ChapterHeading, useChapterBrief } from "../MateTaskCard";
import { TaskBrief } from "../TaskBrief";

export interface CrewTimeline {
  /** The crew whose crewmate's conversation this is: its pieces' presses and sheets reach it. */
  readonly crewId: string;
  /** The timeline row of the stint's first card, while the conversation is loaded from its start. */
  readonly firstCardId: string | null;
  /** Why this stint began, and the stint before it; `null` for a crewmate's first conversation. */
  readonly origin: { readonly text: string; readonly previousThreadId: ThreadId | null } | null;
  readonly tasks: ReadonlyArray<CrewTask>;
  /** Whose conversation this is: its handle, and the crewmate once the crew is read. */
  readonly crewmate: { readonly handle: string; readonly profile: Crewmate | null };
  /** The crew's lead, whose plan hands out its pieces; `null` for a crew nobody leads. */
  readonly lead: Crewmate | null;
  /** The Mate whose crew it is, named where work goes into its code. */
  readonly mateName: string;
  readonly onOpenThread: (threadId: ThreadId) => void;
  /**
   * Saves its job's first line, written in place on its page: `null` once saved, else why not;
   * `null` for a viewer who may not change the crew.
   */
  readonly onSaveJob: ((line: string) => Promise<string | null>) | null;
  /**
   * Reads the crewmate's finished work past the engine's bounded board (`crew.taskPage`); absent
   * where the board holds all of it (V1), or the Mate does not serve the read.
   */
  /** Reads a page of the crewmate's finished work in this crew. */
  readonly readTaskPage?:
    | ((input: Omit<CrewTaskPageInput, "crewId">) => Promise<CrewTaskPage>)
    | undefined;
}

export const CrewTimelineContext = createContext<CrewTimeline | null>(null);

const NO_TASKS: ReadonlyArray<CrewTask> = [];

/** A message the crew wrote its crewmate, as the chat read it. */
interface CrewWritten {
  readonly card: CrewCard;
}

export function CrewTaskCard({
  id,
  card,
  handOut,
}: CrewWritten & {
  readonly id: string;
  /** The lead handed it out from its plan (`MessagesTimelineRow`'s `handOut`). */
  readonly handOut: boolean;
}) {
  const crew = use(CrewTimelineContext);
  const tasks = crew?.tasks ?? NO_TASKS;
  const model = useMemo(() => crewTaskCardModel(card, tasks), [card, tasks]);
  const origin = crew !== null && crew.firstCardId === id ? crew.origin : null;
  const previous = origin?.previousThreadId ?? null;
  // The heading already says a brief that only repeats it.
  const brief = model.text.trim() === model.heading.trim() ? "" : model.text.trim();
  const fold = useChapterBrief(brief !== "" || model.doneWhen !== null);
  const lead = handOut ? (crew?.lead ?? null) : null;
  return (
    <div className="flex flex-col gap-3">
      {origin === null ? null : (
        <CrewSeamLine
          link={
            previous === null
              ? undefined
              : { label: CREW_PREVIOUS_STINT_LINK, onOpen: () => crew?.onOpenThread(previous) }
          }
          text={origin.text}
        />
      )}
      {lead !== null && model.text !== "" ? (
        <CrewHandOut lead={lead} words={model.text} />
      ) : (
        <CrewTaskHeading brief={brief} fold={fold} model={model} />
      )}
    </div>
  );
}

/**
 * The lead's hand-out: its words, as the lead wrote them, under its face and name, on the card
 * every answer in the conversation stands on (the row already stands on the card's edge).
 */
function CrewHandOut({ lead, words }: { readonly lead: Crewmate; readonly words: string }) {
  return (
    <div className={ANSWER_CARD} data-crew-hand-out="">
      <div className={cn(ANSWER_CARD_EDGE, "pt-3")}>
        <div className="flex min-w-0 items-center gap-2">
          <MateFace size={20} state="idle" tint={lead.tint} />
          <span className="min-w-0 truncate text-prose font-medium text-foreground">
            {lead.displayName}
          </span>
        </div>
      </div>
      <div className={cn(ANSWER_CARD_EDGE, "pt-2 pb-3.5")}>
        <ChatMarkdown
          cwd={undefined}
          // Its lines stand as the lead wrote them, as a person's message keeps theirs.
          lineBreaks
          text={words}
          variant="answer"
        />
      </div>
    </div>
  );
}

function CrewTaskHeading({
  model,
  brief,
  fold,
}: {
  readonly model: ReturnType<typeof crewTaskCardModel>;
  readonly brief: string;
  readonly fold: ReturnType<typeof useChapterBrief>;
}) {
  return (
    <>
      {/* A crewmate's task heads its chapter as a task heads one in the Mate's conversation: a
          heading on the text edge and its caption, what it asks folded behind "Brief" — never a
          box (a box is what waits on the reader). */}
      <div className="grid min-w-0" data-crew-task-card>
        <ChapterHeading
          brief={fold}
          mark={<UsersIcon aria-hidden="true" className="text-muted-foreground" />}
          title={model.heading}
        />
        <ChapterCaption open={fold?.open === true} words={model.caption}>
          {fold === undefined ? null : (
            <>
              {brief === "" ? null : <TaskBrief text={brief} />}
              {model.doneWhen === null ? null : (
                <Text render={<p />} variant="description">
                  <span className="font-medium text-foreground">Done when:</span> {model.doneWhen}
                </Text>
              )}
            </>
          )}
        </ChapterCaption>
      </div>
    </>
  );
}

/**
 * What the crew told its crewmate in the middle of its turn (`crewToldOf`), as the crew's own line in
 * the run: work that went into the code it builds on, or somebody's words to it, beside the lead's
 * face where they are the lead's.
 */
function useCrewTold({ card }: CrewWritten) {
  const crew = use(CrewTimelineContext);
  const told = crewToldOf(card);
  const lead = told.kind === "said" && crew?.lead?.handle === told.by ? (crew?.lead ?? null) : null;
  return { told, lead, wentIn: crewWentInOutcome(crew?.mateName ?? "the Mate") };
}

export function CrewToldMark(written: CrewWritten) {
  const { told, lead } = useCrewTold(written);
  if (told.kind === "landed")
    return <GitMergeIcon aria-hidden="true" className="size-3.5 text-status-ok" />;
  if (lead !== null) return <MateFace size={20} state="idle" tint={lead.tint} />;
  return <UsersIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />;
}

export function CrewToldLine(written: CrewWritten) {
  const { told, lead, wentIn } = useCrewTold(written);
  if (told.kind === "said")
    return (
      <p className="line-clamp-4 min-w-0 whitespace-pre-line text-foreground">
        <span className="font-medium">
          {lead?.displayName ?? (told.by === null ? "The crew" : `@${told.by}`)}
        </span>
        <Text className="mx-1.5" render={<span />} variant="voice">
          wrote
        </Text>
        {told.words}
      </p>
    );
  const [first, ...more] = told.titles;
  if (more.length === 0)
    return (
      <p className="min-w-0 text-foreground">
        <span className="font-medium">{first}</span>
        <Text className="ms-1.5" render={<span />} variant="voice">
          {wentIn}
        </Text>
      </p>
    );
  return (
    <div className="grid min-w-0 text-foreground">
      <Text render={<p />} variant="voice">
        {countWords(told.titles.length, "piece")} {wentIn}
      </Text>
      {told.titles.map((title) => (
        <p className="font-medium" key={title}>
          {title}
        </p>
      ))}
    </div>
  );
}

/**
 * A seam the crew engine drew across the chat (`crew.seam`): work that went
 * into the Mate's code, or closed with nothing to add, by its title; a save
 * by what changed (`crewSavedLine`); and a new conversation linked to the one before it.
 */
export function CrewSeamActivity({
  seam,
  words,
  asEvent = false,
  untitled = false,
}: {
  readonly seam: CrewSeam;
  readonly words: string;
  /** Among the conversation's rows, a restart is said as an event; in a card, across it. */
  readonly asEvent?: boolean;
  /** At the foot of its own task's answer, under that task's heading: what became of it alone. */
  readonly untitled?: boolean;
}) {
  const crew = use(CrewTimelineContext);
  const previous = seam.seam === "stint" ? seam.previousThreadId : null;
  const mateName = crew?.mateName ?? "the Mate";
  const titleOf = (taskId: string) => crew?.tasks.find((task) => task.id === taskId)?.title ?? null;
  const link =
    previous === null || crew === null
      ? undefined
      : { label: CREW_PREVIOUS_STINT_LINK, onOpen: () => crew.onOpenThread(previous) };
  const mark = <CrewSeamMark seam={seam.seam} />;
  if (seam.seam === "stint" && seam.by !== undefined) {
    return <CrewClearedLine asEvent={asEvent} by={seam.by} link={link} mark={mark} words={words} />;
  }
  const text =
    seam.seam === "landed"
      ? untitled
        ? sentence(crewWentInOutcome(mateName))
        : crewWentInWord(titleOf(seam.taskId), mateName)
      : seam.seam === "closed"
        ? untitled
          ? sentence(crewClosedOutcome(mateName))
          : crewClosedWord(titleOf(seam.taskId), mateName)
        : seam.seam === "saved"
          ? crewSavedLine(words)
          : words;
  return asEvent ? (
    <CrewEventLine link={link} mark={mark} text={text} />
  ) : (
    <CrewSeamLine link={link} text={text} />
  );
}

/** An outcome's words standing alone: they begin its line. */
const sentence = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);

/** What kind of thing happened to the crewmate's work, as its event line's mark. */
function CrewSeamMark({ seam }: { readonly seam: CrewSeam["seam"] }) {
  switch (seam) {
    case "landed":
      return <GitMergeIcon className="text-status-ok" />;
    case "closed":
      return <CircleCheckIcon />;
    case "saved":
      return <PenLineIcon />;
    case "swept":
      return <SaveIcon />;
    case "stint":
      return <RotateCcwIcon />;
  }
}

/**
 * *Start fresh*'s line, naming who pressed it: a colleague's press is never "You". Only this line
 * follows a person's name.
 */
function CrewClearedLine({
  by,
  words,
  link,
  mark,
  asEvent,
}: {
  readonly by: string;
  readonly words: string;
  readonly link: ComponentProps<typeof CrewSeamLine>["link"];
  readonly mark: ReactNode;
  readonly asEvent: boolean;
}) {
  const clearedBy = useRecordedPerson(by);
  const text = clearedBy === null ? words : crewClearedWord(clearedBy);
  return asEvent ? (
    <CrewEventLine link={link} mark={mark} text={text} />
  ) : (
    <CrewSeamLine link={link} text={text} />
  );
}
