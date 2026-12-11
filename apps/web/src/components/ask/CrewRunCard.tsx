/**
 * A crew run as its one card in the conversation, a member of the conversation's own card
 * (`ConversationCard`): the lead's face in the mark's place, the run's title and the rest of the
 * crew beside it, ··· with the quiet ways on, and the reader's one press in its last row. Under the
 * title, compact and literal: one row of what waits on the reader — the face of whom it is about
 * and its words — else the one sentence the count cannot say; one line of how far the run is, a
 * meter with its figures and the run's state in a word; then a fold with every piece as a row
 * (its builder's face, its name, where it stands in a word) beside what the run used of its
 * limits while it runs; the press last. It draws `crewRunCard`'s answer and decides nothing; `useCrewRunCard`
 * reads it for a card in a conversation and wires its presses, and `useCrewRunNow` the same for
 * the crew's current run, whose rows, usage and press the conversation's header draws with this
 * file's parts.
 */
import { MATE_WORD } from "@t3tools/client-runtime/zerops/mateWord";
import { NEED_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { crewRunOfCard, crewRunPhase } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { CREW_PROCESS_WORDS, CREW_SETUP_WORDS } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewCommand, EnvironmentId, ScopedThreadRef, ThreadId } from "@t3tools/contracts";
import type { MateTintId } from "@t3tools/shared/brand";
import { ChevronDownIcon, ClockIcon, EllipsisIcon, GaugeIcon } from "lucide-react";
import { type ReactNode, use, useMemo, useState } from "react";

import { cn } from "~/lib/utils";
import { openCrewTab } from "~/zerops/crew/crewTab";
import { useCrew } from "~/zerops/crew/useCrew";
import { useCrewAccess } from "~/zerops/crew/useCrewAccess";
import { useCrewCommand } from "~/zerops/crew/useCrewCommand";
import { useCrewMeter } from "~/zerops/crew/useCrewMeter";
import { useOpenReview } from "~/zerops/review";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useNowMs } from "~/zerops/useNowMs";
import { useMateAppId } from "~/zerops/useTaskSession";
import { useEnvironmentProjectRef } from "~/zerops/useZeropsFeeds";
import { useHqProjectPerson, zeropsMateOwnerOf } from "~/zerops/useZeropsMateOwners";
import { useZeropsMate } from "~/zerops/useZeropsMates";
import { usePanelDraws } from "../chat/conversationWatch";
import { crewModePressLock } from "../zerops/crew/CrewHead.logic";
import { crewPressFailedWords } from "~/zerops/crew/useCrewCommand";
import { useCrewAddPorts } from "~/zerops/crew/useCrewAddPorts";
import { TimelineCrewEndsCtx } from "../chat/timelineContext";
import { Button, InlineButton } from "../ui/button";
import { Failure } from "../ui/failure";
import { Input } from "../ui/input";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { Meter } from "../ui/meter";
import { Row } from "../ui/row";
import { Text } from "../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { CrewRunDialog, type CrewRunDialogAsk } from "../zerops/crew/CrewRunDialog";
import { MateDot } from "../zerops/MateDot";
import { MateFace } from "../zerops/primitives";
import { AskGlyph, ConversationCard } from "./AskCard";
import { CrewFold, type CrewReportFace, CrewReportGroups, useCrewReportFaces } from "./CrewReport";
import {
  type CrewRunCard,
  type CrewRunFace,
  type CrewRunMenuItem,
  type CrewRunPiece,
  type CrewRunPress,
  type CrewRunPressAction,
  type CrewRunNowInput,
  type CrewRunReply,
  type CrewRunTone,
  type CrewRunViewer,
  crewRunCard,
  crewRunCardSharer,
  crewRunNotice,
  crewRunNow,
  crewRunProgressLine,
} from "./crewRunCard.logic";

/** A face's mood from how it stands in the run: at work, needing someone, or at rest. */
const moodOf = (face: CrewRunFace): "working" | "needs" | "idle" =>
  face.state === "working"
    ? "working"
    : face.state === "asks" || face.state === "broke" || face.state === "late"
      ? "needs"
      : "idle";

