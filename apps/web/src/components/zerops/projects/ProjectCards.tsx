/**
 * The overview's row: Needs you first, then a card per project with work under way, each its name,
 * its Mates' faces and one line of its work from Live down to the Backlog in the Board's own marks,
 * then one card of the projects with nothing under way. The cards stand side by side in a row that
 * scrolls sideways; the row fits the window, and a card taller than it scrolls inside.
 *
 * Structural like the list it replaced: a Mate's face, the project's menu and the release's door
 * are the page's slots (`ZeropsProjectsFlowProps`).
 */
import {
  NO_PRODUCTION_OFFER,
  PRODUCTION_OUTSIDE_MATE,
  type GroupFlow,
} from "@t3tools/client-runtime/zerops";
import {
  BACKLOG_WORD,
  LANDED_WORDS,
  WORK_PHASE_WORDS,
  WORK_PRESS_WORDS,
} from "@t3tools/client-runtime/zerops/phaseWords";
import { taskWorkKey } from "@t3tools/shared/hqWork";
import { oneOrMany } from "@t3tools/shared/listWords";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { Link } from "@tanstack/react-router";
import { useAppTaskSource } from "~/zerops/useTaskSourceSettings";
import { useAccountOrgId, useProjection } from "~/zerops/ZeropsAccountData";
import { hqMatesAnswered, mateCrewLines } from "@t3tools/client-runtime/data/projections/mate";
import { mateCrewPulse, type CrewPulseLine } from "@t3tools/client-runtime/zerops/crew/crewPulse";
import { CrewPulseRow } from "../crew/CrewPulseRow";
import { Atom } from "effect/reactivity";
import { rememberOverviewCards } from "~/zerops/overviewCardCount";
import { useNeedsYouByMate } from "~/zerops/useNeedsYou";
import { useOpenReview } from "~/zerops/review";
import { usePlaceLines } from "../system/usePlaceLines";
import { placeLineView } from "../system/PlaceLine.logic";
import { watchIntersections } from "~/lib/restingIntersections";
import { fadeFillOver } from "~/lib/loadFills";
import { makeRowFill } from "./cardRowFill";
import { StopReadAgain } from "../StopReadAgain";
import { ProjectCardStandIn } from "./OverviewStandIn";
import { ComingMateFace, drawn, GroupName, matesOf } from "./flowSteps";
import {
  cardReady,
  placeLabel,
  type CardMateReading,
  type PlaceLine as PlaceLineData,
} from "./projectCard.logic";
import { stopLine } from "./projectsView.logic";
import { useReleaseOffers } from "~/zerops/useAppWork";
import { PlaceDoors } from "../place/PlaceDoors";
import { useProductionSlot } from "~/zerops/putLive";
import { productionRowsOf } from "~/zerops/putLive.logic";
import { ProductionRow } from "../ProductionRow";
import { useBoardGlance, type BoardTasks } from "../projectAutomation/ProjectAutomation";
import type { ProjectsFlowGroup, ZeropsProjectsFlowProps } from "./ZeropsProjectsFlow";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { ProjectCreditLine } from "./ProjectCreditLine";
import { Failure } from "~/components/ui/failure";
import {
  CARD_ROOM,
  CARD_ROW,
  PROJECT_CARD_W,
  QUIET_CARD_W,
  RAIL,
  ROW_CARD,
} from "./overviewLayout";
import { Card } from "~/components/ui/card";
import { Skeleton } from "~/components/ui/skeleton";
import { Spinner } from "~/components/ui/spinner";
import { StopGlyph } from "~/components/ui/stops";
import { cn } from "~/lib/utils";
import type { ActView } from "~/zerops/act";
import { Text } from "~/components/ui/text";

const cardId = (groupId: string) => `project-${groupId}`;

/** The Zerops projects a card's flow lists, whose credit its line watches: its Mates', stages' and production's. */
export const flowProjectIds = (flow: Pick<GroupFlow, "mates" | "stages" | "production">) => [
  ...flow.mates.map((mate) => mate.projectId),
  ...flow.stages.map((stage) => stage.id),
  ...("stop" in flow.production ? [flow.production.stop.id] : []),
];

/** One card's width and the gap between cards: a step of the back and forward buttons. */
const CARD_STEP = 312 + 16;

/** The row never shrinks below this, however little window is left under the page's head. */
const ROW_MIN_PX = 320;

/** Room kept under the row, for the cards' shadow and the window's edge. */
const ROW_FOOT_PX = 20;

/**
 * At most this much of what follows the row in the page (its padding, a note) is kept in sight;
 * a longer section after it (projects without Mates) is scrolled to, never squeezes the row.
 */
const BELOW_KEPT_PX = 64;

/**
 * The row the cards scroll in, which a card watches itself come into sight against: a row that
 * scrolls sideways is the only reliable root for that (the window missed cards scrolled into sight).
 */
const CardRowRoot = createContext<HTMLElement | null>(null);

/**
 * The row's first fill (`loadFills`: the overview's cards are its page's fill): the cards in sight
 * when the row is first read stand in until each has its answer — HQ's, or its own patience's end
 * — and then take their stand-ins' places in one frame, never one by one as HQ answers. After
 * that a card answers for itself: one scrolled into sight is the person's own doing. An answered
 * card says when it was first answered (`performance.now()`): one answered under the overview's
 * wait has already spent some of the row's wait.
 */
const CardRowFill = createContext<{
  readonly filled: boolean;
  readonly report: (
    groupId: string,
    state: "waiting" | "answered" | null,
    answeredAt?: number,
    /** Its answer starts the row's wait for the rest: a project's card's does; the row's own cards' do not. */
    starts?: boolean,
  ) => void;
} | null>(null);

function useCardRowFill() {
  // The row's word and the document's (`cardRowFill`), told in one pass: the page's filters come
  // in with its cards, never a frame ahead of them.
  const [fill] = useState(makeRowFill);
  const filled = useSyncExternalStore(fill.subscribe, fill.filled, fill.filled);
  const cards = useRef(new Map<string, "waiting" | "answered">());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const report = useCallback(
    (groupId: string, state: "waiting" | "answered" | null, answeredAt?: number, starts = true) => {
      if (state === null) cards.current.delete(groupId);
      else cards.current.set(groupId, state);
      const states = [...cards.current.values()];
      if (states.length > 0 && states.every((answer) => answer === "answered")) fill.fill();
      // One slow answer does not hold the others long: they fill, and it fades in alone. The wait
      // counts from a project card's first answer, which may have come before it came into sight;
      // Needs you and the quiet projects answer at once, and never fill the row over grey cards.
      else if (state === "answered" && starts) {
        const spent = answeredAt === undefined ? 0 : performance.now() - answeredAt;
        timer.current ??= setTimeout(fill.fill, Math.max(0, CARD_ROW_WAITS_MS - spent));
      }
    },
    [fill],
  );
  useEffect(() => () => clearTimeout(timer.current), []);
  return useMemo(() => ({ filled, report }), [filled, report]);
}

