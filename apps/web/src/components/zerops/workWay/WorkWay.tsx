/**
 * The way work goes, drawn as the branches it runs on: out of the lead's line (a Mate's face, or
 * everyone's) up to its Drafts, on to what is in Pull requests, back down into main with how many merged
 * changes no release carried yet, and out from main to each place it builds — Production with the
 * version it runs, then each Stage — and, under them, each Stage another branch builds, from its
 * own branch's tag (`wayLayout`). Its marks and type stand at their own size at every width; the
 * room past its steps goes to the places' names (`wayPlan`). Each step says what it means under the
 * pointer, and opens where its work stands: a count its lane, a place its page. It follows the list
 * under it: the row under the pointer lights the step it stands at, the row's press draws the way
 * it would send it, a press on its way stands half way there, and one that arrived runs the rest
 * (`workWay.logic.ts`). With no step to press (the project page's card) it is a picture alone.
 */
import { MATE_BAR_WORDS } from "@t3tools/client-runtime/zerops/mateBar";
import { LANE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { GitBranchIcon } from "lucide-react";
import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Spinner } from "~/components/ui/spinner";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";

import {
  WAY,
  wayLayout,
  wayPlan,
  type WayPlace,
  type WayPlan,
  type WayRoute,
  type WayShown,
  type WayStep,
} from "./workWay.logic";

/** A count's ring. */
const R = 13.5;
/** A place's ring. */
const PLACE_R = 7.5;
/** The room a step's ground keeps around its ring and name, and half its widest. */
const PAD = 8;
const STEP_ROOM = 30;
/** Drafts' and PRs' ground: from over their names to under their rings. */
const WORK_TOP = WAY.work - 21 - 11 - PAD;
const WORK_HEIGHT = WAY.work + R + PAD - WORK_TOP;

interface Route {
  readonly line: string;
  readonly half: number;
  readonly x: number;
  readonly y: number;
}

/** The two ways a press sends a work: its line, and the point half way where it waits for HQ. */
/** main's ring: a count's, or a commit's where no number is known. */
const mainRing = (merged: number | null) => (merged === null ? COMMIT_R : R);
const COMMIT_R = 9;

function routesOf(plan: WayPlan, end: number): Readonly<Record<WayRoute, Route>> {
  const bend = (plan.merged - plan.review) * 0.6;
  return {
    accept: {
      line: `M${String(plan.drafts + R)} ${String(WAY.work)}H${String(plan.review - R)}`,
      half: 0.5,
      x: (plan.drafts + plan.review) / 2,
      y: WAY.work,
    },
    merge: {
      line: `M${String(plan.review + R)} ${String(WAY.work)}C${String(plan.review + bend)} ${String(WAY.work)} ${String(plan.merged - bend)} ${String(WAY.main)} ${String(plan.merged - end)} ${String(WAY.main)}`,
      half: 0.5,
      x:
        (plan.review +
          R +
          3 * (plan.review + bend) +
          3 * (plan.merged - bend) +
          plan.merged -
          end) /
        8,
      y: (WAY.work + 3 * WAY.work + 3 * WAY.main + WAY.main) / 8,
    },
  };
}
const ROUTES = ["accept", "merge"] as const;

const along = (route: Route): CSSProperties =>
  ({
    offsetPath: `path("${route.line}")`,
    "--way-half": `${String(route.half * 100)}%`,
  }) as CSSProperties;

/** Grows once as what travelled arrives in it. */
const BUMP = "origin-center animate-way-bump [transform-box:fill-box] motion-reduce:animate-none";
/** A bright third going round a place's ring while work runs there. */
const TURNS =
  "origin-center animate-turn fill-none stroke-foreground [transform-box:fill-box] motion-reduce:animate-none";
