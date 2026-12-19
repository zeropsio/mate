/**
 * The way every task goes, drawn as the branch it is: out of the Mate's branch up to its Drafts,
 * on to what is ready, back down into main and out to live, with how many wait at the reader's
 * two steps. It follows the list under it: the row under the pointer lights the step it stands at
 * and names its branch, the row's press draws the way it would send it, a press on its way stands
 * half way there, and one that arrived runs the rest (`tasksWay.logic.ts`).
 */
import { MATE_BAR_WORDS } from "@t3tools/client-runtime/zerops/mateBar";
import { GitBranchIcon, RocketIcon } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

import { Card } from "~/components/ui/card";
import { Spinner } from "~/components/ui/spinner";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";

import { wayNameOf, type WayRoute, type WayShown } from "./tasksWay.logic";

const WIDTH = 379;
const HEIGHT = 129;

/** A faint dotted ground, as a drawing board's, clear in the middle where the way is drawn. */
const DOTTED: CSSProperties = {
  backgroundImage:
    "radial-gradient(color-mix(in oklab, var(--foreground) 22%, transparent) 0.6px, transparent 0.9px)",
  backgroundSize: "10px 10px",
  maskImage: "radial-gradient(70% 80% at 50% 50%, transparent 15%, black 100%)",
};

/** The two ways a press sends a task: its line, and the point half way where it waits for HQ. */
const ROUTE: Readonly<
  Record<
    WayRoute,
    { readonly line: string; readonly half: number; readonly x: number; readonly y: number }
  >
> = {
  accept: { line: "M133.5 45H172.5", half: 0.577, x: 156, y: 45 },
  merge: { line: "M205.5 45H207.5C238.5 45 220 84 257.5 84", half: 0.52, x: 230.6, y: 65.6 },
};
const ROUTES = ["accept", "merge"] as const;

const along = (route: WayRoute): CSSProperties =>
  ({
    offsetPath: `path("${ROUTE[route].line}")`,
    "--way-half": `${String(ROUTE[route].half * 100)}%`,
  }) as CSSProperties;

/** Grows once as what travelled arrives in it. */
const BUMP = "origin-center animate-way-bump [transform-box:fill-box] motion-reduce:animate-none";
const LABEL = "font-mono text-caption transition-[fill] duration-150";
const INK = "fill-foreground font-semibold";
const QUIET = "fill-muted-foreground";

/** A step that counts: how many wait there, ringed while the row under the pointer stands at it. */
function CountStep({
  x,
  count,
  lit,
  bump,
}: {
  readonly x: number;
  /** `null` while the reads it counts from have not all answered: no digit stands. */
  readonly count: number | null;
  readonly lit: boolean;
  readonly bump: boolean;
}) {
  return (
    <g className={bump ? BUMP : undefined}>
      <circle
        className={cn(
          "fill-none stroke-foreground/10 transition-opacity duration-200",
          lit ? "opacity-100" : "opacity-0",
        )}
        cx={x}
        cy="45"
        r="17"
        strokeWidth="6"
      />
      <circle
        className={cn(
          "fill-popover transition-[stroke] duration-150",
          lit ? "stroke-foreground" : "stroke-(--way-line)",
        )}
        cx={x}
        cy="45"
        r="13.5"
      />
      <text
        className={cn(
          "text-caption tabular-nums transition-[fill] duration-150",
          count === 0 ? "font-medium" : "font-semibold",
          lit ? "fill-foreground" : QUIET,
        )}
        textAnchor="middle"
        x={x}
        y="49"
      >
        {count ?? ""}
      </text>
    </g>
  );
}

/** A branch's mark and its name in a tag, side by side: their widths as they are drawn. */
const MARK = 10;
const GAP = 4;
const LETTER = 6.6;

/** Where a tag's mark and name start so that the two stand in its middle together. */
function tagInside(middle: number, words: string | undefined) {
  const name = words === undefined ? 0 : words.length * LETTER;
  const start = middle - (words === undefined ? MARK : MARK + GAP + name) / 2;
  // The mark's lines start 1 inside its 12 px box.
  return { mark: start - 1, name: start + MARK + GAP, length: name };
}