/** How long the row's first cards, some answered, wait for the rest before they fill without them. */
const CARD_ROW_WAITS_MS = 300;

/** The nearest ancestor that scrolls down: the page's own scroll, or a panel's. */
function scrollingParent(element: HTMLElement): HTMLElement | null {
  for (let at = element.parentElement; at !== null; at = at.parentElement) {
    const overflow = getComputedStyle(at).overflowY;
    if (overflow === "auto" || overflow === "scroll") return at;
  }
  return null;
}

/**
 * The row of cards: one width each, side by side; past the window's edge the row scrolls sideways
 * under a fade, with a round back and forward button on the side there is more. The row is as tall
 * as the window leaves under the page's head, so reading a card never scrolls the page; a card
 * taller than the row scrolls inside (`CardBody`).
 */
export function CardRow({
  children,
  contentsKey,
}: {
  readonly children: ReactNode;
  readonly contentsKey: string;
}) {
  const row = useRef<HTMLDivElement>(null);
  const rowFill = useCardRowFill();
  const [rowElement, setRowElement] = useState<HTMLDivElement | null>(null);
  const rowRef = useCallback((element: HTMLDivElement | null) => {
    row.current = element;
    setRowElement(element);
  }, []);
  const [edges, setEdges] = useState({ left: false, right: false });
  const measure = useCallback(() => {
    const element = row.current;
    if (element === null) return;
    const max = element.scrollWidth - element.clientWidth;
    const next = { left: element.scrollLeft > 2, right: element.scrollLeft < max - 2 };
    setEdges((current) =>
      current.left === next.left && current.right === next.right ? current : next,
    );
  }, []);
  // The row's height: what the scroll's visible height leaves under the row's top, measured in the
  // scroll's own content so scrolling does not move it.
  const fit = useCallback(() => {
    const element = row.current;
    if (element === null) return;
    const scroller = scrollingParent(element);
    const viewTop = scroller === null ? 0 : scroller.getBoundingClientRect().top;
    const scrolled = scroller === null ? window.scrollY : scroller.scrollTop;
    const top = element.getBoundingClientRect().top - viewTop + scrolled;
    const visible = scroller === null ? window.innerHeight : scroller.clientHeight;
    const content =
      scroller === null ? document.documentElement.scrollHeight : scroller.scrollHeight;
    const below = Math.min(BELOW_KEPT_PX, Math.max(0, content - (top + element.offsetHeight)));
    const height = Math.max(ROW_MIN_PX, Math.floor(visible - top - Math.max(below, ROW_FOOT_PX)));
    element.style.setProperty("--card-row-height", `${String(height)}px`);
  }, []);
  useLayoutEffect(() => {
    const element = row.current;
    if (element === null) return;
    // Read where the browser lays the page out anyway: an observer's first notice comes after the
    // frame's layout and before its paint. Read here in the commit, every pass that drew cards
    // forced a layout of its own, one per answer while a page's reads arrive.
    let observer: ResizeObserver | null = null;
    let first = true;
    const settle = () => {
      if (first) {
        first = false;
        // A different set starts at its first card; scroll snap must not retain a filtered card.
        element.scrollLeft = 0;
        const scroller = scrollingParent(element);
        if (scroller !== null) observer?.observe(scroller);
      }
      measure();
      fit();
    };
    if (typeof ResizeObserver === "undefined") settle();
    else observer = new ResizeObserver(settle);
    observer?.observe(element);
    if (element.parentElement !== null) observer?.observe(element.parentElement);
    window.addEventListener("resize", fit);
    element.addEventListener("scroll", measure, { passive: true });
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", fit);
      element.removeEventListener("scroll", measure);
    };
  }, [measure, fit, contentsKey]);
  // One press moves a whole screen of cards; the row's snap lands it on a card's start.
  const step = (direction: -1 | 1) => {
    const element = row.current;
    if (element === null) return;
    const reduced = prefersReducedMotion();
    element.scrollBy({
      left: direction * Math.max(CARD_STEP, element.clientWidth - 2 * CARD_STEP_GAP_PX),
      behavior: reduced ? "auto" : "smooth",
    });
  };
  return (
    <div
      className={RAIL}
      data-can-left={edges.left ? "true" : undefined}
      data-can-right={edges.right ? "true" : undefined}
    >
      <div
        aria-label="Projects"
        className={CARD_ROW}
        data-zerops-surface="project-cards"
        onKeyDown={stepCards}
        ref={rowRef}
        role="list"
      >
        <CardRowRoot value={rowElement}>
          <CardRowFill value={rowFill}>{children}</CardRowFill>
        </CardRowRoot>
      </div>
      {/* At the page's top end, on the title's line, while the row is wider than the window. */}
      <span className={NAV}>
        <Button
          aria-label="Back"
          disabled={!edges.left}
          onClick={() => step(-1)}
          size="icon-md"
          tabIndex={-1}
          variant="ghost-muted"
        >
          <ChevronLeftIcon aria-hidden="true" />
        </Button>
        <Button
          aria-label="More projects"
          disabled={!edges.right}
          onClick={() => step(1)}
          size="icon-md"
          tabIndex={-1}
          variant="ghost-muted"
        >
          <ChevronRightIcon aria-hidden="true" />
        </Button>
      </span>
    </div>
  );
}

/** The controls a card's keys reach first: its name, its rows' presses. */
const FOCUSABLE = "a[href], button:not([disabled]), input, [tabindex]:not([tabindex='-1'])";

/**
 * ← and → from inside a card, anywhere but a field being typed in: the focus goes to the next or
 * the previous card's first control, and the row brings that card into sight.
 */
