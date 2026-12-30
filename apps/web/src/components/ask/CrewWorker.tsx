/**
 * The parts of a crew on a task's lifecycle card (`ChangeCard`), as `crewOnCard` says it. Proposed,
 * the crew as a crew is drawn everywhere: its name and its line-up at 44 (a face opens that
 * crewmate's job under it). Once it has the task, its one line (`CrewLine`), which its body holds in
 * every place that draws it (`CrewBody`): its seats each captioned once before its faces, a ring on
 * whoever works, the reader's mark on their own seat while something waits on them, and at the line's
 * end how far its pieces are (`crewFarWords`). While something of it waits on the reader, their part
 * is one block in the attention wash (`CrewTurn`): their move, or why the crew stands, then their
 * answer's field and its presses. Otherwise only what the crew leads the card with: one line of words
 * (a limit it nears comes up there, alone), what this task may use while it is proposed, and the
 * crew's presses. Each part draws its answer and decides nothing; what a press does is the caller's.
 */
import { crewLineUp, type CrewLineUpReader } from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import { CREW_TASK_WORDS, CREW_WORDS } from "@t3tools/client-runtime/zerops/crew/phrases";
import { NEED_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { ChevronDownIcon } from "lucide-react";
import type { Parents, Root } from "mdast";
import { type ReactNode, type SetStateAction, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import type { Plugin } from "unified";
import { create } from "zustand";

import { cn } from "~/lib/utils";
import { onAccountLifetimeClose } from "~/zerops/accountLifetime";
import { AnimatedHeight } from "../AnimatedHeight";
import { PROVIDER_ICON_BY_PROVIDER } from "../chat/providerIconUtils";
import { Button, InlineButton } from "../ui/button";
import { Card } from "../ui/card";
import { Input } from "../ui/input";
import { Kbd } from "../ui/kbd";
import { Spinner } from "../ui/spinner";
import { StopGlyph, WaitsOnYou } from "../ui/stops";
import { Text } from "../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { CrewFace } from "../zerops/crew/CrewFace";
import { CrewLineUp, CrewmateTip, PersonAvatar } from "../zerops/primitives";
import type { CrewCardJob } from "./crewCard.logic";
import {
  type CrewCardActions,
  type CrewCardPress,
  type CrewCardReply,
  type CrewPressUnderWay,
  replyIdentity,
  sameReply,
  replyUnderPress,
  type CrewOnCard,
} from "./crewOnCard.logic";
import type { CrewRunSeatFace, CrewRunTone } from "./crewRunCard.logic";
import { PiecesMeter } from "./EndedRunRow";

/**
 * One crewmate on the crew's line (`CrewFace`): its name and what it is at on hover and focus;
 * with a press, one that opens it as the app bar's crews do, lit on the item's hover ground.
 */
function SeatFace({
  face,
  runsOn,
  press,
}: {
  readonly face: CrewRunSeatFace;
  readonly runsOn: string | undefined;
  /** Where it opens it; `null`, it is no press. */
  readonly press: (() => void) | null;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          press === null ? (
            <span aria-label={face.words} className="relative flex shrink-0" role="img" />
          ) : (
            <Button
              aria-label={face.words}
              className="group/face relative flex shrink-0"
              onClick={press}
              shape="round"
              variant="bare"
            />
          )
        }
      >
        {press === null ? null : (
          <span
            aria-hidden="true"
            className="absolute -inset-1.5 rounded-full transition-colors duration-150 ease-out pointer-fine:group-hover/face:bg-item-hover"
          />
        )}
        <CrewFace corner={face.corner} tint={face.tint} />
      </TooltipTrigger>
      <TooltipPopup className="max-w-xs">
        <CrewmateTip runsOn={runsOn} words={face.words} />
      </TooltipPopup>
    </Tooltip>
  );
}

/** The reader in their seat: their avatar, wearing their mark while the task waits on them. */
function ReaderSeat({ you }: { readonly you: CrewLineUpReader }) {
  const avatar = <PersonAvatar name={you.name} picture={you.picture ?? null} size={20} />;
  return you.waits === true ? <WaitsOnYou>{avatar}</WaitsOnYou> : avatar;
}

/** How far a crew is on its task, wherever its line or its head ends: its meter, or a word before a plan. */
export function CrewEnd({
  end,
  crowded = false,
  reviewGoes,
}: {
  readonly end: CrewOnCard["end"];
  readonly reviewGoes?: "@max-[40rem]:hidden" | undefined;
  /** Its row holds more faces than a phone has room for beside the meter (`PiecesMeter`). */
  readonly crowded?: boolean;
}) {
  return end === null ? null : end.kind === "word" ? (
    <Text className="shrink-0" variant="note">
      {end.word}
    </Text>
  ) : (
    <Tooltip disabled={end.last === undefined}>
      <TooltipTrigger render={<span className="flex shrink-0" />}>
        <PiecesMeter
          barGoes={crowded ? "@max-sm:hidden" : undefined}
          last={end.last?.word}
          meter={end.meter}
          {...(reviewGoes === undefined ? {} : { reviewGoes })}
        />
      </TooltipTrigger>
      <TooltipPopup className="max-w-xs">{end.last?.why}</TooltipPopup>
    </Tooltip>
  );
}

/** How many faces a phone's row holds beside the whole meter, its words as long as "3 of 17 done". */
const PHONE_FACES = 4;

/**
 * The crew's one line: who does the task, who of them works, and how far its pieces are. A face
 * opens that crewmate as the app bar's crews do; the meter opens the pieces where it is their fold.
 */
export function CrewLine({
  crew,
  open,
  onFold,
  faceOpens,
}: {
  readonly crew: CrewOnCard;
  readonly open: boolean;
  /** A crewmate's face (`CrewCardActions.faceOpens`); absent, its faces are not presses. */
  readonly faceOpens?: CrewCardActions["faceOpens"];
  /** Opens and closes the pieces from the meter; `null` where it is only a figure. */
  readonly onFold: (() => void) | null;
}) {
  const { end } = crew;
  const reviews = crew.seats.some((seat) => seat.kind === "reader");
  const faces = crew.seats.flatMap((seat) => seat.faces).length + (crew.you === null ? 0 : 1);
  const crowded = faces > PHONE_FACES;
  // The more of them there are, the sooner the captions give their room to the faces.
  const captionGoes = crowded ? "@max-lg:hidden" : "@max-sm:hidden";
  return (
    <div className="@container flex min-h-6 w-full min-w-0 items-center gap-2" data-crew-line="">
      {/* One line at any width: where it is narrow the seats' captions give way, and every face
          stays: the lead, the builders, who reviews. */}
      <span className="-m-1.5 flex min-w-0 items-center gap-x-4 overflow-hidden p-1.5">
        {crew.seats.map((seat) => (
          <span className="flex shrink-0 items-center gap-2" key={seat.kind}>
            <Text className={captionGoes} variant="note">
              {seat.caption}
            </Text>
            {seat.faces.map((face) => (
              <SeatFace
                face={face}
                key={face.handle}
                press={faceOpens?.(face.handle) ?? null}
                runsOn={crew.roster.find((each) => each.handle === face.handle)?.runsOn?.words}
              />
            ))}
          </span>
        ))}
        {crew.you === null ? null : (
          // Beside the crew's own reviewer, the reader's face joins its Reviews, said once.
          <span className={cn("flex shrink-0 items-center gap-2", reviews && "-ms-2")}>
            {reviews ? null : (
              <Text className={captionGoes} variant="note">
                {CREW_WORDS.seats.reader}
              </Text>
            )}
            <ReaderSeat you={crew.you} />
          </span>
        )}
      </span>
      <span className="min-w-0 flex-1" />
      {end?.kind !== "meter" || onFold === null ? (
        <CrewEnd crowded={crowded} end={end} reviewGoes="@max-[40rem]:hidden" />
      ) : (
        <CrewPiecesFold onFold={onFold} open={open}>
          <CrewEnd crowded={crowded} end={end} reviewGoes="@max-[40rem]:hidden" />
        </CrewPiecesFold>
      )}
    </div>
  );
}

/** The press that opens and closes a crew's pieces: what it shows of them, then the chevron. */
export function CrewPiecesFold({
  open,
  onFold,
  children,
}: {
  readonly open: boolean;
  readonly onFold: () => void;
  readonly children: ReactNode;
}) {
  return (
    <InlineButton
      aria-expanded={open}
      aria-label={open ? CREW_TASK_WORDS.hidePieces : CREW_TASK_WORDS.showPieces}
      onClick={onFold}
      tone="plain"
    >
      {children}
      <ChevronDownIcon
        aria-hidden="true"
        className={cn(
          "size-3.5 text-muted-foreground transition-transform duration-150 ease-out-strong motion-reduce:transition-none",
          open && "rotate-180",
        )}
      />
    </InlineButton>
  );
}

/** A crewmate's job, opened under the line-up: its words, then what it runs on. */
function JobOpen({ job }: { readonly job: CrewCardJob }) {
  const Mark = job.driver === undefined ? undefined : PROVIDER_ICON_BY_PROVIDER[job.driver];
  return (
    <div className="pt-3">
      <Card size="sm" variant="well">
        <p className="text-body leading-5.5 whitespace-pre-line text-foreground">{job.text}</p>
        <Text className="flex min-w-0 items-center gap-1.5" render={<p />} variant="remark">
          {Mark === undefined ? null : <Mark aria-hidden="true" className="size-3.5 shrink-0" />}
          {job.runsOn}
        </Text>
      </Card>
    </div>
  );
}

/** A crew's people in their seats, names under faces: the crew proposed, or one from its own side. */
export function CrewPeople({
  seats,
  you,
  size,
  open = null,
  marked = null,
  onFace,
  pressable,
  under,
  badge,
  runsOn,
}: {
  readonly seats: NonNullable<CrewOnCard["lineUp"]>["seats"];
  readonly you: CrewOnCard["you"];
  readonly size: 44 | 36 | 32;
  /** The crewmate whose job is open under them. */
  readonly open?: string | null;
  /** The crewmate whose conversation is open. */
  readonly marked?: string | null;
  readonly onFace?: ((handle: string) => void) | undefined;
  readonly pressable?: ((handle: string) => boolean) | undefined;
  /** What stands under a crewmate's name. */
  readonly under?: ((handle: string) => ReactNode) | undefined;
  /** On a face's lower corner (`CrewLineUpProps.badge`). */
  readonly badge?: ((handle: string) => ReactNode) | undefined;
  /** What a crewmate runs on, in words, on its hover. */
  readonly runsOn?: ((handle: string) => string | undefined) | undefined;
}) {
  return (
    <CrewLineUp
      lineUp={crewLineUp({ seats, you, size, open, marked, editing: false })}
      onFace={onFace}
      pressable={pressable}
      runsOn={runsOn}
      even={size === 36}
      badge={badge}
      under={under}
    />
  );
}

/**
 * The crew a card proposes, as a crew is drawn everywhere: its name, then its line-up at 44. A face
 * opens that crewmate's job under the line-up, one at a time.
 */
export function CrewProposed({ crew }: { readonly crew: CrewOnCard }) {
  const [opened, setOpened] = useState<string | null>(null);
  const { lineUp } = crew;
  const jobs = lineUp?.jobs ?? null;
  const job = jobs === null || opened === null ? null : (jobs.get(opened) ?? null);
  return (
    <div className="grid min-w-0 gap-2.5" data-crew-proposed="">
      <Text render={<h4 />} truncate variant="heading">
        {crew.name}
      </Text>
      <div className="grid min-w-0">
        <CrewPeople
          onFace={
            jobs === null ? undefined : (handle) => setOpened(opened === handle ? null : handle)
          }
          open={job === null ? null : opened}
          seats={lineUp?.seats ?? []}
          size={44}
          you={lineUp?.you ?? null}
        />
        <AnimatedHeight>{job === null ? null : <JobOpen job={job} />}</AnimatedHeight>
      </div>
    </div>
  );
}

/** A sentence's ink by its tone: a near limit amber, what broke red, the rest quiet. */
const NOTICE_INK: Readonly<Record<CrewRunTone, string>> = {
  quiet: "text-muted-foreground",
  busy: "text-muted-foreground",
  waiting: "text-foreground",
  failed: "text-status-failed-text",
  ok: "text-muted-foreground",
  held: "text-foreground",
  near: "text-status-attention-text",
};

/**
 * Whether the crew's words have anything to say outside the reader's part (`CrewTurn`), which
 * holds how the run ended and what waits while something waits on them.
 */
export const crewHasWords = (crew: CrewOnCard): boolean =>
  crew.notes.length > 0 || (!crew.waits && (crew.over !== null || crew.notice !== null));

/**
 * How its run ended, behind the struck glyph a task nobody has wears; a run that finished wears
 * the passed one, since its stretch is done, never struck as though it stopped.
 */
function CrewOver({ over, finished }: { readonly over: string; readonly finished: boolean }) {
  return (
    <Text
      className="flex min-w-0 items-center gap-1.5"
      data-crew-over=""
      render={<p />}
      variant="remark"
    >
      {finished ? (
        <StopGlyph label={over} standing="passed" stop={1} />
      ) : (
        <StopGlyph ended label={over} stop={0} />
      )}
      <span className="min-w-0 truncate">{over}</span>
    </Text>
  );
}

/**
 * The crew's words: how its run ended; its one line where words add something; and under it what
 * the card says quietly. While something waits on the reader, how it ended and what waits stand
 * with their part (`CrewTurn`), never here.
 */
export function CrewWords({ crew }: { readonly crew: CrewOnCard }) {
  if (!crewHasWords(crew)) return null;
  const { over, notice } = crew.waits ? { over: null, notice: null } : crew;
  return (
    <div className="grid min-w-0 gap-1">
      {over === null ? null : <CrewOver finished={crew.finished} over={over} />}
      {notice === null ? null : (
        <p
          className={cn("line-clamp-3 min-w-0 text-body", NOTICE_INK[notice.tone])}
          data-crew-notice={notice.tone}
        >
          {notice.words}
        </p>
      )}
      {crew.notes.map((note) => (
        <Text key={note} render={<p />} variant="note">
          {note}
        </Text>
      ))}
    </div>
  );
}

/**
 * Where the crew's words stand by its pieces, wherever both are drawn: a line about the run itself
 * says what happens now and is read before them; how it ended and its quiet notes come after.
 */
export const crewSaysFirst = (crew: CrewOnCard): boolean => !crew.waits && crew.notice !== null;

/** The crew's words over the presses it offers, while nothing of it waits on the reader. */
export function CrewSays({
  crew,
  actions,
  listed,
}: {
  readonly crew: CrewOnCard;
  readonly actions: CrewCardActions;
  readonly listed?: boolean | undefined;
}) {
  if (!crewHasWords(crew) && (crew.waits || crew.presses.length === 0)) return null;
  return (
    <div className="grid min-w-0 gap-3">
      <CrewWords crew={crew} />
      {crew.waits ? null : <CrewPresses actions={actions} crew={crew} listed={listed} />}
    </div>
  );
}

/** The presses whose reason and seat are a piece's own row while the pieces are open. */
export const pressesInRows = (crew: CrewOnCard): ReadonlyMap<string, CrewCardPress> =>
  new Map(
    crew.presses.flatMap((press) =>
      press.about !== undefined && crew.pieces.some((piece) => piece.shows === press.piece)
        ? [[press.piece!, press] as const]
        : [],
    ),
  );

/** A press of the crew's, its tooltip saying what it does. */
export function CrewPressButton({
  press,
  onPress,
  tucks = false,
}: {
  readonly press: CrewCardPress;
  readonly onPress: CrewCardActions["onPress"];
  /** On a narrow card it stands behind ··· (`CrewCardPress.second`). */
  readonly tucks?: boolean | undefined;
}) {
  const button = (
    <Button
      className={cn(
        press.look === "quiet" ? "@max-md:basis-full" : "@max-md:flex-1",
        tucks && "pointer-coarse:@max-2xl:hidden",
      )}
      disabled={press.disabled}
      onClick={(event) => onPress(press, event.currentTarget)}
      size="md"
      variant={press.look === "quiet" ? "ghost" : press.look}
    />
  );
  return (
    <Tooltip disabled={press.does === null}>
      <TooltipTrigger render={button}>
        {press.working === undefined ? (
          press.label
        ) : (
          <>
            {press.working.cue ? <Spinner size="xs" /> : null}
            {press.working.word}
          </>
        )}
      </TooltipTrigger>
      <TooltipPopup className="max-w-xs" side="bottom">
        {press.does}
      </TooltipPopup>
    </Tooltip>
  );
}

type ReplyDraft = { readonly reply: CrewCardReply; readonly text: string };

const useDrafts = create<{ drafts: ReadonlyMap<string, ReplyDraft> }>(() => ({
  drafts: new Map(),
}));

onAccountLifetimeClose(() => {
  useDrafts.setState({ drafts: new Map() });
});

const draftKey = (scope: string, reply: CrewCardReply) => `${scope}:${replyIdentity(reply)}`;

export const useReplyDraft = () => ({
  local: useState<ReplyDraft | null>(null),
  pinned: useState<{ readonly scope: string; readonly key: string } | null>(null),
});

function useFieldDraft(
  state: ReturnType<typeof useReplyDraft>,
  scope: string | undefined,
  reply: CrewCardReply,
) {
  const [pinned, pin] = state.pinned;
  const draft = useDrafts(({ drafts }) => {
    if (scope === undefined) return null;
    const begun = pinned?.scope === scope ? drafts.get(pinned.key) : undefined;
    return begun ?? drafts.get(draftKey(scope, reply)) ?? null;
  });
  const [local, setLocal] = state.local;
  const setDraft = (change: SetStateAction<ReplyDraft | null>, target = draft?.reply ?? reply) => {
    if (scope === undefined) return setLocal(change);
    const editing = typeof change !== "function";
    const key = draftKey(scope, editing && change !== null ? change.reply : target);
    useDrafts.setState(({ drafts }) => {
      const current = drafts.get(key) ?? null;
      const next = editing ? change : change(current);
      if (next === current) return { drafts };
      const updated = new Map(drafts);
      if (next === null) updated.delete(key);
      else updated.set(key, next);
      return { drafts: updated };
    });
    if (editing) pin(change === null ? null : { scope, key });
  };
  return [scope === undefined ? local : draft, setDraft] as const;
}

/**
 * What the reader writes on the card, as every Mate's question card takes it: a press per choice
 * its asker offers, numbered, then a field for their own words, which Enter sends.
 */
export function CrewReplyField({
  reply,
  onReply,
  draftState,
  draftScope,
}: {
  readonly draftScope?: string | undefined;
  readonly draftState?: ReturnType<typeof useReplyDraft> | undefined;
  readonly reply: CrewCardReply;
  readonly onReply: CrewCardActions["onReply"];
}) {
  const local = useReplyDraft();
  const [draft, setDraft] = useFieldDraft(draftState ?? local, draftScope, reply);
  const text = draft?.text ?? "";
  const answer = text.trim();
  // The whole field is selected: what comes over it is a new answer, to the question shown now.
  const whole = useRef(false);
  const { working } = reply;
  const held = reply.held === true;
  // An answer under way says its working word where it was given: on its choice, else on Answer.
  const onChoice = working !== undefined && reply.choices.includes(working.text);
  const busy = (shown: { readonly word: string; readonly cue: boolean }) => (
    <>
      {shown.cue ? <Spinner size="xs" /> : null}
      {shown.word}
    </>
  );
  return (
    <div className="grid w-full min-w-0 gap-1.5">
      {reply.choices.map((choice, index) => (
        <Button
          className="justify-start"
          disabled={held}
          key={choice}
          onClick={() =>
            onReply(reply, choice, () =>
              // Words begun on another question are not this answer's: they stay.
              setDraft(
                (current) => (current !== null && sameReply(current.reply, reply) ? null : current),
                reply,
              ),
            )
          }
          size="md"
          variant="secondary"
        >
          {working !== undefined && working.text === choice ? (
            busy(working)
          ) : (
            <>
              <Kbd>{String(index + 1)}</Kbd>
              {choice}
            </>
          )}
        </Button>
      ))}
      <form
        className="flex min-w-0 items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (draft === null || answer.length === 0 || held) return;
          onReply(draft.reply, answer, () => {
            setDraft((current) => (current === draft ? null : current));
          });
        }}
      >
        <span className="flex min-w-0 flex-1">
          <Input
            aria-label={reply.placeholder}
            disabled={held}
            onChange={(event) => {
              const value = event.target.value;
              const begunOn = whole.current ? reply : (draft?.reply ?? reply);
              whole.current = false;
              setDraft(value === "" ? null : { reply: begunOn, text: value });
            }}
            onSelect={({ currentTarget: { selectionStart, selectionEnd, value } }) => {
              whole.current = selectionStart === 0 && selectionEnd === value.length;
            }}
            placeholder={reply.placeholder}
            value={text}
          />
        </span>
        {working !== undefined && !onChoice ? (
          <Button disabled size="md" type="submit">
            {busy(working)}
          </Button>
        ) : answer.length === 0 ? null : (
          <Button disabled={held} size="md" type="submit">
            {reply.kind === "tell" ? CREW_TASK_WORDS.tell : NEED_WORDS.answer}
          </Button>
        )}
      </form>
    </div>
  );
}

