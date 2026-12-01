/**
 * The Board's second view, Flow: the application's line as the page's content. One track runs down
 * the page — every open change a branch joining `main` (its Mate's face, its number and where it
 * stands, in the Board's own row words), what is merged and not released yet on `main`, then each
 * stage and production with what they run and their addresses, the next release on the track
 * before production. A change's row opens what the list's row opens: its task's panel where the
 * Board holds one, else its review; its press is the list's.
 *
 * It reads what the list reads (`boardLanes` over the Board and HQ's standing of each change), and
 * the places as every page says them (`useApplicationPlaces`), held only while Flow is shown. The
 * head's switch (`BoardViewSwitch`) picks the view; the page remembers it (`BoardPage`).
 */
import { displayChangeTitle } from "@t3tools/client-runtime/zerops";
import { Link } from "@tanstack/react-router";
import { ArrowUpRightIcon, ChevronDownIcon } from "lucide-react";
import { useState, type KeyboardEvent, type ReactNode } from "react";

import { cn } from "~/lib/utils";

import { Badge } from "../../ui/badge";
import { Button, InlineButton } from "../../ui/button";
import { Dot } from "../../ui/dot";
import { Failure } from "../../ui/failure";
import { Row } from "../../ui/row";
import { Skeleton } from "../../ui/skeleton";
import { Text } from "../../ui/text";
import { Toggle, ToggleGroup } from "../../ui/toggle-group";
import { MateFace } from "../primitives";
import type { PlaceLine } from "../projects/projectCard.logic";
import { boardReleaseRow } from "../system/NextRelease.logic";
import { placeLineView } from "../system/PlaceLine.logic";
import { useApplicationPlaces } from "../system/useApplicationPlaces";
import {
  Age,
  BOARD_ROW,
  faceOfRow,
  holderName,
  LaneHeading,
  LineWords,
  TaskLead,
} from "./BoardList";
import type { BoardChangesView, BoardView } from "./boardView";
import {
  boardLanes,
  changeLine,
  MAIN_LANE_NOTE,
  rowLead,
  rowLine,
  type BoardItem,
  type Lane,
  type LinePart,
} from "./taskBoard.logic";

/** The Board's two views: its lanes, or its line. */
export type BoardShown = "list" | "flow";

const SHOWN_WORDS: Readonly<Record<BoardShown, string>> = { list: "List", flow: "Flow" };