function stepCards(event: React.KeyboardEvent<HTMLElement>) {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  if (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
  const row = event.currentTarget;
  const card = [...row.children].find((child) => child.contains(target));
  if (card === undefined) return;
  let next = event.key === "ArrowRight" ? card.nextElementSibling : card.previousElementSibling;
  while (next !== null && next.querySelector(FOCUSABLE) === null)
    next = event.key === "ArrowRight" ? next.nextElementSibling : next.previousElementSibling;
  const control = next?.querySelector<HTMLElement>(FOCUSABLE);
  if (control === undefined || control === null || !(next instanceof HTMLElement)) return;
  event.preventDefault();
  control.focus({ preventScroll: true });
  next.scrollIntoView({
    block: "nearest",
    inline: "start",
    behavior: prefersReducedMotion() ? "auto" : "smooth",
  });
}

/** The gap kept on each side of the row when a press moves it a screen. */
const CARD_STEP_GAP_PX = 24;

/**
 * The row's back and forward presses, on the page title's line at its end: there while the row is
 * wider than its window, each held where there is no more; a finger swipes instead.
 */
const NAV =
  "pointer-events-none absolute -top-20 right-3 z-2 flex gap-0.5 opacity-0 transition-opacity duration-150 ease-out-strong group-data-can-left/rail:pointer-events-auto group-data-can-left/rail:opacity-100 group-data-can-right/rail:pointer-events-auto group-data-can-right/rail:opacity-100 pointer-coarse:hidden max-sm:hidden sm:right-5";

const MATES_UNANSWERED = Atom.make(false);

/** How long a card waits for its Board before it paints what it has: HQ may not answer. */
const BOARD_PATIENCE_MS = 3_000;

/**
 * Reads the project's Board while its card is on screen or one card's width from it: its tasks are
 * read for the cards a person can see, never for the whole organization at once. The card holds no
 * application's detail: what it draws is navigation's, read for every project.
 *
 * `answered` once HQ said the Board's tasks, or why not, and its Mates' summaries (whose crews'
 * lines stand under them), or past its patience: until then the card stands in, so its Drafts,
 * Backlog and crews paint with the rest of it, once, whole (`tasks`: `null`
 * until HQ said them, and where the reader may not read the Board or the read failed). Outside an
 * account there is nothing to wait for.
 *
 * `ahead`: the card is among the first row's, which are certain to be seen: it reads its Board from
 * mount, so the read starts under the overview's wait rather than at its reveal. Read once, it stays
 * read while mounted, as a seen card does: a reorder must not release it and read again.
 */
function useBoardWhileSeen(groupId: string, ahead: boolean) {
  // The element the card stands as — its stand-in, then itself: watched whichever it is.
  const [element, ref] = useState<HTMLElement | null>(null);
  const [seen, setSeen] = useState(false);
  const [heldAhead, setHeldAhead] = useState(ahead);
  if (ahead && !heldAhead) setHeldAhead(true);
  const root = useContext(CardRowRoot);
  const [waitedOut, setWaitedOut] = useState(false);
  const [painted, setPainted] = useState(false);
  const orgId = useAccountOrgId();
  const held = seen || heldAhead;
  const board = useAppTaskSource("hqAppTasks", held ? groupId : null).read.setting;
  // Out of sight nobody waits for it: a card holds its place there, unread and not busy, until
  // seen, then stands in until it paints with its Board.
  const boardSaid =
    board.state === "known" || board.state === "failed" || board.state === "withheld";
  const matesSaid = useProjection(hqMatesAnswered, orgId, MATES_UNANSWERED);
  const answered = painted || orgId === null || waitedOut || (held && boardSaid && matesSaid);
  // Painted once, a card stays painted: letting its Board go off screen takes nothing back.
  if (answered && !painted) setPainted(true);
  useEffect(() => {
    if (answered || !seen) return;
    const timer = setTimeout(() => setWaitedOut(true), BOARD_PATIENCE_MS);
    return () => clearTimeout(timer);
  }, [answered, seen]);
  useEffect(() => {
    // Seen, it has nothing left to watch for.
    if (element === null || seen) return;
    const observer = watchIntersections(
      // A busy page gets several of its reports in one call, oldest first: the last says where it
      // stands now. Read first, a card mounted out of sight under the overview's wait stood in
      // for good once it came into sight (State Smoke, 2026-10-27).
      // Once seen, a card keeps its Board while it is on the page: scrolling it out of sight and
      // back must not drop it to its stand-in and read it again.
      (records) => {
        if (records.at(-1)?.isIntersecting === true) setSeen(true);
      },
      { root, rootMargin: `0px ${String(CARD_STEP)}px` },
    );
    if (observer === undefined) {
      setSeen(true);
      return;
    }
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [element, root, seen]);
  // When it was first answered, perhaps out of sight under the overview's wait: the row's wait
  // counts from there.
  const answeredAt = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (answered) answeredAt.current ??= performance.now();
  }, [answered]);
  // The row's first fill: in sight, it reports where it stands, and paints with its neighbours.
  const row = useContext(CardRowFill);
  const report = row?.report;
  useEffect(() => {
    if (report === undefined || !seen) return;
    report(groupId, answered ? "answered" : "waiting", answeredAt.current);
  }, [report, groupId, seen, answered]);
  useEffect(() => {
    if (report === undefined) return;
    return () => report(groupId, null);
  }, [report, groupId]);
  // Shown once, a card stays shown; until the row's first fill it stands in with its neighbours.
  const [stood, setStood] = useState(false);
  // Outside an account there is no Board to wait for, and out of sight no fill to stand with —
  // except for a first-row card, which fills with the row once it comes into sight.
  const shown =
    stood || (answered && (row === null || row.filled || orgId === null || (!seen && !heldAhead)));
  if (shown && !stood) setStood(true);
  // A card that takes its stand-in's place fades in where it stands (`fadeFillOver`).
  const stoodIn = useRef(false);
  useLayoutEffect(() => {
    if (!shown) stoodIn.current = true;
    else if (stoodIn.current && element !== null) {
      stoodIn.current = false;
      fadeFillOver(element);
    }
  }, [shown, element]);
  // `unread`: out of sight and outside the first row, nothing reads its Board yet.
  return {
    ref,
    answered: shown,
    unread: !held,
    tasks: board.state === "known" ? board.held : null,
  };
}

/** The stops whose read failed, by name and what they say, beside their one attempt. */
function StopReads<T>({ entry }: { readonly entry: ProjectsFlowGroup<T> }) {
  const { production, stages } = entry.flow;
  const stops = [...("stop" in production ? [production.stop] : []), ...stages];
  // Every stop is held here, so each keeps the demand that reads what it runs.
  return (
    <div className="contents">
      {stops.map((stop) => (
        <Text
          className="flex items-center gap-2 px-2 empty:hidden"
          variant="note"
          data-zerops-row-stop={stop.id}
          key={stop.id}
        >
          {stop.readFailed === true ? (
            <span>
              {stop.name} · {stopLine(stop).word}
            </span>
          ) : null}
          <StopReadAgain projectId={stop.id} />
        </Text>
      ))}
    </div>
  );
}

