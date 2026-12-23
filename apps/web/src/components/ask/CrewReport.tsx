/**
 * The crew reports to the Mate that started its run. A report its run's card already says (the
 * card whose press started the run, or the run's own card in the conversation, loaded or not:
 * `toldByRunCard`) is that card's to draw (`CrewRunCardView`): how the run ended, and its pieces
 * behind its fold; in the conversation it stands as the crew's one line, the turn the Mate's answer
 * answers, and right under its run's card it draws nothing. Any other report (its run has no card
 * here) draws it all here, as a card of the conversation under the crew's name, with Open crew run
 * as its press (a run whose crew is gone is an ended run's row instead: `GoneCrewRunRow`): how the
 * run ended, first,
 * as words with a tone; then where its pieces are now (`crewReportEnd`),
 * each group under its count — added to the Mate's code, or, for a stopped run, each place its
 * landings stand in (and what takes them on from there), still with a crewmate (a row each, its
 * face and its pieces), open with nobody on it. A piece goes by its name, its whole title on hover
 * and in the group's unfolded list. Reports recorded as text keep their original words.
 */
import { useHourClock } from "../../hooks/useHourClock";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type {
  CrewRunEndReceipt,
  EnvironmentId,
  ScopedThreadRef,
  ThreadId,
} from "@t3tools/contracts";
import type { MateTintId } from "@t3tools/shared/brand";
import { useNavigate } from "@tanstack/react-router";
import { ChevronDownIcon, CornerDownRightIcon, UsersIcon } from "lucide-react";
import { Fragment, use, useMemo, useRef, useState, type ReactNode } from "react";

import { cn } from "~/lib/utils";
import { buildThreadRouteParams } from "~/threadRoutes";
import { openCrewTab } from "~/zerops/crew/crewTab";
import { useCrew, useCrewFeedKey, useCrewGone } from "~/zerops/crew/useCrew";
import { useOpenCrewSeat } from "~/zerops/crew/useOpenCrewSeat";
import { useNowMs } from "~/zerops/useNowMs";
import { usePanelDraws } from "../chat/conversationWatch";
import { useRowHeightSteps } from "../chat/useRowHeightSteps";
import { SpeakerTurn } from "../chat/SpeakerTurn";
import { TimelineRowCtx } from "../chat/timelineContext";
import { useTimelineRowReading } from "../chat/timelineRowReads";
import { Button, InlineButton } from "../ui/button";
import { Dot, type DotTone } from "../ui/dot";
import { Row } from "../ui/row";
import { Text } from "../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { MateFace } from "../zerops/primitives";
import { AskGlyph, ConversationCard } from "./AskCard";
import { EndedRunRow, endedWhen } from "./EndedRunRow";
import {
  crewReportEnd,
  crewReportRow,
  crewReportSaid,
  type CrewReportEnd,
  type CrewReportPiece,
} from "./crewReport.logic";

/** A report's heading where it does not name its crew. */
const CREW_REPORT_UNNAMED = "The crew";

type CrewReportBody =
  | { readonly text: string; readonly receipt?: never }
  | { readonly receipt: CrewRunEndReceipt; readonly text?: never };

/** A crewmate's face on the report, with the chat its name opens; `null` before its first turn. */
export interface CrewReportFace {
  readonly handle: string;
  readonly displayName: string;
  readonly tint: MateTintId;
  /** At work while its turn runs. */
  readonly working: boolean;
  readonly chat: ThreadId | null;
}

/**
 * The Mate's crew as its reports and its run's card draw it: its name, each crewmate's face and the
 * chat its name opens, and that chat opened; no chat to open where the conversation draws no Crew tab.
 */