/** One crewmate's face in the mood of what it is at; a corner mark where it needs someone. */
function RosterFace({ face }: { readonly face: CrewRunFace }) {
  const mood = moodOf(face);
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span className={cn("relative flex shrink-0", face.state === "coming" && "opacity-45")} />
        }
      >
        <MateFace size={20} state={mood} tint={face.tint} />
        {mood === "needs" ? (
          <MateDot
            ground="row"
            place="corner"
            tone={face.state === "broke" ? "failed" : "attention"}
          />
        ) : null}
      </TooltipTrigger>
      <TooltipPopup className="max-w-xs">{face.words}</TooltipPopup>
    </Tooltip>
  );
}

/** The rest of the crew as overlapped faces, after the title. */
function Roster({ faces }: { readonly faces: ReadonlyArray<CrewRunFace> }) {
  return (
    <span className="flex shrink-0 items-center">
      {faces.map((face, index) => (
        <span
          className={index === 0 ? "flex" : "-ms-1 flex"}
          key={face.handle}
          style={{ zIndex: faces.length - index }}
        >
          <RosterFace face={face} />
        </span>
      ))}
    </span>
  );
}

export function Press({
  press,
  onPress,
}: {
  readonly press: CrewRunPress;
  readonly onPress: (press: CrewRunPress, from: HTMLElement) => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            className="@max-md:flex-1"
            disabled={press.disabled}
            onClick={(event) => onPress(press, event.currentTarget)}
            size="md"
            variant={press.variant}
          />
        }
      >
        {press.label}
      </TooltipTrigger>
      <TooltipPopup className="max-w-xs">{press.does}</TooltipPopup>
    </Tooltip>
  );
}

/**
 * A question of the crew's answered on its card, in the press's place: each choice its asker offers
 * a press of its own, else a field for the reader's words and Answer, which Enter presses too.
 */
function Reply({
  reply,
  disabled,
  onAnswer,
}: {
  readonly reply: CrewRunReply;
  readonly disabled: boolean;
  readonly onAnswer: (reply: CrewRunReply, text: string) => void;
}) {
  const [text, setText] = useState("");
  if (reply.choices.length > 0)
    return reply.choices.map((choice) => (
      <Button
        className="@max-md:flex-1"
        disabled={disabled}
        key={choice}
        onClick={() => onAnswer(reply, choice)}
        size="md"
        variant="secondary"
      >
        {choice}
      </Button>
    ));
  const answer = text.trim();
  return (
    <form
      className="flex min-w-0 flex-1 items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (answer.length === 0) return;
        onAnswer(reply, answer);
        setText("");
      }}
    >
      <span className="flex min-w-0 flex-1">
        <Input
          aria-label={CREW_PROCESS_WORDS.answerField}
          disabled={disabled}
          onChange={(event) => setText(event.target.value)}
          placeholder={CREW_PROCESS_WORDS.answerField}
          value={text}
        />
      </span>
      <Button disabled={disabled || answer.length === 0} size="md" type="submit">
        {NEED_WORDS.answer}
      </Button>
    </form>
  );
}

/** The quiet ways on, behind one mark at the card's end (`ConversationCard`'s `more`). */
function More({
  menu,
  onMenu,
}: {
  readonly menu: ReadonlyArray<CrewRunMenuItem>;
  readonly onMenu: (item: CrewRunMenuItem) => void;
}) {
  return (
    <Menu>
      <MenuTrigger
        render={<Button aria-label="More for this run" size="icon-sm" variant="ghost" />}
      >
        <EllipsisIcon />
      </MenuTrigger>
      <MenuPopup align="end">
        {menu.map((item) => (
          <MenuItem key={item.label} onClick={() => onMenu(item)}>
            {item.label}
          </MenuItem>
        ))}
      </MenuPopup>
    </Menu>
  );
}

/** A sentence's ink by its tone: what waits on the reader in full ink, a failure red. */
const NOTICE_INK: Readonly<Record<CrewRunTone, string>> = {
  quiet: "text-muted-foreground",
  busy: "text-muted-foreground",
  waiting: "text-foreground",
  failed: "text-status-failed-text",
  ok: "text-muted-foreground",
  held: "text-muted-foreground",
};