/** The Mate's branch: its mark, and the number of the row under the pointer. */
function BranchTag({ number }: { readonly number: number | undefined }) {
  const words = number === undefined ? undefined : `#${String(number)}`;
  const width = Math.max(44, (words?.length ?? 0) * LETTER + MARK + GAP + 12);
  const inside = tagInside(57.5 + width / 2, words);
  return (
    <g>
      <rect
        className="fill-popover stroke-(--way-line)"
        height="20"
        rx="5.5"
        width={width}
        x="57.5"
        y="73.5"
      />
      <g
        className="transition-transform duration-200 ease-out-strong motion-reduce:transition-none"
        style={{ transform: `translateX(${String(inside.mark)}px)` }}
      >
        <GitBranchIcon className="text-muted-foreground" size={12} x={0} y={77.5} />
      </g>
      {words === undefined ? null : (
        <text
          className="animate-way-number fill-muted-foreground font-mono text-2xs motion-reduce:animate-none"
          key={words}
          textLength={inside.length}
          x={inside.name}
          y="87.5"
        >
          {words}
        </text>
      )}
    </g>
  );
}

const MAIN = tagInside(287, "main");

/** A way lit: drawn over and over under a press, its arrow ahead; half of it while one is sent. */
function LitRoute({ route, shown }: { readonly route: WayRoute; readonly shown: WayShown }) {
  const { line, half } = ROUTE[route];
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
        <>
          <circle
            className={cn(
              "fill-foreground stroke-none [offset-distance:var(--way-half)]",
              settled ? undefined : "animate-way-token-half motion-reduce:animate-none",
            )}
            r="5"
            style={along(route)}
          />
        </>
      ) : (
        <path
          className="animate-way-tip [offset-distance:100%] motion-reduce:animate-none"
          d="M-4 -4.5L.5 0L-4 4.5"
          strokeWidth="1.5"
          style={along(route)}
        />
      )}
    </g>
  );
}

/** A step's place over the drawing, where it says what it means under the pointer. */
function WayStep({
  name,
  said,
  box: [left, top, width, height],
  side,
  children,
}: {
  readonly name: string;
  readonly said: string;
  readonly box: readonly [number, number, number, number];
  readonly side: "top" | "bottom";
  readonly children?: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <li
            aria-label={`${name}. ${said}`}
            className="absolute"
            style={{
              left: `${String((left / WIDTH) * 100)}%`,
              top: `${String((top / HEIGHT) * 100)}%`,
              width: `${String((width / WIDTH) * 100)}%`,
              height: `${String((height / HEIGHT) * 100)}%`,
            }}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipPopup side={side}>{said}</TooltipPopup>
    </Tooltip>
  );
}