export function useCrewReportFaces(
  environmentId: EnvironmentId,
  threadRef: ScopedThreadRef | null,
  crewId = "",
): {
  /** `null` while its feed names no crew: not read yet, or a crew removed since. */
  readonly crewName: string | null;
  readonly faces: ReadonlyArray<CrewReportFace>;
  readonly onOpenChat: ((chat: ThreadId) => void) | undefined;
  /** A crewmate's face: its press where `crewSeatOpens` says, as the app bar's crews open it. */
  readonly faceOpens: ((handle: string) => (() => void) | null) | undefined;
} {
  const { view, snapshot } = useCrew(environmentId, crewId);
  const opensCrew = usePanelDraws({ kind: "crew" });
  const navigate = useNavigate();
  const faces = useMemo(
    () =>
      view === null
        ? []
        : view.crewmates.map((row) => ({
            handle: row.crewmate.handle,
            displayName: row.crewmate.displayName,
            tint: row.crewmate.tint,
            working: row.working,
            chat: row.shell?.id ?? null,
          })),
    [view],
  );
  const opens = threadRef !== null && opensCrew ? threadRef : null;
  const openSeat = useOpenCrewSeat(environmentId, opens);
  const faceOpens = useMemo(
    () =>
      crewId === ""
        ? undefined
        : (handle: string) => openSeat({ id: crewId, seats: faces }, handle),
    [crewId, faces, openSeat],
  );
  return {
    crewName: snapshot?.crew?.name ?? null,
    faces,
    faceOpens,
    onOpenChat:
      opens === null
        ? undefined
        : (chat) =>
            void navigate({
              to: "/$environmentId/$threadId",
              params: buildThreadRouteParams(scopeThreadRef(opens.environmentId, chat)),
            }),
  };
}

export function CrewReport({
  toldByRunCard = false,
  at,
  ...body
}: CrewReportBody & {
  /** Its run's card says how the run ended: the report is the crew's one line. */
  readonly toldByRunCard?: boolean;
  /** When the report came: when the run ended. */
  readonly at?: string;
}) {
  const { threadRef, activeThreadEnvironmentId, speaker } = use(TimelineRowCtx);
  const opensCrew = usePanelDraws({ kind: "crew" });
  // The crew whose run it was, where the report names it; one recorded before names none.
  const named = body.receipt?.crew ?? null;
  const feed = useCrewFeedKey(activeThreadEnvironmentId, named);
  const gone = useCrewGone(activeThreadEnvironmentId, named);
  const { crewName, faces, onOpenChat } = useCrewReportFaces(
    activeThreadEnvironmentId,
    threadRef,
    feed,
  );
  // The name the run's own record keeps; a report recorded before it carried one, the live crew's.
  const name = body.receipt?.crewName ?? (named === null ? null : crewName);
  const opens = threadRef !== null && opensCrew ? threadRef : null;
  // Whether it is the crew's card or a gone crew's ended row waits for the Mate's list of its
  // crews: the conversation is placed out of sight until it comes, so the one is not swapped for
  // the other under the reader. Unread, it stands as the card.
  useTimelineRowReading(!toldByRunCard && gone === null && body.receipt !== undefined);
  if (toldByRunCard)
    return (
      <CrewReportAnchor
        crewName={name}
        said={body.receipt === undefined ? null : crewReportSaid(body.receipt)}
      />
    );
  // Its crew is gone, and its feed with it: the ended run's row, from the report alone, under the
  // name the run's record keeps.
  if (gone === true && body.receipt !== undefined)
    return (
      <GoneCrewRunRow at={at ?? null} receipt={body.receipt} title={name ?? CREW_REPORT_UNNAMED} />
    );
  // A card of the conversation; its row spans the column, so it stands on the column's edges as
  // the crew's run card does.
  return (
    <CrewReportView
      {...body}
      crewName={name}
      faces={faces}
      mateName={speaker.name}
      onOpen={opens === null ? undefined : () => openCrewTab(opens)}
      onOpenChat={onOpenChat}
    />
  );
}

/**
 * A run whose crew has since been removed, as an ended run's one row (`crewReportRow`): its
 * crew's name as the run's record keeps it, how far it got, how it ended and when. Its crew's
 * feed went with the crew, so nothing on it presses.
 */