/**
 * One row: the face of whom it is about, its words, and how long it has waited; `end` holds a press
 * at the row's end where the row's surface has no other seat for it.
 */
function NoticeRow({
  face,
  words,
  tone,
  waited = null,
  end,
}: {
  readonly face: { readonly tint: MateTintId; readonly mood: "working" | "needs" | "idle" } | null;
  readonly words: ReactNode;
  readonly tone: CrewRunTone;
  readonly waited?: string | null;
  readonly end?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      {face === null ? null : <MateFace size={20} state={face.mood} tint={face.tint} />}
      <Text className="line-clamp-2 min-w-0 flex-1" render={<p />} variant="remark">
        <span className={NOTICE_INK[tone]}>{words}</span>
        {waited === null ? null : <span className="tabular-nums">{` · ${waited}`}</span>}
      </Text>
      {end === undefined ? null : <span className="flex shrink-0">{end}</span>}
    </div>
  );
}

/** What waits on the reader, else what the count cannot say: one row, or nothing. */
function Notice({ card, end }: { readonly card: CrewRunCard; readonly end?: ReactNode }) {
  const notice = crewRunNotice(card);
  if (notice === null) return null;
  const face = card.roster.find((each) => each.handle === notice.face);
  return (
    <NoticeRow
      end={end}
      face={
        face === undefined
          ? null
          : { tint: face.tint, mood: card.waits === null ? moodOf(face) : "needs" }
      }
      tone={notice.tone}
      waited={card.waits?.waited ?? null}
      words={notice.words}
    />
  );
}

/**
 * How far the run is, on one line: one meter, its figures and where they are, then the run's state
 * in a word in a seat that stays at the line's end, so nothing moves as the run goes on.
 */
function ProgressLine({ card }: { readonly card: CrewRunCard }) {
  const line = crewRunProgressLine(card);
  if (line === null) return null;
  const { meter } = line;
  return (
    <div className="flex min-w-0 items-center gap-3">
      {meter === null ? null : (
        <span className="flex w-24 shrink-0">
          <Meter
            label={`${meter.count} ${line.place}`}
            size="md"
            tone={
              meter.inCode === meter.total
                ? "success"
                : card.phase === "stopped"
                  ? "neutral"
                  : "primary"
            }
            value={meter.inCode / meter.total}
          />
        </span>
      )}
      <Text className="min-w-0 flex-1" render={<p />} truncate variant="remark">
        {meter === null ? null : (
          <>
            <span className="text-foreground tabular-nums">{meter.count}</span>
            {` ${line.place}`}
          </>
        )}
        {line.state === null ? null : (
          <span className="tabular-nums">{meter === null ? line.state : ` · ${line.state}`}</span>
        )}
      </Text>
    </div>
  );
}

/** A piece's place word, by its tone: waits on the reader amber, broke red, at work in full ink. */
const PLACE_INK: Readonly<Record<NonNullable<CrewRunPiece["tone"]>, string>> = {
  attention: "text-status-attention-text",
  failed: "text-status-failed-text",
  busy: "text-foreground",
  off: "text-muted-foreground",
};

/**
 * One piece as a row: its builder's face, at work while it builds, its name, and where it stands
 * in a word. Its whole title and what it waits for on hover; a press where it opens something.
 */
export function PieceLine({
  piece,
  builder,
  onPiece,
}: {
  readonly piece: CrewRunPiece;
  readonly builder: CrewRunFace | undefined;
  readonly onPiece: (piece: CrewRunPiece, from: HTMLElement) => void;
}) {
  const named = [piece.title, builder?.name, piece.words].filter(Boolean).join(" · ");
  const row = {
    "aria-label": named,
    lead:
      builder === undefined ? undefined : (
        <MateFace size={16} state={piece.busy ? "working" : "idle"} tint={builder.tint} />
      ),
    meta:
      piece.place === null ? undefined : (
        <span className={piece.tone === null ? undefined : PLACE_INK[piece.tone]}>
          {piece.place}
        </span>
      ),
    role: "listitem",
    size: "xs",
    title:
      piece.tone === "off" ? (
        <span className="text-muted-foreground">{piece.name}</span>
      ) : (
        piece.name
      ),
  } as const;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          piece.opens === null ? (
            <Row {...row} />
          ) : (
            <Row
              {...row}
              pressable
              render={
                <button onClick={(event) => onPiece(piece, event.currentTarget)} type="button" />
              }
            />
          )
        }
      />
      <TooltipPopup className="max-w-sm" side="top">
        {piece.words === null ? piece.title : `${piece.title} · ${piece.words}`}
      </TooltipPopup>
    </Tooltip>
  );
}