/** A Board task's stop on a card's line, by its lane: In progress is a Draft's stop. */
const STOP_LABEL = WORK_PHASE_WORDS;

/** At most this many works stand on a card's line; "N more" opens the Board. */
const CARD_WORKS = 6;

/** At most this many faces stand on a card under its name, with their names while they fit. */
const NAMED_FACES = 3;
const CARD_FACES = 6;

/**
 * A card in the row that is no project's (Needs you, the quiet projects): it fills with the row's
 * first fill (`CardRowFill`), reporting whether it has its answer, and once shown stays. Its own
 * answer never starts the row's wait for the rest: it never stands filled beside grey cards.
 */
export function useRowCardFill(key: string, answered: boolean): boolean {
  const row = useContext(CardRowFill);
  const report = row?.report;
  useEffect(() => {
    report?.(key, answered ? "answered" : "waiting", undefined, false);
  }, [report, key, answered]);
  useEffect(() => {
    if (report === undefined) return;
    return () => report(key, null);
  }, [report, key]);
  const [stood, setStood] = useState(false);
  const shown = stood || (answered && (row === null || row.filled));
  if (shown && !stood) setStood(true);
  return shown;
}

/**
 * One step of a card's line: its glyph on the rail, its words, what stands at its end. The rail
 * runs from each glyph to the next; the last step ends it.
 */
function LineStep({
  glyph,
  children,
  end,
  press,
  wide = false,
  ...data
}: {
  readonly glyph: ReactNode;
  readonly children: ReactNode;
  readonly end?: ReactNode;
  /** The whole step opens what it is (a change's sheet, the Board): under the step's words. */
  readonly press?: ReactNode;
  /** Its words take the glyph's column too (Production's own row draws its mark). */
  readonly wide?: boolean;
} & Readonly<Record<`data-${string}`, string | undefined>>) {
  return (
    <li
      className="group/step relative grid grid-cols-[16px_minmax(0,1fr)_auto] gap-x-3 py-1.5 not-last:before:absolute not-last:before:start-1.75 not-last:before:top-7.75 not-last:before:-bottom-2.25 not-last:before:w-0.5 not-last:before:rounded-full not-last:before:bg-foreground/14"
      {...data}
    >
      {press}
      {wide ? null : (
        <span className="pointer-events-none mt-1.5 grid size-4 place-items-center">{glyph}</span>
      )}
      <span className={cn("pointer-events-none min-w-0 py-1 text-body", wide && "col-span-2 py-0")}>
        {children}
      </span>
      {end === undefined || end === null ? null : (
        <span className="relative z-1 flex h-7 items-center gap-0.5">{end}</span>
      )}
    </li>
  );
}

/** A press over a whole step, its words underlined under the pointer. */
function StepPress({
  label,
  onPress,
  render,
}: {
  readonly label: string;
  readonly onPress?: (from: HTMLElement) => void;
  readonly render?: React.ReactElement;
}) {
  const className = "absolute inset-0";
  if (render !== undefined)
    return <Button aria-label={label} className={className} render={render} variant="bare" />;
  return (
    <Button
      aria-label={label}
      className={className}
      onClick={(event) => onPress?.(event.currentTarget)}
      variant="bare"
    />
  );
}

/** Words a step's press underlines under the pointer. */
const PRESSED_WORDS =
  "line-clamp-3 [text-wrap-style:pretty] decoration-current/45 underline-offset-3 group-has-[button:hover]/step:underline group-has-[a:hover]/step:underline";

/**
 * Production at the head of a card's line: Live and the version people use, its Sites door; a
 * production outside Mate; trouble in its own words; or, with none, its one slot (`ProductionRow`):
 * Put it live and its run. Live stands first on every card, at one height, so the row reads across.
 */
function LiveStep({
  groupId,
  production,
  line,
  slot,
  rows,
}: {
  readonly groupId: string;
  readonly production: GroupFlow["production"];
  readonly line: PlaceLineData | undefined;
  readonly slot: ReturnType<typeof useProductionSlot>;
  readonly rows: ReturnType<typeof productionRowsOf>;
}) {
  const run =
    rows.slot || line === undefined ? (
      <LineStep data-zerops-step="put-live" glyph={null} wide>
        <ProductionRow beside={rows.own && line !== undefined} density="card" slot={slot} />
      </LineStep>
    ) : null;
  if (!rows.own || line === undefined) return run;
  const view = placeLineView(line);
  const stop = "stop" in production ? production.stop : undefined;
  const version = (stop?.served ?? stop?.version)?.label;
  const sited =
    line.projectId !== undefined && line.git === undefined && line.nothingDeployed !== true;
  const sites =
    !sited || line.projectId === undefined ? null : (
      <PlaceDoors
        name={placeLabel(line)}
        place={{
          groupId,
          environmentId: line.projectId,
          addressable: line.dot === "running" && line.addresses.length === 0,
        }}
      />
    );
  const outside = production.kind === "outside";
  const glyph =
    line.dot === "running" && !outside ? (
      <StopGlyph label={LANDED_WORDS.live} size="md" stop={4} />
    ) : line.dot === "failed" || line.dot === "down" ? (
      <StopGlyph label={view.pill?.word ?? LANDED_WORDS.live} size="md" stop={4} tone="failed" />
    ) : line.dot === "releasing" ? (
      <Spinner aria-hidden="true" size="xs" tone="busy" />
    ) : (
      <Badge aria-label={view.title} dot hollow={line.dot === "none"} />
    );
  // Live and its version while it runs; else what production is, in its own line's words.
  const running = line.dot === "running" && !outside;
  // Outside Mate is the whole statement: nothing after it says it again.
  const words = running ? version : outside ? undefined : (view.pill?.word ?? line.words[0]);
  return (
    <>
      <LineStep data-zerops-step="live" end={sites} glyph={glyph}>
        <span className="flex min-w-0 items-baseline gap-1.5 whitespace-nowrap">
          <span className="font-medium">
            {outside ? PRODUCTION_OUTSIDE_MATE : running ? LANDED_WORDS.live : view.title}
          </span>
          {words === undefined ? null : (
            <span
              className={cn(
                "min-w-0 truncate tabular-nums",
                view.pill?.tone === "danger"
                  ? "text-status-failed-text"
                  : line.dot === "releasing"
                    ? "text-status-busy-text"
                    : "text-muted-foreground",
              )}
            >
              {words}
            </span>
          )}
        </span>
      </LineStep>
      {run}
    </>
  );
}