/** The head's quiet choice of view: List or Flow, both always there, so the head never moves. */
export function BoardViewSwitch({
  shown,
  onShow,
}: {
  readonly shown: BoardShown;
  readonly onShow: (shown: BoardShown) => void;
}) {
  return (
    <ToggleGroup
      aria-label="Board view"
      onValueChange={(value) => {
        const next = value[0];
        if (next === "list" || next === "flow") onShow(next);
      }}
      value={[shown]}
      variant="segmented"
    >
      {(["list", "flow"] as const).map((each) => (
        <Toggle data-zerops-board-view={each} key={each} value={each}>
          {SHOWN_WORDS[each]}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}

/** Flow on the Board's page: the places read here, while it is shown. */
export function BoardFlowLive({
  groupId,
  ...props
}: Omit<BoardFlowProps, "places" | "groupId"> & { readonly groupId: string }) {
  const { places } = useApplicationPlaces(groupId);
  return <BoardFlow {...props} groupId={groupId} places={places} />;
}

interface BoardFlowProps {
  readonly board: BoardView;
  readonly changes: BoardChangesView | undefined;
  /** The stages and production as every page says them; empty while unread. */
  readonly places: ReadonlyArray<PlaceLine>;
  /** The application whose place pages a station's name opens; none, no link. */
  readonly groupId?: string | undefined;
  /** Shows the list: where what else waits on the reader (a Mate's question) is answered. */
  readonly onList: () => void;
}

/** What runs beside a row on the track: nothing, the track, a release that waits, none yet. */
type Rail = "none" | "solid" | "ready" | "dashed";

/** One row of the track, in order: its rail above and below its node, its node, what it says. */
interface Stop {
  readonly key: string;
  readonly above: Rail;
  readonly below: Rail;
  /** A branch joins the track from its side: its rail below is the curve into the track. */
  readonly branch?: boolean;
  /** A station heads what follows it: room above it, as a heading has. */
  readonly station?: boolean;
  readonly node: ReactNode;
  readonly title: ReactNode;
  readonly line?: ReactNode;
  readonly end?: ReactNode;
  readonly onOpen?: ((from: HTMLElement) => void) | undefined;
  readonly picked?: boolean;
  /** The task it is, for its panel to hand the keyboard back to it. */
  readonly task?: string | undefined;
}

/** The merged lane opened past its latest few, or not. */
const MAIN_OPEN: ReadonlySet<Lane> = new Set(["main"]);
const NONE_OPEN: ReadonlySet<Lane> = new Set();

export function BoardFlow({ board, changes, places, groupId, onList }: BoardFlowProps) {
  const [opened, setOpened] = useState(false);
  const { read } = board;
  const { box, lanes } = boardLanes(read, changes?.sections, opened ? MAIN_OPEN : NONE_OPEN);
  const review = lanes.find((lane) => lane.id === "review");
  const main = lanes.find((lane) => lane.id === "main");
  const branches = [
    ...box.items.filter((item) => item.kind === "change"),
    ...(review?.items ?? []),
  ];
  const held = box.placeholders + (review?.placeholders ?? 0);
  // What else waits on the reader is answered in the list: a Mate's question, a need that broke.
  const asks = box.items.filter((item) => item.kind === "task").length;
  const stages = places.filter((place) => place.kind === "stage");
  const production = places.find((place) => place.kind === "production");
  const releaseRow = board.release === undefined ? null : boardReleaseRow(board.release);
  const release = releaseRow === null ? undefined : board.release?.release;
  // Production not added, or deployed outside Mate: no place of its own, nothing it runs here.
  const noProduction = production?.dot === "none" && production.projectId === undefined;
  // The track's last stretch: a release that waits, production deployed elsewhere or none yet.
  const last: Rail = noProduction ? "dashed" : release !== undefined ? "ready" : "solid";
  const onTrack = (lastStretch: boolean): Rail => (lastStretch ? last : "solid");

  const stops: Stop[] = [];
  branches.forEach((item, at) => {
    stops.push(branchStop(item, at === 0, board, changes));
  });
  for (let at = 0; at < (branches.length === 0 ? held : 0); at += 1)
    stops.push({
      key: `held:${String(at)}`,
      above: at === 0 ? "none" : "solid",
      below: "solid",
      branch: true,
      node: <Skeleton className={BRANCH_FACE} surface="card" />,
      title: <Skeleton className="my-0.5 h-3.5 w-1/2" surface="card" />,
      line: <Skeleton className="my-0.5 h-3 w-1/3" surface="card" />,
    });
  const branched = stops.length > 0;
  const beforeStage = stages.length === 0;
  const merged = main?.items ?? [];
  stops.push({
    key: "main",
    above: branched ? "solid" : "none",
    below: onTrack(beforeStage),
    station: true,
    node: <span className={NODE.neutral} />,
    title: <span className={cn(STATION, "font-mono")}>main</span>,
    line:
      merged.length === 0 && (main?.placeholders ?? 0) === 0 ? undefined : (
        <LineWords parts={[{ text: MAIN_LANE_NOTE }]} wraps="phone" />
      ),
  });
  for (const item of merged)
    if (item.kind === "task") {
      const { row } = item;
      const face = faceOfRow(row, board);
      const pick = board.onPick;
      stops.push({
        key: item.key,
        above: onTrack(beforeStage),
        below: onTrack(beforeStage),
        node: (
          <span className="absolute top-1/2 left-2 flex -translate-y-1/2">
            <Dot />
          </span>
        ),
        title: row.title,
        line: (
          <LineWords wraps="phone" parts={rowLine(row, { kind: "idle" }, holderName(row, face))} />
        ),
        end: <Age age={row.age} />,
        onOpen: pick === undefined ? undefined : () => pick(row.id),
        picked: row.id === board.selected,
        task: row.id,
      });
    }
  if (main?.more === true)
    stops.push({
      key: "main:more",
      above: onTrack(beforeStage),
      below: onTrack(beforeStage),
      node: null,
      title: (
        <InlineButton
          aria-expanded={opened}
          onClick={() => {
            setOpened((was) => !was);
          }}
          tone="muted"
        >
          {opened ? "Show fewer" : `Show all ${main.count ?? ""}`}
          <ChevronDownIcon
            aria-hidden="true"
            className={cn("transition-transform duration-150", opened && "rotate-180")}
          />
        </InlineButton>
      ),
    });
  stages.forEach((stage, at) => {
    const lastStage = at === stages.length - 1;
    stops.push(placeStop(stage, groupId, "solid", onTrack(lastStage)));
  });
  if (releaseRow !== null && release !== undefined)
    stops.push({
      key: "release",
      above: last,
      below: last,
      node: null,
      title: releaseRow.title,
      line: <LineWords wraps="phone" parts={releaseRow.line} />,
      end: (
        <Button
          onClick={(event) => {
            release.onReview(event.currentTarget);
          }}
          size="sm"
          variant="secondary"
        >
          {releaseRow.verb}
        </Button>
      ),
      onOpen: release.onReview,
    });
  stops.push(
    production === undefined
      ? {
          key: "production",
          above: "solid",
          below: "none",
          station: true,
          node: <span className={NODE.neutral} />,
          title: <span className={STATION}>Production</span>,
          line: <Skeleton className="my-1 h-3 w-40" surface="card" />,
        }
      : placeStop(production, groupId, last, "none"),
  );

  return (
    // With no box over it, the track stands on the page's own edge, as the list's lanes then do.
    <div className="grid min-w-0 gap-6 sm:-mx-4.75" data-zerops-surface="board-flow">
      {read.state === "failed" ? (
        <div className={BOARD_ROW.line}>
          <Failure cause={read.words} className="min-w-0 flex-1" role="alert" size="line" />
          <Button onClick={board.onReadAgain} size="sm" variant="ghost">
            Try again
          </Button>
        </div>
      ) : null}
      {changes?.failure === undefined ? null : (
        <div className={BOARD_ROW.line}>
          <Failure cause={changes.failure} role="alert" size="line" />
        </div>
      )}
      {asks === 0 ? null : (
        <Text className="px-4.75" render={<p />} variant="remark">
          {asks === 1
            ? "1 more thing waits for you in "
            : `${String(asks)} more things wait for you in `}
          <InlineButton onClick={onList} tone="plain">
            the list
          </InlineButton>
          .
        </Text>
      )}
      <section aria-label="Where each change is" className={BOARD_ROW.lane}>
        <LaneHeading
          count={branches.length === 0 ? undefined : branches.length}
          name="Open changes"
        />
        {branched || read.state !== "known" ? null : (
          <Text className="px-3 pb-1" render={<p />} variant="remark">
            No change is open.
          </Text>
        )}
        <ul className={BOARD_ROW.rows}>
          {stops.map((stop) => (
            <StopRow key={stop.key} stop={stop} />
          ))}
        </ul>
      </section>
    </div>
  );
}

/**
 * An open change as a branch: its Mate's face, the task's title where it became one, its number
 * and standing; the list's press and the list row's way in (its task's panel, else its review).
 * A task up for review whose change HQ has not answered yet stands as the list draws it.
 */
function branchStop(
  item: BoardItem,
  first: boolean,
  board: BoardView,
  changes: BoardChangesView | undefined,
): Stop {
  const pick = board.onPick;
  const base = {
    key: item.key,
    above: first ? "none" : "solid",
    below: "solid",
    branch: true,
  } as const;
  if (item.kind === "task") {
    const { row } = item;
    const face = faceOfRow(row, board);
    return {
      ...base,
      node: (
        <span className={cn(BRANCH_FACE, "grid place-items-center")}>
          <TaskLead face={face} lead={rowLead(row)} />
        </span>
      ),
      title: row.title,
      line: (
        <LineWords wraps="phone" parts={rowLine(row, { kind: "idle" }, holderName(row, face))} />
      ),
      end: <Age age={row.age} />,
      onOpen: pick === undefined ? undefined : () => pick(row.id),
      picked: row.id === board.selected,
      task: row.id,
    };
  }
  const { change, task } = item;
  const { pull } = change;
  const mate = changes?.mateOf(pull.mateProjectId);
  const open = (from: HTMLElement) => {
    changes?.onOpenChange(pull, from);
  };
  const parts: ReadonlyArray<LinePart> = changes === undefined ? [] : changeLine(change);
  return {
    ...base,
    node: (
      <span className={BRANCH_FACE}>
        <MateFace shape={mate?.shape} size={24} state="idle" tint={mate?.tint ?? "slate"} />
      </span>
    ),
    title: task?.title ?? displayChangeTitle(pull),
    line: <LineWords wraps="phone" parts={parts} />,
    end:
      change.button === undefined ? (
        <Age age={task?.age ?? ""} />
      ) : (
        <Button
          onClick={(event) => {
            open(event.currentTarget);
          }}
          size="sm"
          variant="secondary"
        >
          {change.button}
        </Button>
      ),
    onOpen: task === null || pick === undefined ? open : () => pick(task.id),
    picked: task !== null && task.id === board.selected,
    task: task?.id,
  };
}

/** A stage or production as a station: its state's dot, its name, what it runs, its address. */
function placeStop(place: PlaceLine, groupId: string | undefined, above: Rail, below: Rail): Stop {
  const view = placeLineView(place);
  const { projectId } = place;
  const name =
    groupId === undefined || projectId === undefined ? (
      <span className={STATION}>{view.title}</span>
    ) : (
      <InlineButton
        className="min-w-0"
        render={
          <Link params={{ groupId, projectId }} preload="intent" to="/group/$groupId/$projectId" />
        }
        tone="plain"
      >
        <span className={STATION}>{view.title}</span>
      </InlineButton>
    );
  // The calm state is its dot's to say; a state that is not calm stands as its pill.
  const facts = view.facts;
  return {
    key: `place:${place.kind}:${place.name}`,
    above,
    below,
    station: true,
    node: (
      <span
        aria-label={view.pill?.word ?? view.state ?? facts[0] ?? view.title}
        className={place.nothingDeployed === true ? NODE.absent : NODE[view.tone]}
        role="img"
      />
    ),
    title: (
      <span className="flex min-w-0 items-center gap-2">
        {name}
        {view.pill === undefined ? null : <Badge tone={view.pill.tone}>{view.pill.word}</Badge>}
      </span>
    ),
    line: (
      // What it runs, then its address: on a phone the address takes a line of its own.
      <span className={STATION_FACTS}>
        {view.version === undefined && facts.length === 0 ? null : (
          <span className="flex min-w-0 items-center gap-x-2">
            {view.version === undefined ? null : (
              <span className="font-mono text-foreground/82">{view.version}</span>
            )}
            {facts.map((fact, at) => (
              <span className="flex min-w-0 items-center gap-x-2" key={`${String(at)}:${fact}`}>
                {at === 0 && view.version === undefined ? null : <Sep />}
                <span className="truncate">{fact}</span>
              </span>
            ))}
          </span>
        )}
        {view.address === undefined ? null : (
          <span className="flex min-w-0 items-center gap-x-2 max-sm:basis-full">
            {view.version === undefined && facts.length === 0 ? null : (
              <span className="flex max-sm:hidden">
                <Sep />
              </span>
            )}
            <InlineButton
              aria-label={`Open ${view.title} at ${view.address.host}`}
              className="min-w-0"
              data-zerops-place-address=""
              render={<a href={view.address.url} rel="noreferrer" target="_blank" />}
              tone="muted"
            >
              <span className="truncate">{view.address.host}</span>
              <ArrowUpRightIcon aria-hidden="true" />
            </InlineButton>
          </span>
        )}
      </span>
    ),
  };
}

function Sep() {
  return (
    <span aria-hidden="true" className="shrink-0 text-muted-foreground/60">
      ·
    </span>
  );
}

/**
 * One row of the track: its rail and node in the first column, its words in the second, its press
 * or age at its end. A row that opens something is a press across it, as the list's rows are.
 */
function StopRow({ stop }: { readonly stop: Stop }) {
  const { onOpen } = stop;
  const words = (
    <>
      <span className={RAIL_CELL}>
        <RailPiece rail={stop.above} side={stop.station === true ? "station-above" : "above"} />
        {stop.branch === true ? (
          stop.below === "none" ? null : (
            <span className={ELBOW} />
          )
        ) : (
          <RailPiece rail={stop.below} side="below" />
        )}
        {stop.node}
      </span>
      <span className={BOARD_ROW.text}>
        <span className={stop.station === true ? STATION_LINE : BOARD_ROW.title}>{stop.title}</span>
        {stop.line}
      </span>
    </>
  );
  return (
    <li
      className={cn(BOARD_ROW.row, stop.station === true && "pt-3")}
      data-zerops-flow-stop={stop.key}
      data-zerops-task={stop.task}
    >
      {onOpen === undefined ? (
        <Row className="row-start-1 items-center" columns render={<div />}>
          {words}
        </Row>
      ) : (
        <Row
          aria-pressed={stop.picked === true ? true : undefined}
          className="row-start-1 items-center"
          columns
          data-picked={stop.picked === true ? "" : undefined}
          data-press=""
          onClick={(event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
            onOpen(event.currentTarget);
          }}
          onKeyDown={(event: KeyboardEvent<HTMLElement>) => {
            if (event.target !== event.currentTarget) return;
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            onOpen(event.currentTarget);
          }}
          picked={stop.picked === true}
          pressable
          render={<div />}
          role="button"
          tabIndex={0}
        >
          {words}
        </Row>
      )}
      {stop.end === undefined ? null : <span className={BOARD_ROW.seat}>{stop.end}</span>}
    </li>
  );
}

/** The track above a row's node, or below it; a station's reaches over the room above it. */
function RailPiece({
  rail,
  side,
}: {
  readonly rail: Rail;
  readonly side: "above" | "station-above" | "below";
}) {
  if (rail === "none") return null;
  return <span className={cn(RAIL_SIDE[side], RAIL_INK[rail])} />;
}

/**
 * The track's column: 60 px, the track 12 px in, so a station's dot stands where a list row's lead
 * does and a branch's face stands off it. Its pieces reach past the row's 9 px of room above and
 * below, and the 2 px between rows, so the track runs unbroken.
 */
const RAIL_CELL = "relative col-start-1 row-start-1 w-15 self-stretch";
const RAIL_SIDE = {
  above: "absolute -top-2.25 bottom-1/2 left-2.75",
  "station-above": "absolute -top-5.25 bottom-1/2 left-2.75",
  below: "absolute top-1/2 -bottom-2.75 left-2.75",
} as const;
const RAIL_INK: Readonly<Record<Exclude<Rail, "none">, string>> = {
  solid: "w-0.5 bg-foreground/20",
  ready: "w-0.5 bg-info/60",
  dashed: "w-0 border-l-2 border-dashed border-foreground/25",
};
/** A branch's curve, from its Mate's face into the track below it. */
const ELBOW =
  "absolute top-1/2 -bottom-2.75 left-2.75 w-4.5 rounded-tl-card border-t-2 border-l-2 border-foreground/20";
/** A branch's face, off the track. */
const BRANCH_FACE = "absolute top-1/2 left-6.5 z-1 size-6 -translate-y-1/2";
/** A station's dot on the track, in its place's state; a place not there yet, a ring. */
const NODE = {
  neutral: "absolute top-1/2 left-1.5 z-1 size-3 -translate-y-1/2 rounded-full bg-status-off",
  success: "absolute top-1/2 left-1.5 z-1 size-3 -translate-y-1/2 rounded-full bg-status-ok",
  info: "absolute top-1/2 left-1.5 z-1 size-3 -translate-y-1/2 rounded-full bg-status-busy",
  danger: "absolute top-1/2 left-1.5 z-1 size-3 -translate-y-1/2 rounded-full bg-status-failed",
  absent:
    "absolute top-1/2 left-1.5 z-1 size-3 -translate-y-1/2 rounded-full ring-2 ring-status-off ring-inset",
} as const;
/** What a station runs and where: its facts, wrapped whole where the column is narrow. */
const STATION_FACTS =
  "flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 whitespace-nowrap text-line leading-4.5 text-muted-foreground tabular-nums";
/** A station's name: a heading's weight on the rows' title line. */
const STATION_LINE = "flex min-w-0 items-center leading-5";
const STATION = "truncate text-body font-semibold text-foreground";