export function GoneCrewRunRow({
  receipt,
  title,
  at,
}: {
  readonly receipt: Parameters<typeof crewReportRow>[0];
  readonly title: string;
  readonly at: string | null;
}) {
  const { meter, ended } = crewReportRow(receipt);
  const nowMs = useNowMs(false);
  const clock = useHourClock();
  return (
    <div data-conversation-event="crew-report">
      <EndedRunRow ended={ended} meter={meter} title={title} when={endedWhen(at, nowMs, clock)} />
    </div>
  );
}

/**
 * The crew's report where its card draws it: one quoted line of what woke the Mate, which its next
 * turn answers — the crew, how its run ended and how far it got (`crewReportSaid`). The rest stays
 * on the run's card.
 */
export function CrewReportAnchor({
  crewName,
  said,
}: {
  /** The crew whose run it was; `null` where the report does not name it. */
  readonly crewName: string | null;
  /** How the run ended and how far it got; `null` for a report recorded as text. */
  readonly said: string | null;
}) {
  return (
    <div data-conversation-event="crew-report">
      <SpeakerTurn
        face={<CornerDownRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />}
        meta={said ?? CREW_REPORT_REPORTED}
        name={crewName ?? CREW_REPORT_UNNAMED}
      />
    </div>
  );
}

/** A report recorded as text, in its crew's one line. */
const CREW_REPORT_REPORTED = "reported back";

export function CrewReportView({
  crewName,
  mateName,
  faces,
  onOpen,
  onOpenChat,
  ...body
}: CrewReportBody & {
  /** The crew whose run it was; `null` where the report does not name it. */
  readonly crewName: string | null;
  readonly mateName: string;
  readonly faces: ReadonlyArray<CrewReportFace>;
  /** The Crew tab, at the run; absent where there is none to open. */
  readonly onOpen?: (() => void) | undefined;
  /** A crewmate's chat, by its name on its row; absent where there is none to open. */
  readonly onOpenChat?: ((chat: ThreadId) => void) | undefined;
}) {
  const name = crewName ?? CREW_REPORT_UNNAMED;
  // A group of pieces unfolding steps the report's height with the conversation's list.
  const boxRef = useRef<HTMLDivElement>(null);
  useRowHeightSteps(boxRef, true);
  return (
    <div data-conversation-event="crew-report" ref={boxRef}>
      <ConversationCard
        end={
          onOpen === undefined ? null : (
            // The way on, after what it reports: the run in the Crew tab.
            <Button className="@max-md:flex-1" onClick={onOpen} size="md" variant="secondary">
              Open crew run
            </Button>
          )
        }
        mark={<AskGlyph kind="crew" />}
        marks={{ role: "group", "aria-label": name }}
        title={
          <span className="flex min-w-0 items-center gap-2">
            <span className="min-w-0">{name}</span>
            {faces.length === 0 ? null : <CrewFaces faces={faces} />}
          </span>
        }
        told={false}
      >
        {body.receipt === undefined ? (
          <p className="min-w-0 text-prose text-pretty text-foreground">{body.text}</p>
        ) : (
          <CrewReportEndView
            end={crewReportEnd(body.receipt, mateName)}
            faces={faces}
            onOpenChat={onOpenChat}
          />
        )}
      </ConversationCard>
    </div>
  );
}

/** The mark of a crew run's report, by how it ended. */
const REPORT_TONE: Readonly<Record<CrewReportEnd["tone"], DotTone>> = {
  quiet: "neutral",
  added: "success",
  stopped: "warning",
};

/** At most this many pieces stand on a line; the rest fold behind "+N more". */
const SHOWN = 3;

function CrewReportEndView({
  end,
  faces,
  onOpenChat,
}: {
  readonly end: CrewReportEnd;
  readonly faces: ReadonlyArray<CrewReportFace>;
  readonly onOpenChat?: ((chat: ThreadId) => void) | undefined;
}) {
  return (
    <div className="grid min-w-0 gap-3">
      <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <Dot tone={REPORT_TONE[end.tone]} />
        <Text variant="heading">{end.verdict}</Text>
      </p>
      {/* Why it added nothing, in its lead's words. */}
      {end.noChanges && end.said !== null ? (
        <Text render={<p />} variant="description">
          {end.said}
        </Text>
      ) : null}
      <CrewReportGroups end={end} faces={faces} onOpenChat={onOpenChat} />
    </div>
  );
}