/**
 * What is merged and not live: how many, on the Stage that runs them where the project has one,
 * with that Stage's Sites, and the release's review where the viewer may release (an offer: quiet,
 * never counted as waiting).
 */
function ReadyStep({
  groupId,
  release,
  count,
  stage,
  stageRuns,
}: {
  readonly groupId: string;
  /** The release's review, where the viewer may release (`renderReleaseVerb`). */
  readonly release: ReactNode;
  readonly count: number;
  readonly stage: PlaceLineData | undefined;
  /** The Stage runs every change the release would carry. */
  readonly stageRuns: boolean;
}) {
  const onStage = stage?.projectId !== undefined && stageRuns;
  const sites =
    !onStage || stage?.projectId === undefined ? null : (
      <PlaceDoors name={placeLabel(stage)} place={{ groupId, environmentId: stage.projectId }} />
    );
  return (
    <LineStep
      data-zerops-step="ready"
      end={
        sites === null && !drawn(release) ? undefined : (
          <>
            {sites}
            {drawn(release) ? release : null}
          </>
        )
      }
      glyph={<StopGlyph label={WORK_PHASE_WORDS[3]} size="md" stop={3} />}
    >
      <span className="flex items-baseline gap-1.5 whitespace-nowrap">
        <span className="font-medium tabular-nums">{count}</span>
        <span>
          {onStage && stage !== undefined
            ? `on ${placeLabel(stage)}`
            : `${oneOrMany(count, "change", "changes")} ready`}
        </span>
      </span>
    </LineStep>
  );
}

/**
 * A project with work under way: its name, its menu and its Mates' faces, then one line of its
 * work from what people use down to what nobody started — Live, what is ready to release, pull
 * requests, Drafts, the Backlog — each in the Board's own mark. What waits on the viewer is the
 * Needs you card's; here its work's mark only points at it (`WaitsOnYou`).
 */
function ProjectCard<T>({
  entry,
  props,
  focused,
  ahead,
}: {
  readonly entry: ProjectsFlowGroup<T>;
  readonly props: ZeropsProjectsFlowProps<T>;
  readonly focused: boolean;
  readonly ahead: boolean;
}) {
  const { group, flow } = entry;
  const { tasks, ...board } = useBoardWhileSeen(group.groupId, ahead);
  const quiet = entry.line ?? props.heldWords?.(group.groupId);
  const places = props.cardPlaces?.(entry);
  const lines = usePlaceLines(flow, places, false);
  const production = lines.find((line) => line.kind === "production");
  const stage = lines.find((line) => line.kind === "stage");
  const notLive = flow.production.kind === "absent";
  const slot = useProductionSlot(
    group.groupId,
    props.productionOffer?.(entry) ?? NO_PRODUCTION_OFFER,
    flow.production,
  );
  const rows = productionRowsOf(slot.slot, !notLive && production !== undefined);
  const ready = useReleaseOffers().get(group.groupId) ?? cardReady(flow)?.changeCount ?? 0;
  const waitsByMate = useNeedsYouByMate();
  const openReview = useOpenReview();
  const works = flow.pullRequests
    .map(({ pull }) => pull)
    .toSorted(
      (a, b) => Number(b.acceptedVersion !== undefined) - Number(a.acceptedVersion !== undefined),
    );
  const shown = works.slice(0, CARD_WORKS);
  const many = flow.mates.length > 1;
  if (!board.answered)
    return (
      <ProjectCardStandIn
        id={cardId(group.groupId)}
        label={group.name}
        ref={board.ref}
        unread={board.unread}
      />
    );
  return (
    <article
      aria-label={group.name}
      className={cn(ROW_CARD, PROJECT_CARD_W, focused && "motion-safe:animate-card-ring")}
      data-zerops-group={group.groupId}
      id={cardId(group.groupId)}
      ref={board.ref}
      role="listitem"
    >
      <Card className="min-h-0 w-full" variant="sheet">
        <div className={CARD_ROOM}>
          <header className="px-1.5">
            <div className="flex h-7 min-w-0 items-center gap-2">
              <h2 className="min-w-0 text-title leading-7 font-semibold tracking-tight">
                {/* The name opens the project's page; its page's code is fetched as the pointer nears. */}
                <Link
                  className="inline-flex max-w-full rounded-control underline decoration-transparent decoration-1 underline-offset-4 outline-none transition-[text-decoration-color] duration-150 ease-out-strong hover:decoration-current/45 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                  params={{ groupId: group.groupId }}
                  preload="intent"
                  to="/group/$groupId/settings"
                >
                  <GroupName entry={entry} />
                </Link>
              </h2>
              <span className="-me-1.5 ms-auto flex flex-none text-muted-foreground">
                {props.renderGroupMenu(entry)}
              </span>
            </div>
            {quiet === undefined ? null : (
              <Text
                className="mt-px block max-w-full"
                render={<p />}
                truncate
                variant="description"
              >
                {quiet}
              </Text>
            )}
            <ProjectCreditLine projectIds={flowProjectIds(entry.flow)} />
            {flow.mates.length === 0 ? null : (
              <div
                className={cn(
                  "mt-2 mb-3 flex h-7 items-center overflow-hidden",
                  flow.mates.length <= NAMED_FACES ? "gap-x-3.5" : "gap-x-1.5",
                )}
                data-zerops-surface="card-faces"
              >
                <MateFaces
                  entry={entry}
                  most={CARD_FACES}
                  named={flow.mates.length <= NAMED_FACES}
                  pressed
                  props={props}
                  size={24}
                />
              </div>
            )}
            {/* Each Mate's crews, one line a Mate, under the faces: who of them works and how far. */}
            {flow.mates.map((mate) =>
              mate.coming === undefined ? (
                <CardCrewLine
                  key={mate.projectId}
                  name={mate.name}
                  named={flow.mates.length > 1}
                  projectId={mate.projectId}
                />
              ) : null,
            )}
          </header>
          <CardBody>
            <ol className="px-1.5" data-zerops-surface="card-line">
              <LiveStep
                groupId={group.groupId}
                line={production}
                production={flow.production}
                rows={rows}
                slot={slot}
              />
              {ready > 0 ? (
                <ReadyStep
                  count={ready}
                  groupId={group.groupId}
                  release={props.renderReleaseVerb?.(entry)}
                  stage={stage}
                  stageRuns={places?.releaseOnStage === true}
                />
              ) : null}
              {shown.map((pull) => {
                const accepted = pull.acceptedVersion !== undefined;
                const mate = entry.mates.get(pull.mateProjectId);
                const waits =
                  waitsByMate[pull.mateProjectId]?.changes.includes(pull.number) === true;
                return (
                  <LineStep
                    data-zerops-work={String(pull.number)}
                    end={many && mate !== undefined ? props.renderMateFace(mate, 20) : undefined}
                    glyph={
                      <StopGlyph
                        label={STOP_LABEL[accepted ? 2 : 1]}
                        size="md"
                        stop={accepted ? 2 : 1}
                        waits={waits}
                      />
                    }
                    key={pull.number}
                    press={
                      <StepPress
                        label={`${pull.title} #${String(pull.number)}`}
                        onPress={(from) =>
                          openReview(
                            { kind: "change", groupId: group.groupId, number: pull.number },
                            { from },
                          )
                        }
                      />
                    }
                  >
                    <span className={PRESSED_WORDS}>
                      {pull.title}
                      <span className="text-muted-foreground tabular-nums">{` #${String(pull.number)}`}</span>
                    </span>
                  </LineStep>
                );
              })}
              {works.length > shown.length ? (
                <BoardStep
                  glyph={<StopGlyph label={STOP_LABEL[1]} size="md" stop={1} />}
                  groupId={group.groupId}
                  words={`${String(works.length - shown.length)} more`}
                />
              ) : null}
              {tasks === null ? null : (
                <BoardSteps groupId={group.groupId} pulls={works} tasks={tasks} />
              )}
            </ol>
            <StopReads entry={entry} />
          </CardBody>
        </div>
      </Card>
    </article>
  );
}