/** Words for the crew's lead in a field of their own, which is `onDone` once the Mate took them. */
export function CrewTell({
  lead,
  name,
  pressing,
  onReply,
  onDone,
  draftScope,
  draftState,
}: {
  /** The lead's handle; `name` is what the field calls it, the crew's own name without a lead. */
  readonly lead: string;
  readonly draftScope?: string | undefined;
  readonly name: string;
  readonly pressing: CrewPressUnderWay | null;
  readonly onReply: CrewCardActions["onReply"];
  readonly onDone: () => void;
  readonly draftState: ReturnType<typeof useReplyDraft>;
}) {
  const reply: CrewCardReply = {
    kind: "tell",
    handle: lead,
    taskId: null,
    choices: [],
    placeholder: CREW_TASK_WORDS.tellField(name),
  };
  return (
    <CrewReplyField
      draftScope={draftScope}
      draftState={draftState}
      onReply={(sent, text, taken) =>
        onReply(sent, text, () => {
          taken?.();
          onDone();
        })
      }
      reply={replyUnderPress(reply, pressing)}
    />
  );
}

/** The ink of the reader's part: amber where it waits, red where the crew broke. */
const turnInk = (crew: CrewOnCard): string =>
  crew.failed ? "text-status-failed-text" : "text-status-attention-text";