/** The rows the list shows before "N more", which shows them all. */
const PIECES_SHOWN = 6;

/** Every piece of the run as a row, what waits on the reader first; the first few, then the rest. */
function PieceList({
  card,
  onPiece,
}: {
  readonly card: CrewRunCard;
  readonly onPiece: (piece: CrewRunPiece, from: HTMLElement) => void;
}) {
  const [whole, setWhole] = useState(false);
  const all = whole || card.pieces.length <= PIECES_SHOWN + 1;
  const rows = all ? card.pieces : card.pieces.slice(0, PIECES_SHOWN);
  return (
    // As wide as a name and its place want, never across a wide card: the place stays by its name.
    <div className="-mx-1.5 grid min-w-0 max-w-md" role="list">
      {rows.map((piece) => (
        <PieceLine
          builder={card.roster.find((face) => face.handle === piece.who)}
          key={piece.id}
          onPiece={onPiece}
          piece={piece}
        />
      ))}
      {all ? null : (
        <Text className="ps-6 pt-1" render={<p />} variant="note">
          <InlineButton onClick={() => setWhole(true)} tone="muted">
            {`${card.pieces.length - PIECES_SHOWN} more`}
          </InlineButton>
        </Text>
      )}
    </div>
  );
}

/** The limits a proposed run keeps, each a figure with what it is of; the whole rule on hover. */
function Terms({ card }: { readonly card: CrewRunCard }) {
  if (card.terms === null || card.terms.figures.length === 0) return null;
  return (
    <Tooltip>
      <TooltipTrigger
        render={<span className="inline-flex items-center gap-3 align-middle tabular-nums" />}
      >
        {card.terms.figures.map((figure) => (
          <span className="inline-flex items-center gap-1 [&_svg]:size-3.5" key={figure.kind}>
            {figure.kind === "time" ? (
              <ClockIcon aria-hidden="true" />
            ) : (
              <GaugeIcon aria-hidden="true" />
            )}
            {figure.words}
          </span>
        ))}
      </TooltipTrigger>
      <TooltipPopup className="max-w-xs">{card.terms.rule}</TooltipPopup>
    </Tooltip>
  );
}

/**
 * Who is on the crew, before any piece exists: a face, a name, the job in a line; on a proposal,
 * under them the goal it gives the crew, as its Details once drew it.
 */
function CrewList({ card }: { readonly card: CrewRunCard }) {
  return (
    <div className="grid min-w-0 gap-4">
      <div className="grid min-w-0">
        {card.crew.map((member) => (
          <div
            className="grid min-w-0 grid-cols-[1rem_minmax(0,4.5rem)_minmax(0,1fr)] items-center gap-x-2.5 py-1"
            key={member.handle}
          >
            <MateFace size={16} state="idle" tint={member.tint} />
            <Text truncate variant="remark">
              <span className="text-foreground">{member.name}</span>
            </Text>
            <Text truncate variant="note">
              {member.tag === null ? member.job : `${member.tag} · ${member.job}`}
            </Text>
          </div>
        ))}
      </div>
      {card.goal === null ? null : (
        <section className="grid min-w-0 gap-1">
          <Text render={<h3 />} variant="label">
            {CREW_SETUP_WORDS.goal}
          </Text>
          <p className="line-clamp-3 whitespace-pre-line text-body text-foreground">{card.goal}</p>
        </section>
      )}
    </div>
  );
}

/**
 * What the run has used of its limits while it runs, on one quiet line: each limit's figure with a
 * small meter, the plan's with a mark where it stops.
 */