const NO_CREW_LINES = Atom.make<ReadonlyArray<CrewPulseLine>>([]);

/**
 * A Mate's crews on its project's card, as their one line (`mateCrewPulse` over `mateCrewLines`,
 * drawn by `CrewPulseRow`): who works, in words, the pieces done of planned and for how long. A Mate
 * with no crew pulse draws nothing; one at work in its own conversation shows it by its face. It
 * comes with the card, whose first fill waits for HQ's Mates (`useBoardWhileSeen`); a crew that
 * starts later opens its line where it stands, never pushing the card's width.
 */
function CardCrewLine({
  projectId,
  name,
  named,
}: {
  readonly projectId: string;
  readonly name: string;
  /** The project has several Mates: the line says whose crews it is. */
  readonly named: boolean;
}) {
  const orgId = useAccountOrgId();
  const lines = useProjection(
    mateCrewLines,
    orgId === null ? null : { orgId, projectId },
    NO_CREW_LINES,
  );
  const line = mateCrewPulse(lines);
  if (line === null) return null;
  return (
    <div
      className="grid min-w-0 grid-rows-[1fr] motion-safe:transition-[grid-template-rows,opacity] motion-safe:duration-200 motion-safe:ease-out-strong motion-safe:starting:grid-rows-[0fr] motion-safe:starting:opacity-0"
      data-zerops-surface="card-mate-crew"
    >
      <div className="flex min-h-0 min-w-0 items-center gap-2 overflow-hidden pb-3">
        {named ? (
          <Text className="shrink-0" render={<span />} variant="meta">
            {name}
          </Text>
        ) : null}
        <CrewPulseRow line={line} named={lines.length > 1} />
      </div>
    </div>
  );
}

/** A step that opens the project's Board: "N more", "N in the Backlog". */
function BoardStep({
  groupId,
  glyph,
  words,
}: {
  readonly groupId: string;
  readonly glyph: ReactNode;
  readonly words: string;
}) {
  return (
    <LineStep
      data-zerops-step="board"
      glyph={glyph}
      press={
        <StepPress
          label={words}
          render={<Link params={{ groupId }} to="/group/$groupId/board" />}
        />
      }
    >
      <span className={cn(PRESSED_WORDS, "text-muted-foreground")}>{words}</span>
    </LineStep>
  );
}

/**
 * What the Board adds to a card's line once read: a task taken and at work with no Draft yet, and
 * how many tasks wait in the Backlog.
 */
function BoardSteps({
  groupId,
  tasks,
  pulls,
}: {
  readonly groupId: string;
  readonly tasks: BoardTasks;
  readonly pulls: ReadonlyArray<{ readonly number: number }>;
}) {
  const glance = useBoardGlance(groupId, tasks);
  const numbers = new Set(pulls.map((pull) => pull.number));
  const taken = glance.progress.filter(
    (row) => row.change?.work === undefined || !numbers.has(row.change.work.number),
  );
  const backlog = glance.queued.length;
  return (
    <>
      {taken.slice(0, 2).map((row) => (
        <LineStep
          data-zerops-task={row.id}
          glyph={<StopGlyph label={STOP_LABEL[1]} size="md" stop={1} />}
          key={row.id}
          press={
            <StepPress
              label={row.title}
              render={
                <Link
                  params={{ groupId }}
                  search={{ work: taskWorkKey(row.id) }}
                  to="/group/$groupId/board"
                />
              }
            />
          }
        >
          <span className={PRESSED_WORDS}>{row.title}</span>
        </LineStep>
      ))}
      {backlog === 0 ? null : (
        <BoardStep
          glyph={<StopGlyph label={STOP_LABEL[0]} size="md" stop={0} />}
          groupId={groupId}
          words={`${String(backlog)} in the ${BACKLOG_WORD}`}
        />
      )}
    </>
  );
}

/** A face on a card, its name beside it while there is room: the menu's ink, the page's under the pointer. */
const FACE =
  "flex min-w-0 flex-none items-center gap-2 text-muted-foreground transition-colors duration-150 ease-out-strong";

/**
 * A project's Mates as faces, each opening its conversation where it is `pressed`; a face says who
 * works, who waits and who sleeps. A few Mates carry their names where `named`; more stand as
 * faces, `most` of them, the rest counted.
 */
function MateFaces<T>({
  entry,
  props,
  size,
  most,
  named = false,
  pressed = false,
}: {
  readonly entry: ProjectsFlowGroup<T>;
  readonly props: ZeropsProjectsFlowProps<T>;
  readonly size: 20 | 24;
  readonly most: number;
  readonly named?: boolean;
  readonly pressed?: boolean;
}) {
  const mates = matesOf(entry);
  const shown = mates.slice(0, most);
  return (
    <>
      {shown.map((mate) => {
        const face =
          mate.kind === "coming" ? (
            <ComingMateFace coming={mate.coming} size={size} />
          ) : (
            props.renderMateFace(mate.item, size)
          );
        const open = pressed && mate.kind === "listed" ? props.openMate(mate.item) : undefined;
        const body = (
          <>
            {face}
            {named ? <span className="truncate">{mate.mate.name}</span> : null}
          </>
        );
        return open === undefined ? (
          <span className={FACE} key={mate.mate.projectId}>
            {body}
          </span>
        ) : (
          <Button
            aria-label={named ? undefined : mate.mate.name}
            className="group/face"
            key={mate.mate.projectId}
            onClick={open}
            variant="bare"
          >
            <span className={cn(FACE, "group-hover/face:text-foreground")}>{body}</span>
          </Button>
        );
      })}
      {mates.length > shown.length ? (
        <Text render={<span />} variant="meta">{`+${String(mates.length - shown.length)}`}</Text>
      ) : null}
    </>
  );
}

