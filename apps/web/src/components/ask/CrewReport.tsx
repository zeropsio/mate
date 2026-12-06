/**
 * The crew reports to the Mate that started its run. A report that names the card whose press
 * started the run is that card's to draw (`CrewRunCardView`): how the run ended, and where its
 * pieces are now behind its fold; in the conversation it stands as the crew's one line, the turn
 * the Mate's answer answers. A report that names no card (a run Give it a task started, or one
 * recorded before reports named their card) draws it all here, as a card of the conversation under
 * the crew's name, with Open crew run as its press: how the run ended, first, as words with a tone; then where its pieces are now (`crewReportEnd`),
 * each group under its count — added to the Mate's code, or, for a stopped run, each place its
 * landings stand in (and what takes them on from there), still with a crewmate (a row each, its
 * face and its pieces), open with nobody on it. A piece goes by its name, its whole title on hover
 * and in the group's unfolded list. Reports recorded as text keep their original words.
 */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type {
  CrewRunEndReceipt,
  EnvironmentId,
  ScopedThreadRef,
  ThreadId,
} from "@t3tools/contracts";
import type { MateTintId } from "@t3tools/shared/brand";
import { useNavigate } from "@tanstack/react-router";
import { ChevronDownIcon, UsersIcon } from "lucide-react";
import { Fragment, use, useMemo, useState, type ReactNode } from "react";

import { cn } from "~/lib/utils";
import { buildThreadRouteParams } from "~/threadRoutes";
import { openCrewTab } from "~/zerops/crew/crewTab";
import { useCrew, useCrewFeedKey } from "~/zerops/crew/useCrew";
import { usePanelDraws } from "../chat/conversationWatch";
import { SpeakerTurn } from "../chat/SpeakerTurn";
import { TimelineRowCtx } from "../chat/timelineContext";
import { TEXT_EDGE_OUT } from "../chat/runTray";
import { Button, InlineButton } from "../ui/button";
import { Dot, type DotTone } from "../ui/dot";
import { Row } from "../ui/row";
import { Text } from "../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { MateFace } from "../zerops/primitives";
import { ConversationCard } from "./AskCard";
import { crewReportEnd, type CrewReportEnd, type CrewReportPiece } from "./crewReport.logic";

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
  return {
    crewName: snapshot?.crew?.name ?? null,
    faces,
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

export function CrewReport(body: CrewReportBody) {
  const { threadRef, activeThreadEnvironmentId, speaker } = use(TimelineRowCtx);
  const opensCrew = usePanelDraws({ kind: "crew" });
  // The crew whose run it was, where the report names it; one recorded before names none.
  const named = body.receipt?.crew ?? null;
  const feed = useCrewFeedKey(activeThreadEnvironmentId, named);
  const { crewName, faces, onOpenChat } = useCrewReportFaces(
    activeThreadEnvironmentId,
    threadRef,
    feed,
  );
  const name = named === null ? null : crewName;
  const opens = threadRef !== null && opensCrew ? threadRef : null;
  // Its card says how the run ended and where its pieces are: here, the crew's turn alone.
  if (body.receipt?.ask !== undefined)
    return <CrewReportAnchor crewName={name} faces={faces} mateName={speaker.name} />;
  // A card of the conversation, on the column's edges as the crew's run card stands.
  return (
    <div className={TEXT_EDGE_OUT}>
      <CrewReportView
        {...body}
        crewName={name}
        faces={faces}
        mateName={speaker.name}
        onOpen={opens === null ? undefined : () => openCrewTab(opens)}
        onOpenChat={onOpenChat}
      />
    </div>
  );
}

/**
 * The crew's report where its card draws it: the crew's one line, which the Mate's next turn
 * answers. It says when the report came; how the run ended stays on the card alone.
 */
export function CrewReportAnchor({
  crewName,
  faces,
  mateName,
}: {
  /** The crew whose run it was; `null` where the report does not name it. */
  readonly crewName: string | null;
  readonly faces: ReadonlyArray<CrewReportFace>;
  readonly mateName: string;
}) {
  return (
    <div data-conversation-event="crew-report">
      <SpeakerTurn
        face={<CrewFaces faces={faces} />}
        meta={`reported back to ${mateName}`}
        name={crewName ?? CREW_REPORT_UNNAMED}
      />
    </div>
  );
}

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
  return (
    <div data-conversation-event="crew-report">
      <ConversationCard
        end={
          onOpen === undefined ? null : (
            // The way on, after what it reports: the run in the Crew tab.
            <Button onClick={onOpen} size="sm" variant="secondary">
              Open crew run
            </Button>
          )
        }
        mark={<UsersIcon />}
        marks={{ role: "group", "aria-label": name }}
        title={
          <span className="flex min-h-7 min-w-0 items-center gap-2">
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
        <Branches end={end} />
      </p>
      <CrewReportGroups end={end} faces={faces} onOpenChat={onOpenChat} />
    </div>
  );
}

/** Where the run's work was added: its branch, or each tree's by its host. */
function Branches({ end }: { readonly end: CrewReportEnd }) {
  return end.drafts.map(({ host, branch }) => (
    <Text key={host} chip className="break-all" render={<code />} variant="code">
      {end.drafts.length === 1 ? branch : `${host} · ${branch}`}
    </Text>
  ));
}

/**
 * Where an ended run's pieces are now, each group under its count; `branches` heads them with
 * where the work was added, for a verdict that does not stand beside it.
 */
export function CrewReportGroups({
  end,
  faces,
  onOpenChat,
  branches = false,
}: {
  readonly end: CrewReportEnd;
  readonly faces: ReadonlyArray<CrewReportFace>;
  readonly onOpenChat?: ((chat: ThreadId) => void) | undefined;
  readonly branches?: boolean;
}) {
  return (
    <div className="grid min-w-0 gap-5">
      {!branches || end.drafts.length === 0 ? null : (
        <section className="grid min-w-0 gap-1.5">
          <Text render={<h4 />} variant="label">
            {end.drafts.length === 1 ? "Branch" : `Branches · ${end.drafts.length}`}
          </Text>
          <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <Branches end={end} />
          </p>
        </section>
      )}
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

/** One way a line of pieces stands, eased into the other: its height and its ink. */
const REVEAL =
  "grid transition-[grid-template-rows,opacity] duration-200 ease-out-strong *:min-h-0 *:overflow-hidden motion-reduce:transition-none";

/** What a fold holds, its height and ink eased in as it opens and out as it closes. */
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
      <div>{children}</div>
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
export function CrewFaces({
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