function Usage({ card }: { readonly card: CrewRunCard }) {
  if (card.usage.length === 0) return null;
  return (
    <span className="inline-flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 align-middle">
      {card.usage.map((part) => (
        <span className="inline-flex items-center gap-1.5 tabular-nums" key={part.kind}>
          {part.used === null ? null : (
            <span className="flex w-10">
              <Meter
                label={part.words}
                marker={part.stop}
                size="sm"
                tone={part.reached ? "warning" : "neutral"}
                value={Math.min(1, part.used)}
              />
            </span>
          )}
          {part.words}
        </span>
      ))}
    </span>
  );
}

/** The disclosure's words: the crew before any piece, else the pieces. */
function foldWords(card: CrewRunCard): string {
  return card.fold === "crew" ? `The crew of ${card.crew.length}` : "Pieces";
}

/** The disclosure's chevron, turned while open. */
function FoldChevron({ open }: { readonly open: boolean }) {
  return (
    <ChevronDownIcon
      aria-hidden="true"
      className={cn(
        "transition-transform duration-150 ease-out-strong motion-reduce:transition-none",
        open && "rotate-180",
      )}
    />
  );
}

/**
 * The fold's row — its disclosure, a proposal's limits or what the run used of them — and what it
 * opens: the crew before a plan, every piece after, or how its report left them.
 */
function Fold({
  card,
  line,
  faces,
  onOpenChat,
  onPiece,
  unfolded,
}: {
  readonly card: CrewRunCard;
  readonly line: ReactNode;
  readonly faces: ReadonlyArray<CrewReportFace>;
  readonly onOpenChat?: ((chat: ThreadId) => void) | undefined;
  readonly onPiece: (piece: CrewRunPiece, from: HTMLElement) => void;
  readonly unfolded: boolean;
}) {
  // A hand's choice stands; until one, it stands open where the card asks it to.
  const [own, setOwn] = useState<boolean | null>(unfolded ? true : null);
  const open = own ?? card.unfolds;
  const setOpen = setOwn;
  if (card.fold === null && card.terms === null && card.usage.length === 0) return null;
  return (
    <div className="grid min-w-0">
      <Text className="flex flex-wrap items-center gap-x-4 gap-y-1" render={<div />} variant="note">
        {card.fold === null ? null : (
          <InlineButton aria-expanded={open} onClick={() => setOpen(!open)} tone="muted">
            {card.fold === "report" ? "Pieces" : foldWords(card)}
            <FoldChevron open={open} />
          </InlineButton>
        )}
        <Terms card={card} />
        {card.terms === null ? null : line}
        <Usage card={card} />
      </Text>
      {card.fold === null ? null : (
        <CrewFold open={open}>
          <div className="grid min-w-0 pt-2">
            {card.fold === "report" && card.end !== null ? (
              <CrewReportGroups end={card.end} faces={faces} onOpenChat={onOpenChat} />
            ) : card.fold === "pieces" ? (
              <PieceList card={card} onPiece={onPiece} />
            ) : (
              <div className="pt-1">
                <CrewList card={card} />
              </div>
            )}
          </div>
        </CrewFold>
      )}
    </div>
  );
}

export interface CrewRunCardActions {
  readonly onPress: (press: CrewRunPress, from: HTMLElement) => void;
  /** Sends a question's answer: one of its choices, or the reader's words. */
  readonly onAnswer: (reply: CrewRunReply, text: string) => void;
  readonly onMenu: (item: CrewRunMenuItem) => void;
  /** A piece's row: its review where it waits for this reader's, else the Crew tab. */
  readonly onPiece: (piece: CrewRunPiece, from: HTMLElement) => void;
  /** The title's press: the Crew tab; absent where it cannot open here. */
  readonly onOpen: (() => void) | undefined;
  /** Each crewmate's face and chat, for a run only its report tells. */
  readonly faces: ReadonlyArray<CrewReportFace>;
  readonly onOpenChat?: ((chat: ThreadId) => void) | undefined;
}

