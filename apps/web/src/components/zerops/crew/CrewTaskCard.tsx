/**
 * What a crew writes into an agent's conversation, drawn for whoever reads it (`crewToldOf`), never
 * as the person's bubble and never as the agent's own answer:
 *
 * - A piece's title heads all the crew says of it, once, and opens the piece.
 * - Somebody's words (the lead's brief or message, an answer, a crewmate's report) are that
 *   crewmate's, as every other voice's in a conversation: its face and name, its words hanging on
 *   a rule in its hue (`SpeakerTurn`), folded past a message's length.
 * - What happened to the piece, or what the crewmate was asked for by the crew itself, is one line
 *   beside its mark, with what it is about under it (a failed check's output, the files that clash).
 *
 * Above a stint's first card stands the seam that says why this conversation began and links the one
 * before it, unless the engine drew that seam itself; the engine's seams (`crew.seam`) are
 * `CrewSeamActivity`.
 *
 * The timeline knows only the message; the crew facts it needs — the board, who is in the crew, the
 * stint's origin — come from `CrewTimelineContext`, which the chat provides for a crew thread and
 * nothing provides elsewhere: there the Mate's crew is read by its name.
 */
import {
  CREW_PREVIOUS_STINT_LINK,
  CREW_TOLD_WORDS,
  crewClearedWord,
  crewClosedOutcome,
  crewSavedLine,
  crewTaskName,
  crewWentInOutcome,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type {
  CrewCard as ContractCrewCard,
  CrewSeam,
  CrewTask,
  CrewTaskPage,
  CrewTaskPageInput,
  Crewmate,
  ThreadId,
} from "@t3tools/contracts";
import {
  CheckIcon,
  CircleXIcon,
  PenLineIcon,
  ReplyIcon,
  RotateCcwIcon,
  SaveIcon,
  UsersIcon,
} from "lucide-react";
import { createContext, use, type ComponentProps, type ReactNode } from "react";

import ChatMarkdown from "../../ChatMarkdown";
import { type CrewCard, formatWorkDuration } from "../../chat/conversation.logic";
import { FoldedWords } from "../../chat/FoldedWords";
import { useKeptOpen } from "../../chat/keptOpens";
import { LineMark, NoteMark } from "../../chat/LineMark";
import { foldsLikeAMessage } from "../../chat/messageFold";
import { runClockMs, workedMs } from "../../chat/runCard.logic";
import { TEXT_EDGE } from "../../chat/runTray";
import { SpeakerTurn } from "../../chat/SpeakerTurn";
import type { RunStatus } from "../../chat/timelineRows/row";
import { cn } from "~/lib/utils";
import { ChapterHeading } from "../MateTaskCard";
import { MateFace } from "../primitives";
import type { CrewTold, CrewToldNote } from "~/zerops/crew/crewTold";
import { type CrewToldBy, type CrewToldHere, useCrewTold } from "~/zerops/crew/useCrewTold";
import { useOpenReview } from "~/zerops/review";
import type { MateTintId } from "@t3tools/shared/brand";
import { formatRunClock } from "@t3tools/client-runtime/zerops";
import { countWords } from "@t3tools/shared/listWords";
import { firstLineWords, pathNames } from "@t3tools/shared/messagePreview";
import { CrewEventLine, CrewSeamLine } from "./CrewSeamLine";
import { useSecondsNowMs } from "~/zerops/useNowMs";
import { useRecordedPerson } from "~/zerops/useZeropsMateOwners";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";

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
  /** Everyone in the crew, one of whom a message's words are of; `null` while it is unread. */
  readonly crewmates: ReadonlyArray<Crewmate> | null;
  /** The Mate whose crew it is, named where work goes into its code. */
  readonly mateName: string;
  /** Its face's colour; `null` while the Mate is unread. */
  readonly mateTint: MateTintId | null;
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

/** A message the crew wrote an agent, as the chat read it. */
interface CrewWritten {
  readonly card: CrewCard;
}

type CrewWrittenHere = CrewWritten & CrewToldHere;

function useTold(card: CrewCard, environmentId: CrewToldHere["environmentId"] | null) {
  const crew = use(CrewTimelineContext);
  const mateName = crew?.mateName ?? "the Mate";
  const mate: CrewToldBy = {
    name: mateName,
    face: crew?.mateTint == null ? null : { tint: crew.mateTint },
  };
  return {
    crew,
    mateName,
    mate,
    ...useCrewTold(card, crew, environmentId),
  };
}

export function CrewTaskCard({
  id,
  card,
  heads,
  to,
  environmentId,
}: CrewWrittenHere & {
  readonly id: string;
  /** Its piece's title stands over it (`MessagesTimelineRow`'s `heads`). */
  readonly heads: boolean;
}) {
  const crew = use(CrewTimelineContext);
  const origin = crew !== null && crew.firstCardId === id ? crew.origin : null;
  const previous = origin?.previousThreadId ?? null;
  return (
    <div className="grid min-w-0 gap-3">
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
      <div className="grid min-w-0 gap-2.5" data-crew-told="">
        {heads ? <PieceHeading card={card} environmentId={environmentId} /> : null}
        <ToldBody card={card} environmentId={environmentId} to={to} />
        {card.typed?.said === undefined ? null : <SaidAlong said={card.typed.said} />}
      </div>
    </div>
  );
}

/** A piece's title over all the crew says of it here, whole; it opens the piece's sheet. */
function PieceHeading({ card, environmentId }: Omit<CrewWrittenHere, "to">) {
  const { crew, piece } = useTold(card, environmentId);
  const openReview = useOpenReview();
  const { title, taskId } = piece;
  const open =
    taskId === null || crew === null
      ? undefined
      : () => openReview({ kind: "crew-task", environmentId, crewId: crew.crewId, taskId });
  return <ChapterHeading onOpen={open} title={title} />;
}

/** Whether a brief says its piece's title and no more: also without its "Name:" or with a full stop. */
function repeatsTitle(words: string, title: string): boolean {
  const said = words.replace(/[.!]$/u, "").toLowerCase();
  const whole = title.toLowerCase();
  return said === whole || said === whole.slice(whole.indexOf(":") + 1).trim();
}

function ToldBody({ card, environmentId, to }: CrewWrittenHere) {
  const { told, piece, named, mateName, mate } = useTold(card, environmentId);
  switch (told.kind) {
    case "piece":
      // The title already says a brief that only repeats it.
      return told.words === "" || repeatsTitle(told.words, piece.title) ? null : (
        <Voice
          by={piece.from ?? THE_CREW}
          doneWhen={told.doneWhen ?? piece.doneWhen}
          to={to}
          verb="asked"
          words={told.words}
        />
      );
    case "goal":
      return <Voice by={{ name: CREW_TOLD_WORDS.goal, face: null }} words={told.words} />;
    case "said": {
      if (isPersonsAnswer(told))
        return <Voice by={A_PERSONS_ANSWER} mark={ANSWER_MARK} words={told.words} />;
      const by = sayerOf(told, named, mate);
      return told.did === "finished" ? (
        <Voice by={by} meta={CREW_TOLD_WORDS.finished} words={told.words} />
      ) : (
        <Voice by={by} to={to} verb={told.did === "wrote" ? "told" : told.did} words={told.words} />
      );
    }
    case "sent-back":
      return told.by === null ? (
        <Voice
          by={{ name: CREW_TOLD_WORDS.sentBack, face: null }}
          mark={<RotateCcwIcon className="text-muted-foreground" />}
          words={told.words}
        />
      ) : (
        <Voice by={named(told.by)} meta={CREW_TOLD_WORDS.sentItBack} words={told.words} />
      );
    case "landed":
      return (
        <div className={cn(TEXT_EDGE, "grid min-w-0 gap-1")}>
          {told.titles.map((title) => (
            <CrewEventLine
              key={title}
              mark={<CheckIcon />}
              text={<PieceOutcome outcome={crewWentInOutcome(mateName)} title={title} />}
            />
          ))}
        </div>
      );
    case "note":
      return <CrewNote note={told.note} words={noteWords(told.note, mateName, named)} />;
  }
}

/** What a person wrote that goes with what the crew says: the words, and what they sent beside them. */
function SaidAlong({ said }: { readonly said: NonNullable<ContractCrewCard["said"]> }) {
  const sent = [
    ...(said.pictures === 0 ? [] : [countWords(said.pictures, "picture")]),
    ...(said.files === 0 ? [] : [countWords(said.files, "file")]),
  ].join(", ");
  return (
    <Voice
      by={{ name: CREW_TOLD_WORDS.along, face: null }}
      words={said.text}
      {...(sent === "" ? {} : { meta: sent })}
    />
  );
}

/** Where nobody by name wrote it. */
const THE_CREW: CrewToldBy = { name: CREW_TOLD_WORDS.crew, face: null };

/** A person's answer names nobody: its words stand under what they are, as work sent back does. */
const isPersonsAnswer = (told: Extract<CrewTold, { readonly kind: "said" }>): boolean =>
  told.did === "answered" && told.by === null && told.byMate !== true;
const A_PERSONS_ANSWER: CrewToldBy = { name: CREW_TOLD_WORDS.answered, face: null };
const ANSWER_MARK = <ReplyIcon className="text-muted-foreground" />;

/** Whose words they are: a crewmate's, the Mate's, or the crew's own. */
const sayerOf = (
  told: Extract<CrewTold, { readonly kind: "said" }>,
  named: (handle: string) => CrewToldBy,
  mate: CrewToldBy,
): CrewToldBy => (told.by !== null ? named(told.by) : told.byMate === true ? mate : THE_CREW);

const CREW_MARK = <UsersIcon className="text-muted-foreground" />;

/** Somebody's words to this conversation's agent, on the rule every other voice's hang on. */
function Voice({
  by,
  mark = CREW_MARK,
  to,
  verb,
  meta,
  words,
  doneWhen = null,
}: {
  readonly by: CrewToldBy;
  /** In the face's place where nobody by name wrote it. */
  readonly mark?: ReactNode;
  readonly to?: string | undefined;
  readonly verb?: "asked" | "told" | "answered";
  readonly meta?: string;
  readonly words: string;
  /** A handed piece's own measure, after its brief. */
  readonly doneWhen?: string | null;
}) {
  return (
    <SpeakerTurn
      face={
        by.face === null ? (
          <LineMark>{mark}</LineMark>
        ) : (
          <MateFace size={20} state="idle" tint={by.face.tint} />
        )
      }
      meta={meta}
      name={by.name}
      other={{ tint: by.face?.tint }}
      surface="crew-told"
      to={to}
      {...(verb === undefined ? {} : { verb })}
    >
      {words === "" ? undefined : (
        <FoldedWords folds={foldsLikeAMessage(`${words}\n${doneWhen ?? ""}`)}>
          {/* Its lines stand as they were written, as a person's message keeps theirs. */}
          <ChatMarkdown cwd={undefined} lineBreaks text={words} variant="answer" />
          {doneWhen === null ? null : (
            <p className="mt-3 text-prose text-foreground">
              <span className="font-medium">{CREW_TOLD_WORDS.doneWhen}:</span> {doneWhen}
            </p>
          )}
        </FoldedWords>
      )}
    </SpeakerTurn>
  );
}

/**
 * An errand of the crew's in its Mate's conversation (`crewErrands`), one line: who asked, for what,
 * and how long the Mate is or was at it. It opens in place to the crew's whole words and the Mate's
 * run and answer (`children`), which are written to the crew.
 */
export function CrewErrand({
  card,
  environmentId,
  status,
  children,
}: Omit<CrewWrittenHere, "to"> & {
  readonly status: RunStatus | null;
  readonly children: ReactNode;
}) {
  const [open, setOpen] = useKeptOpen("errand", false);
  const { told, named, mate } = useTold(card, environmentId);
  if (told.kind !== "said") return null;
  const by = sayerOf(told, named, mate);
  // Open, its words stand under the line whole.
  const first = open ? null : firstLineWords(told.words);
  return (
    <div className="grid min-w-0" data-crew-errand={open ? "open" : "closed"}>
      <SpeakerTurn
        face={
          by.face === null ? (
            <LineMark>{CREW_MARK}</LineMark>
          ) : (
            <MateFace size={20} state="idle" tint={by.face.tint} />
          )
        }
        meta={first === null ? "asked" : `asked · ${pathNames(first)}`}
        name={by.name}
        other={{ tint: by.face?.tint }}
        surface="crew-told"
        time={status === null ? undefined : <ErrandTime status={status} />}
        toggle={{ open, onToggle: () => setOpen(!open) }}
      >
        <ChatMarkdown cwd={undefined} lineBreaks text={told.words} variant="answer" />
      </SpeakerTurn>
      {open ? children : null}
    </div>
  );
}

/** How long the Mate is at an errand, turning and counting while it is, or was. */
function ErrandTime({ status }: { readonly status: RunStatus }) {
  const now = useSecondsNowMs(status.live);
  return (
    <span className="flex items-center gap-1.5 tabular-nums">
      {status.live ? <Spinner aria-hidden="true" size="sm" tone="busy" /> : null}
      {status.live ? formatRunClock(runClockMs(status, now)) : formatWorkDuration(workedMs(status))}
    </span>
  );
}

/** A note's words: what happened, or what the crewmate was asked for. */
function noteWords(
  note: CrewToldNote,
  mateName: string,
  named: (handle: string) => CrewToldBy,
): string {
  switch (note.is) {
    case "accepted":
      return CREW_TOLD_WORDS.accepted(note.by === null ? null : named(note.by).name);
    case "took":
      return CREW_TOLD_WORDS.took(mateName);
    case "took-nothing":
      return CREW_TOLD_WORDS.tookNothing(mateName);
    case "goes-on":
      return CREW_TOLD_WORDS.goesOn;
    case "report":
      return CREW_TOLD_WORDS.report;
    case "app":
      return CREW_TOLD_WORDS.app(named(note.by).name);
    case "show":
      return CREW_TOLD_WORDS.show(note.host);
    case "give-back":
      return CREW_TOLD_WORDS.giveBack(note.host);
    case "check":
      return CREW_TOLD_WORDS.checkFailed;
    case "clash":
      return CREW_TOLD_WORDS.clashes(mateName);
    case "stopped":
      return CREW_TOLD_WORDS.stopped(named(note.by).name);
    case "describe":
      return CREW_TOLD_WORDS.describe;
    case "draft":
      return CREW_TOLD_WORDS.draft;
    case "plain":
      return note.text;
  }
}

/** What kind of note it is: something broke, it went well, or the crew's own word. */
function CrewNoteMark({ note }: { readonly note: CrewToldNote }) {
  switch (note.is) {
    case "check":
      return <CircleXIcon className="text-status-failed-text" />;
    case "clash":
    case "stopped":
      return <NoteMark />;
    case "accepted":
      return <CheckIcon />;
    default:
      return <UsersIcon />;
  }
}

/** One quiet line; one that holds something to read is a voice's line with that under it. */
function CrewNote({ note, words }: { readonly note: CrewToldNote; readonly words: string }) {
  const about = noteAbout(note);
  if (about === null)
    return (
      <div className={TEXT_EDGE}>
        <CrewEventLine mark={<CrewNoteMark note={note} />} text={words} />
      </div>
    );
  return (
    <SpeakerTurn
      face={
        <LineMark>
          <CrewNoteMark note={note} />
        </LineMark>
      }
      name={words}
      other={{}}
      quiet
      surface="crew-told"
    >
      {about}
    </SpeakerTurn>
  );
}

/** What a note is about: the check's output, the clashing files, why it stopped. */
function noteAbout(note: CrewToldNote): ReactNode {
  if (note.is === "check" && note.output !== "")
    return (
      <FoldedWords folds={foldsLikeAMessage(note.output)}>
        <p className="font-mono text-line wrap-anywhere whitespace-pre-wrap text-foreground">
          {note.output}
        </p>
      </FoldedWords>
    );
  if (note.is === "clash" && note.paths.length > 0)
    return (
      <ul className="grid min-w-0 gap-1">
        {note.paths.map((path) => (
          <li className="truncate font-mono text-line text-foreground" key={path}>
            {path}
          </li>
        ))}
      </ul>
    );
  if (note.is === "stopped" && note.why !== "")
    return <p className="min-w-0 text-prose text-pretty text-foreground">{sentence(note.why)}</p>;
  return null;
}

/**
 * What the crew told its crewmate in the middle of its turn, as the crew's own line in the run: work
 * that went into the code it builds on, a note of the crew's, or somebody's words beside their face.
 */
export function CrewToldMark({ card }: CrewWritten) {
  const { told, named, mate } = useTold(card, null);
  const face =
    told.kind === "said"
      ? sayerOf(told, named, mate).face
      : told.kind === "sent-back" && told.by !== null
        ? named(told.by).face
        : null;
  if (face !== null) return <MateFace size={20} state="idle" tint={face.tint} />;
  return (
    <span className="contents text-muted-foreground [&_svg]:size-3.5">
      {told.kind === "note" ? (
        <CrewNoteMark note={told.note} />
      ) : told.kind === "landed" ? (
        <CheckIcon />
      ) : told.kind === "said" && isPersonsAnswer(told) ? (
        <ReplyIcon />
      ) : (
        <UsersIcon />
      )}
    </span>
  );
}

export function CrewToldLine({ card }: CrewWritten) {
  const said = card.typed?.said;
  if (said === undefined) return <ToldLine card={card} />;
  return (
    <div className="grid min-w-0 gap-1">
      <ToldLine card={card} />
      <p className="min-w-0 whitespace-pre-line text-foreground">
        <span className="font-medium">{CREW_TOLD_WORDS.along}</span> {said.text}
      </p>
    </div>
  );
}

function ToldLine({ card }: CrewWritten) {
  const { told, named, mateName, mate } = useTold(card, null);
  const wentIn = crewWentInOutcome(mateName);
  if (told.kind === "note")
    return (
      <Text render={<p />} variant="voice">
        {noteWords(told.note, mateName, named)}
      </Text>
    );
  if (told.kind === "landed") {
    const [first, ...more] = told.titles;
    if (more.length === 0)
      return (
        <Text render={<p />} variant="voice">
          <PieceOutcome outcome={wentIn} title={first ?? null} />
        </Text>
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
  if (told.kind === "said" && isPersonsAnswer(told))
    return (
      <p className="line-clamp-4 min-w-0 whitespace-pre-line text-foreground">
        <span className="me-1.5 font-medium">{CREW_TOLD_WORDS.answered}</span>
        {told.words}
      </p>
    );
  const by =
    told.kind === "said"
      ? sayerOf(told, named, mate)
      : told.kind === "sent-back" && told.by !== null
        ? named(told.by)
        : THE_CREW;
  return (
    <p className="line-clamp-4 min-w-0 whitespace-pre-line text-foreground">
      <span className="font-medium">{by.name}</span>
      <Text className="mx-1.5" render={<span />} variant="voice">
        {told.kind === "sent-back"
          ? CREW_TOLD_WORDS.sentItBack
          : told.kind !== "said" || told.did === "wrote"
            ? CREW_TOLD_WORDS.wrote
            : told.did === "finished"
              ? CREW_TOLD_WORDS.finished
              : told.did}
      </Text>
      {told.words}
    </p>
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
        : { title: titleOf(seam.taskId), outcome: crewWentInOutcome(mateName) }
      : seam.seam === "closed"
        ? untitled
          ? sentence(crewClosedOutcome(mateName))
          : { title: titleOf(seam.taskId), outcome: crewClosedOutcome(mateName) }
        : seam.seam === "saved"
          ? crewSavedLine(words)
          : words;
  return asEvent ? (
    <CrewEventLine
      link={link}
      mark={mark}
      text={typeof text === "string" ? text : <PieceOutcome {...text} />}
    />
  ) : (
    <CrewSeamLine
      link={link}
      text={
        typeof text === "string" ? text : `${text.title ?? CREW_TOLD_WORDS.work} ${text.outcome}`
      }
    />
  );
}

/** A piece and what became of it, as its own foot says it: "Slots · Went into Wren's code". */
function PieceOutcome({
  title,
  outcome,
}: {
  readonly title: string | null;
  readonly outcome: string;
}) {
  return (
    <>
      <span className="font-medium text-foreground">
        {title === null ? CREW_TOLD_WORDS.work : crewTaskName(title)}
      </span>
      <span aria-hidden="true"> · </span>
      {sentence(outcome)}
    </>
  );
}

/** An outcome's words standing alone: they begin its line. */
const sentence = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);

/** What kind of thing happened to the crewmate's work, as its event line's mark. */
function CrewSeamMark({ seam }: { readonly seam: CrewSeam["seam"] }) {
  switch (seam) {
    case "landed":
    case "closed":
      return <CheckIcon />;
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
