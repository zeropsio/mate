/**
 * A crew run as its one card in the conversation, a member of the conversation's own card
 * (`ConversationCard`): the lead's face in the mark's place, the run's title and the rest of the
 * crew beside it, ··· with the quiet ways on, and the reader's one press at its end. Under the
 * title, before a plan, its one sentence; from the lead's planning on, four lanes whose marks are
 * the run's pieces, travelling from lane to lane as they move, then the sentence where the picture
 * cannot say it, and a fold with every piece by name and what the run used of its limits. It draws
 * `crewRunCard`'s answer and decides nothing; `useCrewRunCard` reads it for a card in a
 * conversation and wires its presses, and `useCrewRunNow` the same for the crew's current run,
 * whose lanes, sentence, usage and press the conversation's header draws with this file's parts.
 */
import { CREW_SETUP_WORDS } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { EnvironmentId, ScopedThreadRef, ThreadId } from "@t3tools/contracts";
import { ChevronDownIcon, ClockIcon, EllipsisIcon, GaugeIcon, UsersRoundIcon } from "lucide-react";
import {
  type ReactNode,
  type Ref,
  type RefObject,
  use,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { prefersReducedMotion } from "~/lib/reducedMotion";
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
import { TimelineCrewEndsCtx } from "../chat/timelineContext";
import { Button, InlineButton } from "../ui/button";
import { Dot, type DotTone } from "../ui/dot";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { Meter } from "../ui/meter";
import { Text } from "../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { CrewRunDialog, type CrewRunDialogAsk } from "../zerops/crew/CrewRunDialog";
import { MateDot } from "../zerops/MateDot";
import { MateFace } from "../zerops/primitives";
import { ConversationCard } from "./AskCard";
import { useReportAskOnScreen } from "./askReveal";
import { crewRunCardId } from "./crewRunDock.logic";
import { CrewFold, type CrewReportFace, CrewReportGroups, useCrewReportFaces } from "./CrewReport";
import {
  type CrewMarkKind,
  type CrewRunCard,
  type CrewRunFace,
  type CrewRunGroup,
  type CrewRunLane,
  type CrewRunMark,
  type CrewRunMenuItem,
  type CrewRunPress,
  type CrewRunPressAction,
  type CrewRunTone,
  type CrewRunNowInput,
  type CrewRunViewer,
  crewRunCard,
  crewRunCardSharer,
  crewRunNow,
} from "./crewRunCard.logic";

/** A lane's bar: grey while nothing on it matters to anyone, then the tone of what stands there. */
const LANE_BAR: Readonly<Record<CrewRunTone, string>> = {
  quiet: "bg-foreground/10",
  busy: "bg-status-busy",
  waiting: "bg-status-attention",
  failed: "bg-status-failed",
  ok: "bg-status-ok",
  held: "bg-foreground/45",
};

/** A lane's name, in its tone where it asks for the reader or broke. */
const LANE_INK: Readonly<Record<CrewRunTone, string>> = {
  quiet: "text-muted-foreground",
  busy: "font-medium text-foreground",
  waiting: "font-medium text-status-attention-text",
  failed: "font-medium text-status-failed-text",
  ok: "font-medium text-foreground",
  held: "font-medium text-foreground",
};

/** The sentence's dot, by its tone. */
const SAY_DOT: Readonly<Record<CrewRunTone, DotTone>> = {
  quiet: "neutral",
  busy: "info",
  waiting: "warning",
  failed: "danger",
  ok: "success",
  held: "neutral",
};

/** A piece's dot, 10 px, by where it stands: a ring to come, filled once someone is on it. */
const DOT_OF: Readonly<Record<CrewMarkKind, string>> = {
  next: "ring-[1.5px] ring-foreground/25 ring-inset",
  waits: "ring-[1.5px] ring-status-busy/70 ring-inset",
  builds: "bg-status-busy",
  asks: "bg-status-attention",
  broke: "bg-status-failed",
  ready: "bg-status-attention",
  theirs: "bg-foreground/45",
  checking: "bg-status-busy",
  added: "bg-status-ok",
};

function PieceDot({ kind }: { readonly kind: CrewMarkKind }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex size-2.5 shrink-0 rounded-full transition-[background-color,box-shadow] duration-200 ease-out-strong motion-reduce:transition-none",
        DOT_OF[kind],
      )}
    />
  );
}