/** Where an ended run's pieces are now, each group under its count. */
export function CrewReportGroups({
  end,
  faces,
  onOpenChat,
}: {
  readonly end: CrewReportEnd;
  readonly faces: ReadonlyArray<CrewReportFace>;
  readonly onOpenChat?: ((chat: ThreadId) => void) | undefined;
}) {
  return (
    <div className="grid min-w-0 gap-5">
      {end.landed.map(({ heading, next, pieces }) => (
        <PieceGroup count={pieces.length} key={heading} label={heading} lines={[pieces]}>
          {(open, onOpen) => (
            <>
              <Pieces onOpen={onOpen} open={open} pieces={pieces} />
              {next === null ? null : (
                <Text render={<p />} variant="description">
                  {`${next.charAt(0).toUpperCase()}${next.slice(1)}.`}
                </Text>
              )}
            </>
          )}
        </PieceGroup>
      ))}
      {end.held.length === 0 ? null : (
        <PieceGroup
          count={end.heldCount}
          label="Still with the crew"
          lines={end.held.map((holder) => holder.pieces)}
        >
          {/* The names stand in one column, so every crewmate's pieces start on one edge. */}
          {(open, onOpen) => (
            <div
              className="grid min-w-0 grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1.5 [--row-pad-x:0px] [--row-pad-y:0px]"
              role="list"
            >
              {end.held.map((holder) => {
                const face = faces.find((candidate) => candidate.displayName === holder.name);
                const chat = face?.chat ?? null;
                return (
                  <Row columns key={holder.name} role="listitem">
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="flex size-5 shrink-0 items-center justify-center"
                      >
                        <MateFace
                          size={16}
                          state={face?.working === true ? "working" : "idle"}
                          tint={face?.tint ?? "slate"}
                        />
                      </span>
                      <Text variant="heading">
                        {chat === null || onOpenChat === undefined ? (
                          holder.name
                        ) : (
                          <InlineButton onClick={() => onOpenChat(chat)} tone="plain">
                            {holder.name}
                          </InlineButton>
                        )}
                      </Text>
                    </span>
                    <Pieces onOpen={onOpen} open={open} pieces={holder.pieces} />
                  </Row>
                );
              })}
            </div>
          )}
        </PieceGroup>
      )}
      {end.open.length === 0 ? null : (
        <PieceGroup count={end.open.length} label="Still open" lines={[end.open]}>
          {(open, onOpen) => <Pieces onOpen={onOpen} open={open} pieces={end.open} />}
        </PieceGroup>
      )}
    </div>
  );
}

/** Whether a line of pieces leaves anything out: pieces past the first few, or a title cut. */
const folds = (pieces: ReadonlyArray<CrewReportPiece>): boolean =>
  pieces.length > SHOWN || pieces.some((piece) => piece.name !== piece.title);

/**
 * A group of pieces under its name and count, the name hugging what it heads. Where a line of it
 * leaves anything out, the name unfolds the group: every piece's whole title, one a line.
 */