/** A step's name: the product's own words in its type; git's names (main, a branch) in mono. */
const LABEL = "text-caption transition-[fill] duration-150";
const GIT = "font-mono text-2xs transition-[fill] duration-150";
const INK = "fill-foreground font-semibold";
const QUIET = "fill-muted-foreground";

/**
 * A step that counts: how many stand there, ringed while the row under the pointer stands at it and
 * inked while the step itself is pointed at. None there is its empty ring: its name says the step.
 */
function CountStep({
  x,
  y,
  count,
  lit,
  pointed,
  bump,
}: {
  readonly x: number;
  readonly y: number;
  /** `null`: no number is known; the step draws its branch's head instead. */
  readonly count: number | null;
  /** `undefined`: in a drawing that is only a picture, where no step lights. */
  readonly lit: boolean | undefined;
  readonly pointed: boolean;
  readonly bump: boolean;
}) {
  return (
    <g className={bump ? BUMP : undefined}>
      {lit === undefined ? null : (
        <circle
          className={cn(
            "fill-none stroke-foreground/10 transition-opacity duration-200",
            lit ? "opacity-100" : "opacity-0",
          )}
          cx={x}
          cy={y}
          r={R + 3.5}
          strokeWidth="6"
        />
      )}
      <circle
        className={cn(
          "fill-popover transition-[stroke] duration-150",
          lit || pointed ? "stroke-foreground" : "stroke-(--way-line)",
        )}
        cx={x}
        cy={y}
        r={mainRing(count)}
        strokeWidth="1"
      />
      {/* No number known: a commit's ring, the branch's head; its name says it is a branch. An empty
          step says its 0, quieter than a count of work. */}
      {count === null ? null : (
        <text
          className={cn(
            "font-semibold text-caption tabular-nums",
            count === 0 ? "fill-muted-foreground/60" : "fill-foreground",
          )}
          textAnchor="middle"
          x={x}
          y={y + 4}
        >
          {count}
        </text>
      )}
    </g>
  );
}

/** A branch's mark and its name in a tag, side by side: their widths as they are drawn. */
const MARK = 10;
const GAP = 4;
const LETTER = 6.6;
/** Characters of a branch's name its tag holds. */
const TAG_NAME = 16;

const cut = (words: string, longest: number) => {
  const letters = [...words];
  return letters.length > longest ? `${letters.slice(0, longest - 1).join("")}…` : words;
};

/** A branch's name with its mark, centred under main's count as a tag says another branch's. */
function BranchName({
  name,
  x,
  y,
  lit,
}: {
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly lit: boolean;
}) {
  const length = [...name].length * LETTER;
  const start = x - (MARK + GAP + length) / 2;
  return (
    <g>
      <GitBranchIcon
        className={cn(
          "transition-colors duration-150",
          lit ? "text-foreground" : "text-muted-foreground",
        )}
        size={12}
        x={start}
        y={y - 10}
      />
      <text className={cn(GIT, lit ? INK : QUIET)} textLength={length} x={start + MARK + GAP} y={y}>
        {name}
      </text>
    </g>
  );
}

/** Another branch's tag, ending where main's count stands, and growing toward the drawing's start. */
function BranchTag({
  name,
  y,
  end,
}: {
  readonly name: string;
  readonly y: number;
  readonly end: number;
}) {
  const words = cut(name, TAG_NAME);
  const length = [...words].length * LETTER;
  const width = MARK + GAP + length + 16;
  const start = end - width;
  return (
    <g>
      <rect
        className="fill-popover stroke-(--way-line)"
        height="22"
        rx="6"
        strokeWidth="1"
        width={width}
        x={start}
        y={y - 11}
      />
      <GitBranchIcon className="text-muted-foreground" size={12} x={start + 7} y={y - 6} />
      <text
        className="fill-foreground font-mono text-2xs"
        textLength={length}
        x={start + 7 + MARK + GAP}
        y={y + 4}
      >
        {words}
      </text>
    </g>
  );
}