export function CrewRunCardView({
  title,
  card,
  line,
  unfolded = false,
  refused = null,
  onPress,
  onAnswer,
  onMenu,
  onPiece,
  onOpen,
  faces,
  onOpenChat,
}: CrewRunCardActions & {
  readonly title: string;
  readonly card: CrewRunCard;
  /** On a proposal's quiet row, after its limits: the Board task it is for, where it builds. */
  readonly line?: ReactNode;
  /** The fold open from the first frame: a harness's look at it. */
  readonly unfolded?: boolean | undefined;
  /** Why the reader's last press did not take, until the next one. */
  readonly refused?: string | null | undefined;
}) {
  const [lead, ...rest] = card.roster;
  return (
    <ConversationCard
      end={
        card.reply !== null ? (
          <Reply disabled={card.press?.disabled === true} onAnswer={onAnswer} reply={card.reply} />
        ) : card.press === null ? null : (
          <>
            <Press onPress={onPress} press={card.press} />
            {card.beside === null ? null : <Press onPress={onPress} press={card.beside} />}
          </>
        )
      }
      mark={lead === undefined ? <AskGlyph kind="crew" /> : <RosterFace face={lead} />}
      marks={{
        role: "group",
        "aria-label": title,
      }}
      onGround={onOpen}
      title={
        <span className="flex min-w-0 items-center gap-2">
          {onOpen === undefined ? (
            <span className="min-w-0">{title}</span>
          ) : (
            <InlineButton onClick={onOpen} tone="plain">
              {title}
            </InlineButton>
          )}
          <Roster faces={rest} />
          {card.crewName === null ? null : (
            <Text className="min-w-0" render={<span />} truncate variant="remark">
              {card.crewName}
            </Text>
          )}
        </span>
      }
      more={card.menu.length === 0 ? undefined : <More menu={card.menu} onMenu={onMenu} />}
      told={false}
      // What waits on the reader marks the lead, unless the lead's own face already says it needs them.
      waits={card.waits !== null && (lead === undefined || moodOf(lead) !== "needs")}
    >
      <Notice card={card} />
      <ProgressLine card={card} />
      {card.watch === null ? null : (
        <Text render={<p />} variant="note">
          {card.watch}
        </Text>
      )}
      <Fold
        card={card}
        faces={faces}
        line={line}
        onOpenChat={onOpenChat}
        onPiece={onPiece}
        unfolded={unfolded}
      />
      {refused === null ? null : <Failure cause={refused} role="alert" size="line" />}
    </ConversationCard>
  );
}

/**
 * What a card's press starts: the card, its conversation and Draft, what goes first through the
 * dialog's own presses (the proposal's goal saved as the brief), and what Start tells the crew once
 * its run is on.
 */
export type CrewRunCardStart = NonNullable<CrewRunDialogAsk["card"]> & {
  readonly after: CrewRunDialogAsk["after"];
};

/** What a surface's Start and Finish name: the card and its Draft, and what follows Start. */
interface CrewRunSurfaceStart {
  readonly card: NonNullable<CrewRunDialogAsk["card"]>;
  readonly after: CrewRunDialogAsk["after"];
}

/** A crew run's answer, read for one surface, with its presses wired and its dialog to mount. */
interface CrewRunSurface {
  readonly card: CrewRunCard | null;
  readonly onPress: (press: CrewRunPress, from: HTMLElement) => void;
  readonly onAnswer: (reply: CrewRunReply, text: string) => void;
  /** Why the last command did not take, until the next one. */
  readonly refused: string | null;
  readonly onMenu: (item: CrewRunMenuItem) => void;
  readonly onPiece: (piece: CrewRunPiece, from: HTMLElement) => void;
  /** The Crew tab; absent where it cannot open here. */
  readonly onOpen: (() => void) | undefined;
  /** This reader may run the crew: a press on it is theirs. */
  readonly acts: boolean;
  readonly dialog: ReactNode;
}

/**
 * A crew run read off the Mate's crew, for its card or for the conversation's header, with its
 * presses wired: its head the Crew tab, a piece's review, the crew's commands, the run dialog. `ask`: the
 * card's, or `null` for the crew's current run. `start`: what Start and Finish name; `null` names
 * the card the current run names, where it names one.
 */