/**
 * Marks keep their identity across lanes: after a render, one that stands somewhere else than
 * before travels there from where it was (first, last, invert, play), 260 ms, eased out. Places
 * are measured against the lanes' own box, so scrolling moves nothing.
 */
function useTravel(root: RefObject<HTMLElement | null>): void {
  const before = useRef(new Map<string, { readonly x: number; readonly y: number }>());
  useLayoutEffect(() => {
    const box = root.current;
    if (box === null) return;
    const origin = box.getBoundingClientRect();
    const still = prefersReducedMotion();
    const now = new Map<string, { readonly x: number; readonly y: number }>();
    for (const node of box.querySelectorAll<HTMLElement>("[data-piece]")) {
      const id = node.dataset.piece ?? "";
      const rect = node.getBoundingClientRect();
      const at = { x: rect.left - origin.left, y: rect.top - origin.top };
      now.set(id, at);
      const was = before.current.get(id);
      if (still || was === undefined) continue;
      if (Math.abs(was.x - at.x) < 1 && Math.abs(was.y - at.y) < 1) continue;
      node.animate(
        [
          { transform: `translate(${was.x - at.x}px, ${was.y - at.y}px)` },
          { transform: "translate(0, 0)" },
        ],
        { duration: 260, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
      );
    }
    before.current = now;
  });
}

/** One piece: a dot in its state's colour, named on hover and focus; it opens what it waits on. */
function PieceMark({
  mark,
  onMark,
}: {
  readonly mark: CrewRunMark;
  readonly onMark: (mark: CrewRunMark, from: HTMLElement) => void;
}) {
  return (
    <span className="flex h-4 w-3.5 shrink-0 items-center" data-piece={mark.id}>
      <Tooltip>
        <TooltipTrigger
          render={
            mark.opens === null ? (
              // Nothing to open here: named on hover and focus, never offered as a press.
              <span
                aria-label={mark.words}
                className="flex rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                role="img"
                tabIndex={0}
              />
            ) : (
              <Button
                aria-label={mark.words}
                onClick={(event) => onMark(mark, event.currentTarget)}
                shape="round"
                variant="bare"
              />
            )
          }
        >
          <span
            className={cn(
              "flex",
              mark.opens !== null &&
                "transition-transform duration-150 ease-out-strong hover:scale-125 motion-reduce:transition-none",
            )}
          >
            <PieceDot kind={mark.kind} />
          </span>
        </TooltipTrigger>
        <TooltipPopup className="max-w-xs">{mark.words}</TooltipPopup>
      </Tooltip>
    </span>
  );
}

/** The most marks a lane draws before it says how many more: three rows at the card's width. */
const LANE_HOLDS = 36;
/** The dots that fit a lane's row at the card's width. */
const LANE_ROW = 11;

/** One lane: a bar in its tone, its name, how many stand on it and how long they waited, its pieces. */
function Lane({
  lane,
  rows,
  roster,
  onMark,
}: {
  readonly lane: CrewRunLane;
  /**
   * The rows the fullest lane of this run ever needs: every lane keeps that height. `0` holds
   * none: an empty lane is its name and its bar alone.
   */
  readonly rows: number;
  readonly roster: ReadonlyArray<CrewRunFace>;
  readonly onMark: (mark: CrewRunMark, from: HTMLElement) => void;
}) {
  const worker = roster.find((face) => face.handle === lane.face);
  const drawn = lane.marks.length > LANE_HOLDS ? lane.marks.slice(0, LANE_HOLDS - 1) : lane.marks;
  return (
    <div className="grid min-w-0 content-start gap-2" role="listitem">
      <span
        aria-hidden="true"
        className={cn(
          "h-0.5 rounded-full transition-colors duration-200 ease-out-strong motion-reduce:transition-none",
          LANE_BAR[lane.tone],
        )}
      />
      <span className="flex h-4 min-w-0 items-center gap-1.5 text-caption">
        <span className={cn("truncate", LANE_INK[lane.tone])}>{lane.title}</span>
        {lane.marks.length === 0 ? null : (
          <span className="text-muted-foreground tabular-nums">{lane.marks.length}</span>
        )}
        {lane.waited === null ? null : (
          <span
            className={cn(
              "flex shrink-0 items-center gap-0.5 tabular-nums [&_svg]:size-3",
              lane.tone === "waiting" ? "text-status-attention-text" : "text-muted-foreground",
            )}
          >
            <ClockIcon aria-hidden="true" />
            {lane.waited}
          </span>
        )}
      </span>
      {rows === 0 && worker === undefined && drawn.length === 0 ? null : (
        <div
          className="flex min-w-0 flex-wrap content-start items-center gap-y-1"
          style={rows === 0 ? undefined : { minHeight: `${rows + (rows - 1) * 0.25}rem` }}
        >
          {worker === undefined ? null : (
            <span className="me-1 flex">
              <MateFace size={16} state="working" tint={worker.tint} />
            </span>
          )}
          {drawn.map((mark) => (
            <PieceMark key={mark.id} mark={mark} onMark={onMark} />
          ))}
          {drawn.length === lane.marks.length ? null : (
            <span className="ps-0.5">
              <Text variant="meta">{`+${lane.marks.length - drawn.length}`}</Text>
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * The four lanes side by side; two by two where the card is narrow. They hold the height the whole
 * run needs, as the card does. `track`: the header's popover, one row of four that holds nothing —
 * an empty lane is its name and its bar — two by two only on a phone-width screen.
 */
export function Lanes({
  card,
  onMark,
  track = false,
}: {
  readonly card: CrewRunCard;
  readonly onMark: (mark: CrewRunMark, from: HTMLElement) => void;
  readonly track?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  useTravel(box);
  if (card.lanes === null) return null;
  // Every piece starts on the first lane, eleven to a row: the lanes hold that height for the
  // whole run, so a row of marks emptying never moves what stands under the card.
  const rows = track ? 0 : Math.max(1, Math.ceil(Math.min(card.total, LANE_HOLDS) / LANE_ROW));
  return (
    <div
      className={cn(
        "grid min-w-0 grid-cols-4 gap-x-2 gap-y-4",
        track ? "max-sm:grid-cols-2" : "@max-lg:grid-cols-2",
      )}
      ref={box}
      role="list"
    >
      {card.lanes.map((lane) => (
        <Lane key={lane.id} lane={lane} onMark={onMark} roster={card.roster} rows={rows} />
      ))}
    </div>
  );
}

/** One crewmate's face in the mood of what it is at; a corner mark where it needs someone. */
function RosterFace({ face }: { readonly face: CrewRunFace }) {
  const needs = face.state === "asks" || face.state === "broke" || face.state === "late";
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span className={cn("relative flex shrink-0", face.state === "coming" && "opacity-45")} />
        }
      >
        <MateFace
          size={20}
          state={face.state === "working" ? "working" : needs ? "needs" : "idle"}
          tint={face.tint}
        />
        {needs ? (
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
export function Roster({ faces }: { readonly faces: ReadonlyArray<CrewRunFace> }) {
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
            disabled={press.disabled}
            onClick={(event) => onPress(press, event.currentTarget)}
            size="sm"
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

/** The quiet ways on, behind one mark beside the title. */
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
        render={<Button aria-label="More for this run" size="icon-xs" variant="ghost-muted" />}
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

/** What the picture cannot say, in one line behind its tone's dot. */
export function Say({ card }: { readonly card: CrewRunCard }) {
  if (card.say === null) return null;
  return (
    <Text className="line-clamp-2" render={<p />} variant="remark">
      {card.terms !== null ? null : (
        <span className="me-1.5 inline-flex -translate-y-px align-middle">
          <Dot pulse={card.say.tone === "busy"} tone={SAY_DOT[card.say.tone]} />
        </span>
      )}
      <span className={card.say.tone === "waiting" ? "text-foreground" : undefined}>
        {card.say.words}
      </span>
    </Text>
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

/** A group of the fold is headed by the mark its pieces wear on the lanes: the fold is the legend. */
function Pieces({ card, shown = 4 }: { readonly card: CrewRunCard; readonly shown?: number }) {
  const [whole, setWhole] = useState<ReadonlySet<CrewRunGroup["id"]>>(new Set());
  return (
    <div className="grid min-w-0 gap-4">
      {card.groups.map((group) => {
        const all = whole.has(group.id) || group.pieces.length <= shown + 1;
        const rows = all ? group.pieces : group.pieces.slice(0, shown);
        return (
          <section className="grid min-w-0" key={group.id}>
            <Text className="flex items-center gap-1.5 pb-0.5" render={<h4 />} variant="label">
              {group.mark === null ? null : (
                <span className="flex w-4 justify-center">
                  <PieceDot kind={group.mark} />
                </span>
              )}
              {group.label}
              <span className="font-normal tabular-nums">{group.pieces.length}</span>
            </Text>
            {rows.map((piece) => {
              const face = card.roster.find((each) => each.handle === piece.who);
              return (
                <div
                  className="grid min-w-0 grid-cols-[1rem_auto_minmax(0,1fr)] items-center gap-x-2.5 py-1 @max-lg:grid-cols-[1rem_minmax(0,1fr)]"
                  key={piece.id}
                >
                  {face === undefined ? (
                    <span />
                  ) : (
                    <Tooltip>
                      <TooltipTrigger render={<span className="flex" />}>
                        <MateFace size={16} state="idle" tint={face.tint} />
                      </TooltipTrigger>
                      <TooltipPopup>{face.name}</TooltipPopup>
                    </Tooltip>
                  )}
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <span
                          className={cn(
                            "min-w-0 truncate text-line",
                            group.mark === null ? "text-muted-foreground" : "text-foreground",
                          )}
                        />
                      }
                    >
                      {piece.name}
                    </TooltipTrigger>
                    <TooltipPopup className="max-w-sm" side="top">
                      {piece.title}
                    </TooltipPopup>
                  </Tooltip>
                  {piece.words === null ? (
                    <span className="@max-lg:hidden" />
                  ) : (
                    <Text
                      className="min-w-0 @max-lg:col-start-2 @max-lg:row-start-2"
                      truncate
                      variant="note"
                    >
                      <span
                        className={
                          piece.tone === "failed"
                            ? "text-status-failed-text"
                            : piece.tone === "attention"
                              ? "text-status-attention-text"
                              : undefined
                        }
                      >
                        {piece.words}
                      </span>
                    </Text>
                  )}
                </div>
              );
            })}
            {all ? null : (
              <Text className="ps-6.5" render={<p />} variant="note">
                <InlineButton
                  onClick={() => setWhole(new Set([...whole, group.id]))}
                  tone="muted"
                >{`${group.pieces.length - shown} more`}</InlineButton>
              </Text>
            )}
          </section>
        );
      })}
    </div>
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

/** What the run has used of its limits: a meter each, the plan's with a mark where it stops. */
export function Usage({ card }: { readonly card: CrewRunCard }) {
  if (card.usage.length === 0) return null;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1.5">
      {card.usage.map((part) => (
        <span className="flex items-center gap-2" key={part.kind}>
          {part.used === null ? null : (
            <span className="flex w-20">
              <Meter
                label={part.words}
                marker={part.stop}
                size="sm"
                tone={part.reached ? "warning" : part.kind === "time" ? "neutral" : "primary"}
                value={Math.min(1, part.used)}
              />
            </span>
          )}
          <Text variant="meta">{part.words}</Text>
        </span>
      ))}
    </div>
  );
}

/** The fold: the crew before a plan, every piece by name after, or how its report left them. */
function Fold({
  card,
  line,
  faces,
  onOpenChat,
  unfolded,
}: {
  readonly card: CrewRunCard;
  readonly line: ReactNode;
  readonly faces: ReadonlyArray<CrewReportFace>;
  readonly onOpenChat?: ((chat: ThreadId) => void) | undefined;
  readonly unfolded: boolean;
}) {
  const [open, setOpen] = useState(unfolded);
  if (card.fold === null && card.terms === null) return null;
  return (
    <div className="grid min-w-0">
      <Text className="flex flex-wrap items-center gap-x-3 gap-y-1" render={<div />} variant="note">
        {card.fold === null ? null : (
          <InlineButton aria-expanded={open} onClick={() => setOpen(!open)} tone="muted">
            {card.fold === "crew" ? `The crew of ${card.crew.length}` : "Pieces"}
            <ChevronDownIcon
              aria-hidden="true"
              className={cn(
                "transition-transform duration-150 ease-out-strong motion-reduce:transition-none",
                open && "rotate-180",
              )}
            />
          </InlineButton>
        )}
        <Terms card={card} />
        {card.terms === null ? null : line}
      </Text>
      {card.fold === null ? null : (
        <CrewFold open={open}>
          <div className="grid min-w-0 gap-4 pt-3">
            {card.fold === "report" && card.end !== null ? (
              <CrewReportGroups branches end={card.end} faces={faces} onOpenChat={onOpenChat} />
            ) : card.fold === "pieces" ? (
              <Pieces card={card} />
            ) : (
              <CrewList card={card} />
            )}
            <Usage card={card} />
          </div>
        </CrewFold>
      )}
    </div>
  );
}

export interface CrewRunCardActions {
  readonly onPress: (press: CrewRunPress, from: HTMLElement) => void;
  readonly onMenu: (item: CrewRunMenuItem) => void;
  readonly onMark: (mark: CrewRunMark, from: HTMLElement) => void;
  /** The title's press: the Crew tab; absent where it cannot open here. */
  readonly onOpen: (() => void) | undefined;
  /** Each crewmate's face and chat, for a run only its report tells. */
  readonly faces: ReadonlyArray<CrewReportFace>;
  readonly onOpenChat?: ((chat: ThreadId) => void) | undefined;
  /**
   * The card in a conversation: its name (`crewRunCardId`), by which "Show in conversation" finds
   * it, and the ref that says whether it is in view, so the composer's dock gives way to it.
   */
  readonly shown?: { readonly askId: string; readonly ref: Ref<HTMLDivElement> } | undefined;
}

export function CrewRunCardView({
  title,
  card,
  line,
  unfolded = false,
  onPress,
  onMenu,
  onMark,
  onOpen,
  faces,
  onOpenChat,
  shown,
}: CrewRunCardActions & {
  readonly title: string;
  readonly card: CrewRunCard;
  /** On a proposal's quiet row, after its limits: the Board task it is for, where it builds. */
  readonly line?: ReactNode;
  /** The fold open from the first frame: a harness's look at it. */
  readonly unfolded?: boolean | undefined;
}) {
  const [lead, ...rest] = card.roster;
  return (
    <ConversationCard
      end={card.press === null ? null : <Press onPress={onPress} press={card.press} />}
      // The head stands as tall as its press in every state, so nothing under it moves when a
      // press comes or goes: the lead's face sits on the taller line's middle.
      mark={
        lead === undefined ? (
          <UsersRoundIcon />
        ) : (
          <span className="flex translate-y-0.5">
            <RosterFace face={lead} />
          </span>
        )
      }
      cardRef={shown?.ref}
      marks={{
        role: "group",
        "aria-label": title,
        ...(shown === undefined ? {} : { "data-ask-id": shown.askId, "data-ask-density": "full" }),
      }}
      onGround={onOpen}
      title={
        <span className="flex min-h-7 min-w-0 items-center gap-2">
          {onOpen === undefined ? (
            <span className="min-w-0">{title}</span>
          ) : (
            <InlineButton onClick={onOpen} tone="plain">
              {title}
            </InlineButton>
          )}
          <Roster faces={rest} />
          {card.menu.length === 0 ? null : <More menu={card.menu} onMenu={onMenu} />}
        </span>
      }
      told={false}
    >
      <Lanes card={card} onMark={onMark} />
      <Say card={card} />
      {card.watch === null ? null : (
        <Text render={<p />} variant="note">
          {card.watch}
        </Text>
      )}
      <Fold card={card} faces={faces} line={line} onOpenChat={onOpenChat} unfolded={unfolded} />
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
  readonly onMenu: (item: CrewRunMenuItem) => void;
  readonly onMark: (mark: CrewRunMark, from: HTMLElement) => void;
  /** The Crew tab; absent where it cannot open here. */
  readonly onOpen: (() => void) | undefined;
  /** This reader may run the crew: a press on it is theirs. */
  readonly acts: boolean;
  readonly dialog: ReactNode;
}

/**
 * A crew run read off the Mate's crew, for its card or for the conversation's header, with its
 * presses wired: the Crew tab, a piece's review, the crew's commands, the run dialog. `ask`: the
 * card's, or `null` for the crew's current run. `start`: what Start and Finish name; `null` names
 * the card the current run names, where it names one.
 */
function useCrewRunSurface({
  environmentId,
  threadRef,
  ask,
  start,
  opensTab,
  derive,
}: {
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef | null;
  readonly ask: string | null;
  readonly start: CrewRunSurfaceStart | null;
  readonly opensTab: boolean;
  readonly derive: (input: CrewRunNowInput) => CrewRunCard | null;
}): CrewRunSurface {
  const whoLivesHere = useZeropsMate(environmentId);
  const mate = whoLivesHere.kind === "mate" ? whoLivesHere.mate : undefined;
  const mateName = mate?.name ?? "this Mate";
  const { snapshot, view, current } = useCrew(environmentId);
  const access = useCrewAccess(environmentId, snapshot);
  const commands = useCrewCommand(environmentId);
  const cost = useCrewMeter(environmentId, snapshot);
  const openReview = useOpenReview();
  const appId = useMateAppId(environmentId);
  const viewerSubject = useZeropsSessionOptional()?.user?.id;
  const project = useEnvironmentProjectRef(environmentId);
  const people = useHqProjectPerson(project?.projectId ?? "");
  const owner = zeropsMateOwnerOf(people?.owner, viewerSubject);
  const [dialog, setDialog] = useState<CrewRunDialogAsk | null>(null);
  const run = snapshot?.run ?? null;
  // The run's clock and how long a wait stood move on, by the minute, while the run works.
  const nowMs = useNowMs(run?.state === "running" && (ask === null || run.ask === ask));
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
      opensTab: opensTab && threadRef !== null,
      opensChanges: appId !== null,
    }),
  );
  const openTab = () => {
    if (threadRef !== null) openCrewTab(threadRef, { setUp: false });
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
            ...(run.draft === undefined
              ? {}
              : { draft: { repo: run.draft.repo, number: run.draft.number } }),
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
                  ...(run?.draft === undefined
                    ? {}
                    : { draft: { repo: run.draft.repo, number: run.draft.number } }),
                  before: async () => true,
                },
              },
        );
        return;
      case "goOn":
        setDialog({ mode: "resume", after: null });
        return;
      case "tab":
        openTab();
        return;
      case "review":
        openReview({ kind: "crew-task", environmentId, taskId: press.taskId }, { from });
        return;
      case "changes":
        if (appId !== null)
          openReview(
            {
              kind: "change",
              groupId: appId,
              repository: press.draft.repo,
              number: press.draft.number,
            },
            { from },
          );
        return;
      case "command":
        void commands.send(press.command);
        return;
    }
  };
  return {
    card,
    acts: viewer.kind === "runs",
    onOpen: opensTab && threadRef !== null ? openTab : undefined,
    onPress: act,
    onMenu: (item) => act(item.action, null),
    onMark: (mark, from) => {
      if (mark.opens?.kind === "review")
        openReview({ kind: "crew-task", environmentId, taskId: mark.opens.taskId }, { from });
      else if (mark.opens?.kind === "tab") openTab();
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
}): CrewRunCardActions & { readonly card: CrewRunCard | null; readonly dialog: ReactNode } {
  const report = use(TimelineCrewEndsCtx).get(ask) ?? null;
  const { faces, onOpenChat } = useCrewReportFaces(threadRef.environmentId, threadRef);
  const askId = crewRunCardId(ask);
  const ref = useReportAskOnScreen(askId);
  const { after, ...card } = start;
  const surface = useCrewRunSurface({
    environmentId: threadRef.environmentId,
    threadRef,
    ask,
    start: { card, after },
    opensTab: usePanelDraws({ kind: "crew" }),
    derive: (input) => crewRunCard({ ...input, key: ask, proposal, report, draftClosed }),
  });
  return { ...surface, faces, onOpenChat, shown: { askId, ref } };
}

/**
 * The crew's current run, whichever card named it, as the conversation's header reads it
 * (`crewRunNow`), with the same presses as its card; `null` card while the crew has no run.
 */
export function useCrewRunNow({
  environmentId,
  threadRef,
  opensTab,
}: {
  readonly environmentId: EnvironmentId;
  /** The conversation on screen, whose Crew tab a press opens; `null` for one being started. */
  readonly threadRef: ScopedThreadRef | null;
  readonly opensTab: boolean;
}): CrewRunSurface {
  return useCrewRunSurface({
    environmentId,
    threadRef,
    ask: null,
    start: null,
    opensTab,
    derive: crewRunNow,
  });
}