/** A state's dot, as `Dot` draws it, in the drawing's frame. */
const TONE_FILL = {
  neutral: "fill-status-off",
  info: "fill-status-busy",
  success: "fill-status-ok",
  warning: "fill-status-attention",
  danger: "fill-status-failed",
} as const;

/** A place's row: its mark in its state's tone, its name, and what it runs or how it stands. */
function PlaceRow({
  place,
  y,
  lit,
  plan,
}: {
  readonly place: WayPlace;
  readonly y: number;
  readonly lit: boolean;
  readonly plan: WayPlan;
}) {
  return (
    <g>
      <circle
        className={cn(
          "fill-popover transition-[stroke] duration-150",
          lit ? "stroke-foreground" : "stroke-(--way-line)",
        )}
        cx={plan.place}
        cy={y}
        r={PLACE_R}
        strokeWidth="1"
      />
      <circle
        className={place.tone === undefined ? "fill-muted" : TONE_FILL[place.tone]}
        cx={plan.place}
        cy={y}
        r="3.5"
      />
      {/* Work runs there: its ring turns, as a stop's does on a work's card. */}
      {place.moving ? (
        <circle
          className={TURNS}
          cx={plan.place}
          cy={y}
          pathLength="3"
          r={PLACE_R}
          strokeDasharray="1 2"
          strokeWidth="1.5"
        />
      ) : null}
      <text
        className={cn(LABEL, "fill-foreground", lit ? "font-semibold" : "font-medium")}
        x={plan.words}
        y={y + 4}
      >
        {cut(place.name, plan.nameRoom)}
      </text>
      {place.word === undefined ? null : (
        <text
          className={cn(
            "text-caption",
            place.tone === "danger"
              ? "fill-status-failed-text"
              : place.tone === "warning"
                ? "fill-status-attention-text"
                : QUIET,
          )}
          x={plan.words}
          y={y + 19}
        >
          {cut(
            place.word.length > plan.nameRoom ? (place.brief ?? place.word) : place.word,
            plan.nameRoom,
          )}
        </text>
      )}
    </g>
  );
}

/** A way lit: drawn over and over under a press, its arrow ahead; half of it while one is sent. */
function LitRoute({
  route,
  of,
  shown,
}: {
  readonly route: WayRoute;
  readonly of: Route;
  readonly shown: WayShown;
}) {
  const { line, half } = of;
  const previews = shown.preview.includes(route);
  const waits = shown.pending?.route === route;
  if (!previews && !waits) return null;
  const settled = shown.pending?.settled === true;
  return (
    <g className="fill-none stroke-foreground" strokeLinecap="round" strokeLinejoin="round">
      <path
        className={
          waits
            ? settled
              ? undefined
              : "animate-way-half motion-reduce:animate-none"
            : "animate-way-route motion-reduce:animate-none"
        }
        d={line}
        pathLength="1"
        strokeDasharray="1 1"
        strokeDashoffset={waits ? 1 - half : 0}
        strokeWidth="1.5"
      />
      {waits ? (
        <circle
          className={cn(
            "fill-foreground stroke-none [offset-distance:var(--way-half)]",
            settled ? undefined : "animate-way-token-half motion-reduce:animate-none",
          )}
          r="5"
          style={along(of)}
        />
      ) : (
        <path
          className="animate-way-tip [offset-distance:100%] motion-reduce:animate-none"
          d="M-4 -4.5L.5 0L-4 4.5"
          strokeWidth="1.5"
          style={along(of)}
        />
      )}
    </g>
  );
}

/**
 * A step's place over the drawing: what it means under the pointer, and, where it opens something,
 * the press that opens it.
 */