function useCrewRunSurface({
  environmentId,
  crewId = "",
  threadRef,
  ask,
  start,
  opensTab,
  derive,
}: {
  readonly environmentId: EnvironmentId;
  /** The crew, as its feed is read; by default the Mate's crew at work. */
  readonly crewId?: string;
  readonly threadRef: ScopedThreadRef | null;
  readonly ask: string | null;
  readonly start: CrewRunSurfaceStart | null;
  readonly opensTab: boolean;
  readonly derive: (input: CrewRunNowInput) => CrewRunCard | null;
}): CrewRunSurface {
  const whoLivesHere = useZeropsMate(environmentId);
  const mate = whoLivesHere.kind === "mate" ? whoLivesHere.mate : undefined;
  const mateName = mate?.name ?? MATE_WORD;
  const { snapshot, view, current } = useCrew(environmentId, crewId);
  // The crew the feed answered for (by default the one at work): every press names it, since the
  // Mate takes a press that names no crew for its first.
  const shownCrewId = snapshot?.crewId ?? crewId;
  const access = useCrewAccess(environmentId, snapshot);
  const commands = useCrewCommand(environmentId, undefined, shownCrewId);
  const cost = useCrewMeter(environmentId, snapshot);
  const openReview = useOpenReview();
  const appId = useMateAppId(environmentId);
  const viewerSubject = useZeropsSessionOptional()?.user?.id;
  const project = useEnvironmentProjectRef(environmentId);
  const people = useHqProjectPerson(project?.projectId ?? "");
  const owner = zeropsMateOwnerOf(people?.owner, viewerSubject);
  const [dialog, setDialog] = useState<CrewRunDialogAsk | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const addPorts = useCrewAddPorts(environmentId, shownCrewId, mate?.projectId, threadRef);
  const send = (command: CrewCommand) => {
    setRefused(null);
    void commands.send(command).then((result) => {
      if (result === null) setRefused(crewPressFailedWords(commands.lastFailure()));
    });
  };
  const run = snapshot?.run ?? null;
  // The run's clock and how long a wait stood move on, by the minute, while the run works.
  const ownRun = crewRunOfCard(run, ask);
  const nowMs = useNowMs(ownRun !== null && crewRunPhase(ownRun) === "running");
  const workingKey =
    view?.crewmates
      .filter((row) => row.working)
      .map((row) => row.crewmate.handle)
      .join("\n") ?? "";
  const working = useMemo(
    () => new Set(workingKey === "" ? [] : workingKey.split("\n")),
    [workingKey],
  );
  const [share] = useState(crewRunCardSharer);
  const lock = access.reach({ kind: "crew" });
  // Stop is every member's, as the Crew tab's head offers it; a colleague reading along has none.
  const stops = crewModePressLock("stop", run, access) === null && !access.reading;
  const viewer: CrewRunViewer =
    lock === null || access.reading
      ? { kind: "runs" }
      : {
          kind: "reads",
          lock: lock.ownership,
          owner: owner === undefined || owner.isViewer ? null : owner.name,
        };
  const card = share(
    derive({
      crew: snapshot,
      working,
      mateName,
      viewer,
      ready: current && !access.reading,
      stops,
      meter: cost.meter,
      plan: cost.plan,
      nowMs,
      opensChanges: appId !== null,
    }),
  );
  const openTab = () => {
    if (threadRef !== null) openCrewTab(threadRef);
  };
  // Finish on the crew's current run names the card that run named, so that card follows it.
  const named: CrewRunSurfaceStart | null =
    start ??
    (run?.ask === undefined || run.from === undefined
      ? null
      : {
          card: {
            key: run.ask,
            from: run.from,
            ...(run.draft === undefined ? {} : { draft: { number: run.draft.number } }),
            before: async () => true,
          },
          after: null,
        });
  const act = (press: CrewRunPressAction, from: HTMLElement | null) => {
    switch (press.kind) {
      case "start":
        setDialog(
          named === null
            ? { mode: "start", after: null }
            : { mode: "start", after: named.after, card: named.card },
        );
        return;
      case "finish":
        // A new run on what is left, naming the card, so the card follows it.
        setDialog(
          named === null
            ? { mode: "start", after: null }
            : {
                mode: "start",
                after: null,
                card: {
                  key: named.card.key,
                  from: named.card.from,
                  ...(run?.draft === undefined ? {} : { draft: { number: run.draft.number } }),
                  before: async () => true,
                },
              },
        );
        return;
      case "goOn":
        setDialog({ mode: "resume", after: null });
        return;
      case "review":
        openReview(
          { kind: "crew-task", environmentId, crewId: shownCrewId, taskId: press.taskId },
          { from },
        );
        return;
      case "changes":
        if (appId !== null)
          openReview(
            {
              kind: "change",
              groupId: appId,
              number: press.draft.number,
            },
            { from },
          );
        return;
      case "command":
        send(press.command);
        return;
      case "addPorts":
        // One press: the Mate reserves a port, and the ask to declare it is written here.
        setRefused(null);
        void addPorts(press.host).then(setRefused);
        return;
    }
  };
  return {
    card,
    acts: viewer.kind === "runs",
    onOpen: opensTab && threadRef !== null ? openTab : undefined,
    onPress: act,
    onAnswer: (reply, text) =>
      send({ _tag: "answer", handle: reply.handle, taskId: reply.taskId, text }),
    refused,
    onMenu: (item) => act(item.action, null),
    onPiece: (piece, from) => {
      if (piece.opens !== null)
        openReview(
          { kind: "crew-task", environmentId, crewId: shownCrewId, taskId: piece.opens.taskId },
          { from },
        );
    },
    dialog: (
      <CrewRunDialog
        ask={dialog}
        current={current}
        environmentId={environmentId}
        hasLead={view?.lead != null}
        mateName={mateName}
        onClose={() => setDialog(null)}
        onDone={(after) => {
          if (after !== null) void commands.send(after);
        }}
        snapshot={snapshot}
      />
    ),
  };
}