/**
 * The projects with nothing under way, in one card at the row's end: a line each, its live mark,
 * name and version and its Mates' faces, opening its page. A project's own card comes back the
 * moment work starts in it.
 */
function QuietCard<T>({
  groups,
  props,
}: {
  readonly groups: ReadonlyArray<ProjectsFlowGroup<T>>;
  readonly props: ZeropsProjectsFlowProps<T>;
}) {
  const shown = useRowCardFill("quiet", true);
  if (groups.length === 0) return null;
  return (
    <section
      aria-label={QUIET_WORDS}
      className={cn(ROW_CARD, QUIET_CARD_W)}
      data-zerops-surface="quiet-projects"
      role="listitem"
    >
      <Card className="min-h-0 w-full" variant="sheet">
        <div className="flex min-h-0 w-full flex-col pt-4.5 pb-2.5">
          <h2 className="flex h-7 flex-none items-center gap-2 px-4.5 text-title leading-7 font-semibold tracking-tight">
            {QUIET_WORDS}
            <span className="font-normal text-muted-foreground tabular-nums">{groups.length}</span>
          </h2>
          <CardBody>
            {/* It fills with the row's project cards, never ahead of them (`useRowCardFill`). */}
            <ul className="grid px-1.5 pt-1.5" ref={shown ? fadeFillOver : undefined}>
              {groups.map((entry) =>
                shown ? (
                  <QuietLine entry={entry} key={entry.group.groupId} props={props} />
                ) : (
                  <li
                    aria-hidden="true"
                    className="flex h-10 items-center gap-2.5 px-3"
                    key={entry.group.groupId}
                  >
                    <Skeleton className="size-3" shape="pill" />
                    <Skeleton className="h-3 w-2/5" />
                  </li>
                ),
              )}
            </ul>
          </CardBody>
        </div>
      </Card>
    </section>
  );
}

const QUIET_WORDS = "Nothing under way";

function QuietLine<T>({
  entry,
  props,
}: {
  readonly entry: ProjectsFlowGroup<T>;
  readonly props: ZeropsProjectsFlowProps<T>;
}) {
  const { group, flow } = entry;
  const stop = "stop" in flow.production ? flow.production.stop : undefined;
  const version = (stop?.served ?? stop?.version)?.label;
  const live = version !== undefined && flow.production.kind === "live";
  return (
    <li data-zerops-group={group.groupId} id={cardId(group.groupId)}>
      <Link
        className="grid h-10 grid-cols-[16px_minmax(0,1fr)_auto] items-center gap-x-2.5 rounded-control px-3 outline-none transition-colors duration-150 ease-out-strong hover:bg-item-hover focus-visible:ring-2 focus-visible:ring-ring"
        params={{ groupId: group.groupId }}
        preload="intent"
        to="/group/$groupId/settings"
      >
        <span className="grid size-4 place-items-center">
          {live ? (
            <StopGlyph label={LANDED_WORDS.live} size="md" stop={4} />
          ) : (
            <Badge
              aria-label={flow.production.kind === "absent" ? "Not live yet" : group.name}
              dot
              hollow={flow.production.kind === "absent"}
            />
          )}
        </span>
        <span className="flex min-w-0 items-baseline gap-2">
          <GroupName className="font-medium" entry={entry} />
          {version === undefined ? null : (
            <Text className="flex-none" render={<span />} variant="meta">
              {version}
            </Text>
          )}
        </span>
        <span className="flex items-center gap-1">
          <MateFaces entry={entry} most={3} props={props} size={20} />
        </span>
      </Link>
    </li>
  );
}

/**
 * What a card holds under its name and places. It scrolls inside the card once the card meets the
 * row's height, its bottom edge fading while more lies below (`data-more`) so a cut row reads as
 * one that continues.
 */
export function CardBody({ children }: { readonly children: ReactNode }) {
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = body.current;
    if (element === null) return;
    const mark = () => {
      const more = element.scrollTop + element.clientHeight < element.scrollHeight - 1;
      if (more) element.dataset.more = "";
      else delete element.dataset.more;
    };
    // Marked on the observer's first notice, after the frame's own layout (`CardRow`): marked
    // here, each card mounted forced a layout, and its mark invalidated the next card's.
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(mark);
    if (observer === null) mark();
    observer?.observe(element);
    for (const child of element.children) observer?.observe(child);
    element.addEventListener("scroll", mark, { passive: true });
    return () => {
      observer?.disconnect();
      element.removeEventListener("scroll", mark);
    };
  }, []);
  return (
    <div
      className="flex min-h-0 flex-col overflow-y-auto overscroll-y-contain [scrollbar-width:thin] data-more:[mask-image:linear-gradient(to_bottom,var(--color-black)_calc(100%-28px),transparent)]"
      ref={body}
    >
      {children}
    </div>
  );
}

/**
 * The overview's row: what waits on the viewer first (`first`), then a card per project with
 * work under way (`ZeropsProjectsFlowProps.underWay`), then one card of the projects with nothing
 * under way, all in the menu's order. `focusGroup` (`?group=`) scrolls its card into view and
 * pulses it, once when it is first there, and again while cards before it arrive — until the
 * person scrolls or types for themselves.
 */