function WayStepPlace({
  name,
  said,
  box: [left, top, width, height],
  side,
  onPress,
  onPoint,
  children,
}: {
  readonly name: string;
  readonly said: string;
  /** Its mark and words with room around them: the press's ground under the pointer. */
  readonly box: readonly [number, number, number, number];
  readonly side: "top" | "bottom";
  readonly onPress?: (() => void) | undefined;
  /** The pointer or the focus came to it, or left it: the step it opens lights. */
  readonly onPoint?: ((on: boolean) => void) | undefined;
  readonly children?: ReactNode;
}) {
  return (
    <li
      className="absolute"
      onBlur={() => onPoint?.(false)}
      onFocus={() => onPoint?.(true)}
      onPointerEnter={() => onPoint?.(true)}
      onPointerLeave={() => onPoint?.(false)}
      style={{ left, top, width, height }}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            onPress === undefined ? (
              <span aria-label={`${name}. ${said}`} className="absolute inset-0" role="img" />
            ) : (
              <Button
                aria-label={`${name}. ${said}`}
                className="group/place absolute inset-0"
                onClick={onPress}
                variant="bare"
              />
            )
          }
        >
          {onPress === undefined ? null : (
            // The press's ground, lit under the pointer as every pressable item lights.
            <span
              aria-hidden="true"
              className="absolute inset-0 rounded-control transition-colors duration-150 pointer-fine:group-hover/place:bg-item-hover"
            />
          )}
          {children}
        </TooltipTrigger>
        <TooltipPopup side={side}>{said}</TooltipPopup>
      </Tooltip>
    </li>
  );
}

/** Whose work the drawing follows: a Mate's, by its face and name, or everyone's. */
export interface WayLead {
  /** Its face, or everyone's glyph, 20 px. */
  readonly face: ReactNode;
  /** Said under the pointer, with `said`; the page around the drawing names it on screen. */
  readonly name: string;
  readonly said: string;
}

/**
 * The width the drawing stands in, as it is laid out, and how large its words are drawn against
 * 16 px; the width is `undefined` until it is measured.
 */