export function TasksWay({
  face,
  crew,
  mateName,
  atWork,
  drafts,
  ready,
  shown,
}: {
  /** The Mate's face, 20 px. */
  readonly face: ReactNode;
  /** The Mate's crews' faces, 16 px, beside its own while it has crews. */
  readonly crew?: ReactNode;
  readonly mateName: string;
  /** How many the Mate or its crew is known at work on now; `null` while not all is read. */
  readonly atWork: number | null;
  readonly drafts: number | null;
  readonly ready: number | null;
  readonly shown: WayShown;
}) {
  const words = MATE_BAR_WORDS.way;
  const { flight } = shown;
  const name = wayNameOf(mateName);
  return (
    <Card
      className="[--way-line:color-mix(in_oklab,var(--color-foreground)_22%,var(--color-popover))]"
      variant="well"
    >
      <span aria-hidden="true" className="absolute inset-0 rounded-card" style={DOTTED} />
      <div className="relative mx-auto aspect-[379/129] w-full max-w-[379px]">
        <svg aria-hidden="true" className="block size-full" viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
          <g className="fill-none stroke-(--way-line)" strokeLinecap="round" strokeLinejoin="round">
            <path d="M71.5 84H346" />
            <path d="M106.5 45H151" strokeDasharray="4 5" />
            <path d="M152 45H207.5C238.5 45 220 84 257.5 84" />
            <path d="M79.5 84V65C79.5 52 87 45 101.5 45H105.5" strokeDasharray="4 5" />
          </g>
          {ROUTES.map((route) => (
            <LitRoute key={route} route={route} shown={shown} />
          ))}
          <CountStep bump={false} count={drafts} lit={shown.step === "draft"} x={120} />
          <CountStep
            bump={flight?.route === "accept"}
            count={ready}
            key={flight?.route === "accept" ? `ready-${String(flight.id)}` : "ready"}
            lit={shown.step === "ready"}
            x={192}
          />
          <BranchTag number={shown.number} />
          {atWork === null || atWork === 0 ? null : (
            <g>
              <circle className="fill-popover stroke-(--way-line)" cx="19" cy="70" r="8" />
              <text
                className="fill-foreground text-2xs font-semibold tabular-nums"
                textAnchor="middle"
                x="19"
                y="73.5"
              >
                {atWork}
              </text>
            </g>
          )}
          <g
            className={flight?.route === "merge" ? BUMP : undefined}
            key={flight?.route === "merge" ? `main-${String(flight.id)}` : "main"}
          >
            <rect
              className="fill-popover stroke-(--way-line)"
              height="20"
              rx="5.5"
              width="52"
              x="261"
              y="73.5"
            />
            <GitBranchIcon className="text-muted-foreground" size={12} x={MAIN.mark} y={77.5} />
            <text
              className="fill-muted-foreground font-mono text-2xs"
              textLength={MAIN.length}
              x={MAIN.name}
              y="87.5"
            >
              main
            </text>
          </g>
          <circle className="fill-popover stroke-(--way-line)" cx="346" cy="84" r="11.5" />
          <RocketIcon className="text-muted-foreground" size={12} x={340} y={78} />
          {flight === undefined ? null : (
            <circle
              className={cn(
                "fill-foreground opacity-0 motion-reduce:hidden",
                flight.fromHalf ? "animate-way-token-finish" : "animate-way-token",
              )}
              key={`token-${String(flight.id)}`}
              r="5"
              style={along(flight.route)}
            />
          )}
          <text
            className={cn(LABEL, shown.step === "draft" ? INK : QUIET)}
            textAnchor="middle"
            x="120"
            y="25.5"
          >
            Drafts
          </text>
          <text
            className={cn(LABEL, shown.step === "ready" ? INK : QUIET)}
            textAnchor="middle"
            x="192"
            y="25.5"
          >
            {words.readyName}
          </text>
          <text
            className={cn(LABEL, QUIET)}
            textAnchor={name.centred ? "middle" : "start"}
            x={name.centred ? 37 : 12}
            y="111.5"
          >
            {name.words}
          </text>
          <text className={cn(LABEL, QUIET)} textAnchor="middle" x="287" y="111.5">
            Merged
          </text>
          <text className={cn(LABEL, QUIET)} textAnchor="middle" x="346" y="111.5">
            Live
          </text>
        </svg>
        {shown.pending === undefined ? null : (
          <span
            aria-hidden="true"
            className={cn(
              "absolute flex -translate-1/2",
              shown.pending.settled ? undefined : "animate-way-wait",
            )}
            style={{
              left: `${String((ROUTE[shown.pending.route].x / WIDTH) * 100)}%`,
              top: `${String((ROUTE[shown.pending.route].y / HEIGHT) * 100)}%`,
            }}
          >
            <Spinner size="lg" />
          </span>
        )}
        <ol className="absolute inset-0 m-0 list-none p-0">
          <WayStep
            box={[17, 68, 40, 50]}
            name={
              atWork === null || atWork === 0 ? mateName : `${mateName}, ${String(atWork)} at work`
            }
            said={
              atWork === null || atWork === 0
                ? words.works(mateName)
                : words.atWork(mateName, atWork)
            }
            side="top"
          >
            <span aria-hidden="true" className="absolute start-1/2 top-[32%] flex -translate-1/2">
              {face}
            </span>
            {crew === undefined || crew === null ? null : (
              <span
                aria-hidden="true"
                className="absolute end-full top-[32%] flex -translate-y-1/2"
              >
                {crew}
              </span>
            )}
          </WayStep>
          <WayStep
            box={[98, 10, 44, 58]}
            name={drafts === null ? "Drafts" : `${String(drafts)} Drafts`}
            said={words.drafts}
            side="bottom"
          />
          <WayStep
            box={[170, 10, 44, 58]}
            name={ready === null ? words.readyName : `${String(ready)} ${words.readyName}`}
            said={words.ready}
            side="bottom"
          />
          <WayStep box={[257, 69, 59, 49]} name="Merged" said={words.merged} side="top" />
          <WayStep box={[330, 69, 32, 49]} name="Live" said={words.live} side="top" />
        </ol>
      </div>
    </Card>
  );
}