/** The reader's part: their answer's field where the crew asks, then the crew's presses. */
export function CrewPresses({
  draftState,
  crew,
  actions,
  listed = false,
  tucks = false,
}: {
  readonly crew: CrewOnCard;
  readonly actions: CrewCardActions;
  /** A narrow one keeps its second way behind ··· (`CrewCardPress.second`). */
  readonly tucks?: boolean | undefined;
  readonly draftState?: ReturnType<typeof useReplyDraft>;
  /** The pieces are open: a stopped piece's reason and press stand in its row, not here. */
  readonly listed?: boolean | undefined;
}) {
  const inRows = listed ? pressesInRows(crew) : null;
  const presses = crew.presses.filter((press) => inRows?.get(press.piece ?? "") !== press);
  if (crew.reply === null && presses.length === 0) return null;
  const told = presses.filter((press) => press.about !== undefined);
  const rest = presses.filter((press) => press.about === undefined);
  return (
    <div className="grid min-w-0 gap-2.5" data-crew-presses="">
      {crew.reply === null ? null : (
        <CrewReplyField
          draftScope={crew.draftScope}
          draftState={draftState}
          onReply={actions.onReply}
          reply={crew.reply}
        />
      )}
      {/* Several stopped pieces: each says why on its own row, its press beside it, under it on a phone. */}
      {told.length === 0 ? null : (
        <div className="grid min-w-0 gap-5">
          {told.map((press) => (
            <div
              className="grid min-w-0 items-center gap-x-4 gap-y-2 @md:grid-cols-[minmax(0,1fr)_auto]"
              data-crew-stop=""
              key={press.piece ?? press.label}
            >
              <p className={cn("min-w-0 text-body font-medium text-pretty", turnInk(crew))}>
                {press.about}
              </p>
              <CrewPressButton onPress={actions.onPress} press={press} />
            </div>
          ))}
        </div>
      )}
      {rest.length === 0 ? null : (
        <div className="flex flex-wrap gap-2">
          {rest.map((press) => (
            <CrewPressButton
              key={press.label}
              onPress={actions.onPress}
              press={press}
              tucks={tucks && press.second}
            />
          ))}
        </div>
      )}
    </div>
  );
}