export function ProjectCards<T>({
  groups,
  props,
  focusGroup,
  first,
  after,
}: {
  readonly groups: ReadonlyArray<ProjectsFlowGroup<T>>;
  readonly props: ZeropsProjectsFlowProps<T>;
  readonly focusGroup: string | undefined;
  /** The Needs you card, the row's first. */
  readonly first?: ReactNode;
  /** What stands after the cards in the row: the way to a new project. */
  readonly after?: ReactNode;
}) {
  const busy = groups.filter((entry) => entry.flow.mates.length > 0 && props.underWay(entry));
  const quiet = groups.filter((entry) => !busy.includes(entry));
  const shown = groups.some((entry) => entry.group.groupId === focusGroup);
  const orderKey = groups.map((entry) => entry.group.groupId).join(",");
  const scrolledTo = useRef<string | undefined>(undefined);
  const following = useRef(true);
  const [pulsed, setPulsed] = useState<string | undefined>(undefined);
  // How many cards the first row shows, read once: they read their Board from mount.
  const [aheadCount] = useState(() => Math.ceil(window.innerWidth / CARD_STEP));
  useEffect(() => {
    if (focusGroup === undefined) return;
    following.current = true;
    const stop = () => {
      following.current = false;
    };
    const intents = ["wheel", "touchmove", "keydown", "pointerdown"] as const;
    for (const intent of intents) window.addEventListener(intent, stop, { passive: true });
    return () => {
      for (const intent of intents) window.removeEventListener(intent, stop);
    };
  }, [focusGroup]);
  useEffect(() => {
    if (!shown || focusGroup === undefined || orderKey.length === 0) return;
    if (scrolledTo.current !== focusGroup) {
      scrolledTo.current = focusGroup;
      setPulsed(focusGroup);
    } else if (!following.current) return;
    document
      .getElementById(cardId(focusGroup))
      ?.scrollIntoView({ block: "nearest", inline: "start" });
  }, [focusGroup, shown, orderKey]);
  // What the next load's stand-in draws (`OverviewCardsStandIn`): the row's cards.
  const cards = busy.length + (quiet.length > 0 ? 1 : 0);
  useEffect(() => {
    rememberOverviewCards(cards);
  }, [cards]);
  if (groups.length === 0 && first === undefined) return null;
  return (
    <CardRow contentsKey={orderKey}>
      {first}
      {busy.map((entry, index) => (
        <ProjectCard
          ahead={index < aheadCount}
          entry={entry}
          focused={pulsed === entry.group.groupId}
          key={entry.group.groupId}
          props={props}
        />
      ))}
      <QuietCard groups={quiet} props={props} />
      {after}
    </CardRow>
  );
}

const NO_CHOICES: ReadonlyArray<CardMateChoice> = [];

/** A choice a lifted Mate offers in place: a question's option, an approval's decision. */
interface CardMateChoice {
  readonly label: string;
  readonly primary: boolean;
  readonly onPick: () => void;
}

/**
 * A lifted Mate's buttons: a plan's Accept and Ask <Mate> to change it, a question's options and
 * Answer…, a failure's Ask <Mate> to fix it. Ask <Mate> to change it and Answer…
 * open a reply in the card; Escape gives the buttons back. What its conversation answers in
 * place (`useMateWrite`) is one act (`act`): the pressed button says its working word, every press holds while it
 * is under way, and its wait and failure are said under them.
 */
export function CardMateLiftActions({
  name,
  lift,
  onApprove,
  onReply,
  onFix,
  choices = NO_CHOICES,
  allowText = true,
  act,
  pressed = null,
  error,
}: {
  readonly name: string;
  readonly lift: NonNullable<CardMateReading["lift"]>;
  /** Approves the plan in place; `undefined` while its plan is still being read. */
  readonly onApprove: (() => void) | undefined;
  readonly onReply: (text: string) => void;
  readonly onFix: () => void;
  /** A question's options, an approval's choices. */
  readonly choices?: ReadonlyArray<CardMateChoice>;
  /** Whether it takes an answer in words. */
  readonly allowText?: boolean;
  /** The act its presses send, where it answers in place. */
  readonly act?: ActView;
  /** Which press sent the act under way (`approve`, `reply`, a choice's label). */
  readonly pressed?: string | null;
  readonly error?: string | undefined;
}) {
  const [replying, setReplying] = useState(false);
  const [text, setText] = useState("");
  const label = lift.kind === "plan" ? `Tell ${name} what to change` : `Answer ${name}`;
  const busy = act?.busy === true;
  /** A press's words: the act's working word on the press that sent it. */
  const wordOf = (which: string, words: string) =>
    busy && pressed === which ? (
      <span className={cn(act?.cue === true && "animate-clock-breathe")}>{act?.word}</span>
    ) : (
      words
    );
  const said =
    error !== undefined ? (
      <Failure className="basis-full" cause={error} role="status" size="line" />
    ) : act?.line == null ? null : (
      <Text className="basis-full" role="status" variant="remark">
        {act.line}
      </Text>
    );
  if (replying)
    return (
      <>
        <form
          className="relative z-1 flex basis-full flex-nowrap gap-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            if (text.trim().length === 0) return;
            onReply(text.trim());
            setReplying(false);
            setText("");
          }}
        >
          <Input
            aria-label={label}
            autoFocus
            className="min-w-0 flex-1"
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Escape") return;
              event.stopPropagation();
              setReplying(false);
            }}
            placeholder={label}
            value={text}
          />
          <Button disabled={busy} type="submit">
            {wordOf("reply", "Send")}
          </Button>
        </form>
        {said}
      </>
    );
  switch (lift.kind) {
    case "plan":
      return (
        <>
          <Button disabled={onApprove === undefined || busy} onClick={onApprove}>
            {wordOf("approve", WORK_PRESS_WORDS.accept)}
          </Button>
          <Button disabled={busy} onClick={() => setReplying(true)} variant="secondary">
            {wordOf("reply", WORK_PRESS_WORDS.change(name))}
          </Button>
          {said}
        </>
      );
    case "question":
      return (
        <>
          {choices.map((choice) => (
            <Button
              disabled={busy}
              key={choice.label}
              onClick={choice.onPick}
              variant={choice.primary ? "primary" : "secondary"}
            >
              {wordOf(choice.label, choice.label)}
            </Button>
          ))}
          {allowText ? (
            <Button disabled={busy} onClick={() => setReplying(true)} variant="secondary">
              {wordOf("reply", "Answer…")}
            </Button>
          ) : null}
          {said}
        </>
      );
    case "fix":
      return <Button onClick={onFix}>Ask {name} to fix it</Button>;
  }
}

/** The row's end while it holds few projects: the way to a new one, as the menu's plus is. */
export function NewProjectSlot() {
  return (
    <div className={cn("flex-none snap-start", PROJECT_CARD_W)}>
      <Card pressable render={<Link to="/zerops/new" />} variant="slot">
        <Text
          className="flex h-16 items-center gap-2.5 px-4.75 font-medium"
          render={<span />}
          variant="description"
        >
          <PlusIcon aria-hidden="true" className="size-4" />
          New project
        </Text>
      </Card>
    </div>
  );
}