function PieceGroup({
  label,
  count,
  lines,
  children,
}: {
  readonly label: string;
  readonly count: number;
  /** Its lines of pieces, to know whether it folds anything. */
  readonly lines: ReadonlyArray<ReadonlyArray<CrewReportPiece>>;
  readonly children: (open: boolean, onOpen: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const words = `${label} · ${count}`;
  return (
    <section className="grid min-w-0 gap-1.5">
      <Text render={<h4 />} variant="label">
        {lines.some(folds) ? (
          <InlineButton aria-expanded={open} onClick={() => setOpen(!open)} tone="muted">
            {words}
            <ChevronDownIcon
              aria-hidden="true"
              className={cn(
                "transition-[rotate] duration-200 ease-out-strong motion-reduce:transition-none",
                open && "rotate-180",
              )}
            />
          </InlineButton>
        ) : (
          words
        )}
      </Text>
      {children(open, () => setOpen(true))}
    </section>
  );
}

/**
 * One way a line of pieces stands, faded into the other. Its height changes at once: inside the
 * crew's card in the conversation the card steps its own height with the list
 * (`useRowHeightSteps`); a height eased per frame inside a row made the list bounce its foot.
 */
const REVEAL =
  "grid transition-opacity duration-200 ease-out-strong *:min-h-0 *:overflow-hidden motion-reduce:transition-none";

/** What a fold holds, its ink eased in as it opens and out as it closes; its height at once. */
export function CrewFold({
  open,
  children,
}: {
  readonly open: boolean;
  readonly children: ReactNode;
}) {
  return (
    <div
      className={cn(REVEAL, open ? "grid-rows-[1fr]" : "grid-rows-[0fr] opacity-0")}
      inert={!open}
    >
      {/* It clips what it reveals, so it holds the room a row's lit ground takes past its words. */}
      <div className="-mx-2 px-2">{children}</div>
    </div>
  );
}

/**
 * A line of pieces by their names, the first few, then "+N more", which unfolds its group; its
 * group unfolded, every piece's whole title, one a line. Nothing folded is lost.
 */
function Pieces({
  pieces,
  open,
  onOpen,
}: {
  readonly pieces: ReadonlyArray<CrewReportPiece>;
  readonly open: boolean;
  readonly onOpen: () => void;
}) {
  const hidden = pieces.length - Math.min(pieces.length, SHOWN);
  const line = (
    <Text render={<p />} variant="description">
      {pieces.slice(0, SHOWN).map((piece, index) => (
        <Fragment key={piece.title}>
          {index === 0 ? null : ", "}
          <PieceName piece={piece} />
        </Fragment>
      ))}
      {hidden === 0 ? null : (
        <>
          {" "}
          <InlineButton onClick={onOpen} tone="muted">
            +{hidden} more
          </InlineButton>
        </>
      )}
    </Text>
  );
  if (!folds(pieces)) return line;
  return (
    <div className="grid min-w-0">
      <div
        className={cn(REVEAL, open ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr]")}
        inert={open}
      >
        <div>{line}</div>
      </div>
      <div
        className={cn(REVEAL, open ? "grid-rows-[1fr]" : "grid-rows-[0fr] opacity-0")}
        inert={!open}
      >
        <ul className="grid gap-0.5">
          {pieces.map((piece) => (
            <Text key={piece.title} render={<li />} variant="description">
              {/* Its name in the line's ink, so the piece reads as the one named above it. */}
              <span className="text-foreground">{piece.name}</span>
              {piece.title.slice(piece.name.length)}
            </Text>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** A piece by its name; where that cuts its title, the whole title on hover. */
function PieceName({ piece }: { readonly piece: CrewReportPiece }) {
  if (piece.name === piece.title) return <span className="text-foreground">{piece.name}</span>;
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="text-foreground" />}>{piece.name}</TooltipTrigger>
      <TooltipPopup className="max-w-sm" side="top">
        {piece.title}
      </TooltipPopup>
    </Tooltip>
  );
}

/**
 * A crew's faces as one mark before its name: up to three, each over the edge of the one before.
 */
function CrewFaces({
  faces,
}: {
  readonly faces: ReadonlyArray<{
    readonly handle: string;
    readonly tint: MateTintId;
    readonly working?: boolean;
  }>;
}) {
  return (
    <span aria-hidden="true" className="flex h-5 items-center">
      {/* A crew whose faces are not read yet still has its mark. */}
      {faces.length === 0 ? <UsersIcon className="size-4 text-muted-foreground" /> : null}
      {faces.slice(0, 3).map((face, index) => (
        <span
          className={index === 0 ? "relative" : "relative -ms-2.5"}
          key={face.handle}
          style={{ zIndex: 3 - index }}
        >
          <MateFace size={16} state={face.working === true ? "working" : "idle"} tint={face.tint} />
        </span>
      ))}
    </span>
  );
}