/**
 * The card of a crew run in a conversation, read off the Mate's crew, with its presses wired and
 * the run dialog mounted beside the card as `dialog`. `proposal`: the run the card proposes, or
 * `null` for a card that draws only a run its own press started. `start`: what Start begins, for a
 * card that may start a run.
 */
export function useCrewRunCard({
  threadRef,
  ask,
  proposal,
  draftClosed,
  start,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly ask: string;
  readonly proposal: { readonly why: string | null; readonly goal: string } | null;
  readonly draftClosed: boolean;
  readonly start: CrewRunCardStart;
}): CrewRunCardActions & {
  readonly card: CrewRunCard | null;
  readonly refused: string | null;
  readonly dialog: ReactNode;
} {
  const report = use(TimelineCrewEndsCtx).get(ask) ?? null;
  const { faces, onOpenChat } = useCrewReportFaces(threadRef.environmentId, threadRef);
  const { after, ...card } = start;
  const surface = useCrewRunSurface({
    environmentId: threadRef.environmentId,
    threadRef,
    ask,
    start: { card, after },
    opensTab: usePanelDraws({ kind: "crew" }),
    derive: (input) => crewRunCard({ ...input, key: ask, proposal, report, draftClosed }),
  });
  return { ...surface, faces, onOpenChat };
}

/**
 * The crew's current run, whichever card named it, as the conversation's header reads it
 * (`crewRunNow`), with the same presses as its card; `null` card while the crew has no run.
 */
export function useCrewRunNow({
  environmentId,
  crewId,
  threadRef,
  opensTab,
}: {
  readonly environmentId: EnvironmentId;
  /** The crew, as its feed is read; by default the Mate's crew at work. */
  readonly crewId?: string;
  /** The conversation on screen, whose Crew tab a press opens; `null` for one being started. */
  readonly threadRef: ScopedThreadRef | null;
  readonly opensTab: boolean;
}): CrewRunSurface {
  return useCrewRunSurface({
    environmentId,
    ...(crewId === undefined ? {} : { crewId }),
    threadRef,
    ask: null,
    start: null,
    opensTab,
    derive: crewRunNow,
  });
}