const questionMarkdown: Plugin<[], Root> = () => (tree, file) => {
  const source = file.toString();
  function keepInline(parent: Parents) {
    parent.children.forEach((node, index) => {
      switch (node.type) {
        case "paragraph":
        case "strong":
        case "emphasis":
          return keepInline(node);
        case "text":
        case "inlineCode":
        case "break":
          return;
        default:
          parent.children[index] = {
            type: "text",
            value: source.slice(node.position?.start.offset, node.position?.end.offset),
          };
      }
    });
  }
  keepInline(tree);
};

/**
 * The reader's part of the card while something of the crew waits on them: how its run ended,
 * where it did, then one block in the attention wash (the failed wash where the crew broke), set
 * apart from everything the card only tells. The block's head is their move as the wait names it,
 * or why the crew stands; under it what the move cannot say (a crewmate's question, a lead's last
 * words), then their answer's field and the presses. `children` is what their last press said,
 * where it did not take. Where the open pieces (`listed`) say all of it, no block stands.
 */
export function CrewTurn({
  draftState,
  crew,
  actions,
  listed = false,
  tucks = false,
  children,
}: {
  readonly crew: CrewOnCard;
  readonly actions: CrewCardActions;
  readonly listed?: boolean | undefined;
  /** A narrow one keeps its second way behind ··· (`CrewCardPress.second`). */
  readonly tucks?: boolean | undefined;
  readonly children?: ReactNode;
  readonly draftState: ReturnType<typeof useReplyDraft>;
}) {
  // A line one of the presses stands beside is said there, once.
  const notice = crew.presses.some((press) => press.about === crew.notice?.words)
    ? null
    : crew.notice;
  const inRows = listed ? pressesInRows(crew).size : 0;
  const over = crew.over === null ? null : <CrewOver finished={crew.finished} over={crew.over} />;
  if (notice === null && crew.reply === null && inRows === crew.presses.length)
    return over === null && children == null ? null : (
      <div className="grid min-w-0 gap-2.5" data-crew-turn="">
        {over}
        {children}
      </div>
    );
  return (
    <div className="grid min-w-0 gap-2.5" data-crew-turn="">
      {over}
      <Card size="sm" tone={crew.failed ? "failed" : "attention"} variant="wash">
        <div className="grid min-w-0 gap-2.5">
          {notice === null ? null : (
            <div className="grid min-w-0 gap-0.5" data-crew-notice={notice.tone}>
              <p
                className={cn(
                  "line-clamp-3 min-w-0 text-body font-medium text-pretty",
                  turnInk(crew),
                )}
              >
                {notice.words}
              </p>
              {notice.about === undefined ? null : crew.reply?.kind === "answer" ? (
                <div className="line-clamp-4 min-w-0 text-body text-pretty text-foreground">
                  <ReactMarkdown remarkPlugins={[questionMarkdown]}>{notice.about}</ReactMarkdown>
                </div>
              ) : (
                <p className="line-clamp-4 min-w-0 text-body text-pretty text-foreground">
                  {notice.about}
                </p>
              )}
            </div>
          )}
          <CrewPresses
            actions={actions}
            crew={crew}
            draftState={draftState}
            listed={listed}
            tucks={tucks}
          />
          {children}
        </div>
      </Card>
    </div>
  );
}