function useFrame() {
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number | undefined>(undefined);
  const [type, setType] = useState(1);
  useLayoutEffect(() => {
    const node = frame.current;
    if (node === null) return;
    setWidth(node.getBoundingClientRect().width);
    setType(Number.parseFloat(getComputedStyle(document.documentElement).fontSize) / 16);
    const observer = new ResizeObserver(([entry]) => {
      if (entry !== undefined) setWidth(entry.contentRect.width);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return { frame, width, type };
}

/** What the drawing draws: whose way it is, how many stand at each step, the places main builds. */
export interface WorkWayProps {
  readonly lead: WayLead;
  /** The tasks the Backlog holds, which the lead takes into Drafts. */
  readonly backlog: number;
  readonly drafts: number;
  readonly review: number;
  /** Merged changes HQ's release offer counts (`TasksPanelView.merged`); `null`: says no number. */
  readonly merged?: number | null;
  /**
   * What main's ring says where `merged` has no number: the count of the list it stands over.
   * It draws only the figure; what waits for a release still reads `merged`.
   */
  readonly mainCount?: number | undefined;
  /** The places main and other branches build (`wayPlacesOf`). */
  readonly places: ReadonlyArray<WayPlace>;
  readonly shown: WayShown;
  /** Opens where a step's work stands: its lane, or its group in a list; absent, it is a picture. */
  readonly onStep?: ((step: WayStep) => void) | undefined;
  /** Opens a place's page. */
  readonly onPlace?: ((place: WayPlace) => void) | undefined;
}

/** The drawing in its well, as the Mate's panel shows it. */
export function WorkWay(props: WorkWayProps) {
  return (
    <Card variant="well">
      <div className="px-3 pt-8 pb-2">
        <WayFrame {...props} />
      </div>
    </Card>
  );
}

/**
 * The drawing alone, as wide as it is given: for a well that holds more than it (the Board's head,
 * `BoardTop`).
 */
export function WayFrame({
  lead,
  backlog,
  drafts,
  review,
  merged = null,
  mainCount,
  places,
  shown,
  onStep,
  onPlace,
}: WorkWayProps) {
  const words = MATE_BAR_WORDS.way;
  const { flight } = shown;
  const { frame, width, type } = useFrame();
  const layout = useMemo(() => wayLayout(places, merged), [places, merged]);
  // The places' longest line, a name or the word under it, which the names' column holds.
  const nameChars = Math.max(
    0,
    ...places.map((place) => Math.max(place.name.length, place.word?.length ?? 0)),
  );
  const { height } = layout;
  return (
    <div
      className="relative w-full [--way-line:color-mix(in_oklab,var(--color-foreground)_32%,var(--color-popover))]"
      data-work-way=""
      ref={frame}
      style={{ height }}
    >
      {width === undefined ? null : (
        <WayDrawing
          backlog={backlog}
          drafts={drafts}
          flight={flight}
          layout={layout}
          lead={lead}
          merged={merged ?? mainCount ?? null}
          onPlace={onPlace}
          onStep={onStep}
          plan={wayPlan(width, nameChars, type)}
          review={review}
          shown={shown}
          words={words}
        />
      )}
    </div>
  );
}

/** The drawing's room while its counts are read: as tall as it will draw, nothing in it. */
export function WayFrameHeld({ places, merged = null }: Pick<WorkWayProps, "places" | "merged">) {
  const { height } = useMemo(() => wayLayout(places, merged), [places, merged]);
  return <div aria-hidden="true" className="w-full" data-work-way-held="" style={{ height }} />;
}

function WayDrawing({
  lead,
  backlog,
  drafts,
  review,
  merged,
  shown,
  flight,
  layout,
  plan,
  words,
  onStep,
  onPlace,
}: {
  readonly lead: WayLead;
  readonly backlog: number;
  readonly drafts: number;
  readonly review: number;
  readonly merged: number | null;
  readonly shown: WayShown;
  readonly flight: WayShown["flight"];
  readonly layout: ReturnType<typeof wayLayout>;
  readonly plan: WayPlan;
  readonly words: (typeof MATE_BAR_WORDS)["way"];
  readonly onStep: ((step: WayStep) => void) | undefined;
  readonly onPlace: ((place: WayPlace) => void) | undefined;
}) {
  const { height, rows, trunks } = layout;
  // The step or place under the pointer or the focus: its marks and words ink.
  const [pointed, setPointed] = useState<string | undefined>(undefined);
  const point = (key: string) => (on: boolean) =>
    setPointed((was) => (on ? key : was === key ? undefined : was));
  const ring = mainRing(merged);
  const route = routesOf(plan, ring);
  const mergedName = merged === null ? "main" : `${String(merged)} merged`;
  // With no step to press it is a picture on somebody's press: nothing of it lights or answers.
  const picture = onStep === undefined;
  const lit = (step: WayStep) => (picture ? undefined : shown.step === step);
  const press = (step: WayStep) => (onStep === undefined ? undefined : () => onStep(step));
  const toPlace = plan.place - PLACE_R;
  // Drafts and PRs share the room between them: their grounds never meet on a phone.
  const workRoom = Math.min(STEP_ROOM, Math.floor((plan.review - plan.drafts - 4) / 2));
  const fork = 0.6 * (plan.drafts - plan.lead);
  return (
    <div className="relative mx-auto h-full" style={{ width: plan.extent }}>
      <svg
        aria-hidden="true"
        className="block"
        height={height}
        viewBox={`0 0 ${String(plan.extent)} ${String(height)}`}
        width={plan.extent}
      >
        <g
          className="fill-none stroke-(--way-line)"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1"
        >
          {/* main, from the lead to its count. */}
          <path
            d={`M${String(plan.lead + 13)} ${String(WAY.main)}H${String(plan.merged - ring)}`}
          />
          {/* The Backlog's tasks come to the lead, not on main yet. */}
          <path
            d={`M${String(plan.backlog + R)} ${String(WAY.main)}H${String(plan.lead - 13)}`}
            strokeDasharray="4 5"
          />
          {/* Each branch's trunk, down from its first place to its last. */}
          {trunks.map((trunk) => (
            <path
              d={`M${String(plan.trunk)} ${String(trunk.from)}V${String(trunk.to - 8)}`}
              key={trunk.from}
            />
          ))}
          {/* Production awaiting a release hangs by a dashed way: what main holds is not there yet. */}
          {rows.map((row) =>
            row.first ? (
              <path
                d={`M${String(row.tag === undefined ? plan.merged + ring : plan.trunk - 4)} ${String(row.y)}H${String(toPlace)}`}
                key={row.place.id}
                strokeDasharray={row.awaitsRelease ? "4 5" : undefined}
              />
            ) : (
              <path
                d={`M${String(plan.trunk)} ${String(row.awaitsRelease ? row.joins : row.y - 8)}V${String(row.y - 8)}Q${String(plan.trunk)} ${String(row.y)} ${String(plan.trunk + 8)} ${String(row.y)}H${String(toPlace)}`}
                key={row.place.id}
                strokeDasharray={row.awaitsRelease ? "4 5" : undefined}
              />
            ),
          )}
          {/* The lead forks its work off main up into Drafts, as PRs come back down into it. */}
          <path
            d={`M${String(plan.lead + 13)} ${String(WAY.main)}C${String(plan.lead + fork)} ${String(WAY.main)} ${String(plan.drafts - fork)} ${String(WAY.work)} ${String(plan.drafts - R)} ${String(WAY.work)}`}
            strokeDasharray="4 5"
          />
          <path
            d={`M${String(plan.drafts + R)} ${String(WAY.work)}H${String(plan.review - R)}`}
            strokeDasharray="4 5"
          />
          <path d={route.merge.line} />
        </g>
        {ROUTES.map((each) => (
          <LitRoute key={each} of={route[each]} route={each} shown={shown} />
        ))}
        <CountStep
          bump={false}
          count={backlog}
          lit={lit("queued")}
          pointed={pointed === "queued"}
          x={plan.backlog}
          y={WAY.main}
        />
        <CountStep
          bump={false}
          count={drafts}
          lit={lit("progress")}
          pointed={pointed === "progress"}
          x={plan.drafts}
          y={WAY.work}
        />
        <CountStep
          bump={flight?.route === "accept"}
          count={review}
          key={flight?.route === "accept" ? `review-${String(flight.id)}` : "review"}
          lit={lit("review")}
          pointed={pointed === "review"}
          x={plan.review}
          y={WAY.work}
        />
        <CountStep
          bump={flight?.route === "merge"}
          count={merged}
          key={flight?.route === "merge" ? `main-${String(flight.id)}` : "main"}
          lit={lit("merged")}
          pointed={pointed === "merged"}
          x={plan.merged}
          y={WAY.main}
        />
        {rows.map((row) => (
          <g key={row.place.id}>
            {row.tag === undefined ? null : (
              <BranchTag end={plan.trunk - 4} name={row.tag} y={row.y} />
            )}
            <PlaceRow
              lit={
                (row.place.kind === "production" && shown.step === "live") ||
                pointed === `place:${row.place.id}`
              }
              place={row.place}
              plan={plan}
              y={row.y}
            />
          </g>
        ))}
        {flight === undefined ? null : (
          <circle
            className={cn(
              "fill-foreground opacity-0 motion-reduce:hidden",
              flight.fromHalf ? "animate-way-token-finish" : "animate-way-token",
            )}
            key={`token-${String(flight.id)}`}
            r="5"
            style={along(route[flight.route])}
          />
        )}
        <text
          className={cn(LABEL, shown.step === "queued" || pointed === "queued" ? INK : QUIET)}
          textAnchor="middle"
          x={plan.backlog}
          y={WAY.names}
        >
          {LANE_WORDS[0]}
        </text>
        <text
          className={cn(LABEL, shown.step === "progress" || pointed === "progress" ? INK : QUIET)}
          textAnchor="middle"
          x={plan.drafts}
          y={WAY.work - 21}
        >
          {LANE_WORDS[1]}
        </text>
        <text
          className={cn(LABEL, shown.step === "review" || pointed === "review" ? INK : QUIET)}
          textAnchor="middle"
          x={plan.review}
          y={WAY.work - 21}
        >
          {words.readyName}
        </text>
        <BranchName
          lit={shown.step === "merged" || pointed === "merged"}
          name="main"
          x={plan.merged}
          y={WAY.names}
        />
      </svg>
      {shown.pending === undefined ? null : (
        <span
          aria-hidden="true"
          className={cn(
            "absolute flex -translate-1/2",
            shown.pending.settled ? undefined : "animate-way-wait",
          )}
          style={{ left: route[shown.pending.route].x, top: route[shown.pending.route].y }}
        >
          <Spinner size="lg" />
        </span>
      )}
      {picture ? (
        <span
          aria-hidden="true"
          className="absolute flex -translate-1/2"
          style={{ left: plan.lead, top: WAY.main }}
        >
          {lead.face}
        </span>
      ) : (
        <ol className="absolute inset-0 m-0 list-none p-0">
          <WayStepPlace
            box={[
              plan.backlog - STEP_ROOM,
              WAY.main - R - PAD,
              2 * STEP_ROOM,
              WAY.names - WAY.main + R + 2 * PAD + 4,
            ]}
            name={`${String(backlog)} ${LANE_WORDS[0]}`}
            onPoint={point("queued")}
            onPress={press("queued")}
            said={words.backlog}
            side="top"
          />
          <WayStepPlace
            box={[plan.lead - 16, WAY.main - 16, 32, 32]}
            name={lead.name}
            said={lead.said}
            side="top"
          >
            <span aria-hidden="true" className="absolute start-1/2 top-1/2 flex -translate-1/2">
              {lead.face}
            </span>
          </WayStepPlace>
          <WayStepPlace
            box={[plan.drafts - workRoom, WORK_TOP, 2 * workRoom, WORK_HEIGHT]}
            name={`${String(drafts)} ${LANE_WORDS[1]}`}
            onPoint={point("progress")}
            onPress={press("progress")}
            said={words.drafts}
            side="bottom"
          />
          <WayStepPlace
            box={[plan.review - workRoom, WORK_TOP, 2 * workRoom, WORK_HEIGHT]}
            name={`${String(review)} ${words.readyName}`}
            onPoint={point("review")}
            onPress={press("review")}
            said={words.ready}
            side="bottom"
          />
          <WayStepPlace
            box={[
              plan.merged - STEP_ROOM,
              WAY.main - R - PAD,
              2 * STEP_ROOM,
              WAY.names - WAY.main + R + 2 * PAD + 4,
            ]}
            name={mergedName}
            onPoint={point("merged")}
            onPress={press("merged")}
            said={words.merged}
            side="top"
          />
          {rows.map((row) => (
            <WayStepPlace
              box={[plan.place - 14, row.y - 14, plan.extent - plan.place + 14, WAY.pitch]}
              key={row.place.id}
              onPoint={point(`place:${row.place.id}`)}
              name={
                row.place.word === undefined
                  ? row.place.name
                  : `${row.place.name}, ${row.place.word}`
              }
              onPress={
                onPlace === undefined || row.place.page === undefined
                  ? undefined
                  : () => onPlace(row.place)
              }
              said={
                row.place.kind === "production"
                  ? words.production
                  : words.stage(row.place.name, row.place.from, row.place.lacks, row.place.byHand)
              }
              side="bottom"
            />
          ))}
        </ol>
      )}
    </div>
  );
}
