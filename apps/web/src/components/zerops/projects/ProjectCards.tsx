/**
 * The overview's cards: a card per project with Mates or with something that waits, side by side in a row that scrolls sideways;
 * the row fits the window, and a card taller than it scrolls inside.
 *
 * A card carries the project's state and what waits on the viewer, never lists or rare verbs: its
 * name and menu, a line per place, its waits, its Mates (`ProjectCard`).
 *
 * Structural like the list it replaced: a Mate's row, the project's menu, the release's door and
 * its waits' verbs are the page's slots (`ZeropsProjectsFlowProps`).
 */
import { PressBeside } from "../place/PressBeside";
import { NO_PRODUCTION_OFFER, type GroupFlow } from "@t3tools/client-runtime/zerops";
import { NEEDS_YOU_WORD } from "@t3tools/client-runtime/zerops/phaseWords";
import { carriedWords } from "@t3tools/client-runtime/zerops/carriedWords";
import { PRODUCTION_RELEASING } from "@t3tools/client-runtime/zerops/work/placeLine";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import { ZeropsMateVerb } from "../ZeropsMateCard";
import { ChevronLeftIcon, ChevronRightIcon, PackageIcon, PlusIcon } from "lucide-react";
import {
  createContext,
  Fragment,
  isValidElement,
  memo,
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

import { Link, useNavigate } from "@tanstack/react-router";
import { useAppTaskSource } from "~/zerops/useTaskSourceSettings";
import { useAccountOrgId, useProjection } from "~/zerops/ZeropsAccountData";
import { hqMatesAnswered } from "@t3tools/client-runtime/data/projections/mate";
import {
  projectBoardCard,
  projectTasksMoved,
  type ProjectBoardCard,
} from "@t3tools/client-runtime/data/projections/project";
import { Atom } from "effect/reactivity";
import { rememberOverviewCards } from "~/zerops/overviewCardCount";
import { usePlaceLines } from "../system/usePlaceLines";
import { comingKeyOf } from "~/zerops/projectsInventory";
import { watchIntersections } from "~/lib/restingIntersections";
import { fadeFillOver } from "~/lib/loadFills";
import { holdWhileNear, useApplicationsRead } from "~/zerops/nearApplications";
import { makeRowFill } from "./cardRowFill";
import { StopReadAgain } from "../StopReadAgain";
import { ProjectCardStandIn } from "./OverviewStandIn";
import { ComingMateFace, drawn, GroupName, matesOf, type FlowMateEntry } from "./flowSteps";
import {
  cardReady,
  foldMates,
  mateIsLoud,
  placeFixWords,
  placeLabel,
  type PlaceLine as PlaceLineData,
  readableStops,
  stageRemovingLine,
} from "./projectCard.logic";
import { NeedsYouWait, type OpenMateIn } from "./NeedsYouWait";
import { WaitRow } from "./WaitRow";
import { usePlaceFix } from "./usePlaceFix";
import { placePageLocation } from "../../settingsNext/settingsNext.logic";
import { useStagesBeingRemoved } from "../system/useStagesBeingRemoved";
import { comingMateLine, stopLine } from "./projectsView.logic";
import { useReleaseOffers } from "~/zerops/useAppWork";
import { isMateWait, isOrgWait, type NeedsYouEntry } from "~/zerops/waiting.logic";
import { ComingMateRow } from "../system/MateRow";
import { PlaceLine } from "../system/PlaceLine";
import { placeVaultOf, type PlaceVault } from "../vault/placeVault.logic";
import { PlaceDoors } from "../place/PlaceDoors";
import { SectionAction } from "../system/SectionAction";
import { useProductionSlot } from "~/zerops/putLive";
import { productionRowsOf, slotHoldsReview } from "~/zerops/putLive.logic";
import { ProductionRow } from "../ProductionRow";
import { CardBoard } from "./CardBoard";
import { CardMoreLink } from "./CardMoreLink";
import { OverviewCardAutomation } from "./OverviewCardAutomation";
import type { CardAutomation } from "../automation/automationRow.logic";
import type {
  ComingBirthRow,
  ProjectsFlowGroup,
  StageSettingUp,
  ZeropsProjectsFlowProps,
} from "./ZeropsProjectsFlow";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Badge, type BadgeTone } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { InlineFold } from "~/components/ui/opens";
import { Row } from "~/components/ui/row";
import { ProjectCreditLine } from "./ProjectCreditLine";
import { CARD_ROOM, CARD_ROW, RAIL, ROW_CARD } from "./overviewLayout";
import { Card } from "~/components/ui/card";
import { cn } from "~/lib/utils";
import { Text } from "~/components/ui/text";
import { SectionHeader } from "~/components/ui/section";

const cardId = (groupId: string) => `project-${groupId}`;

/** The Zerops projects a card's flow lists, whose credit its line watches: its Mates', stages' and production's. */
export const flowProjectIds = (flow: Pick<GroupFlow, "mates" | "stages" | "production">) => [
  ...flow.mates.map((mate) => mate.projectId),
  ...flow.stages.map((stage) => stage.id),
  ...("stop" in flow.production ? [flow.production.stop.id] : []),
];

/** One card's width and the gap between cards: a step of the back and forward buttons. */
const CARD_STEP = 380 + 16;

/** The row never shrinks below this, however little window is left under the page's head. */
const ROW_MIN_PX = 320;

/** Room kept under the row, for the cards' shadow and the window's edge. */
const ROW_FOOT_PX = 20;

/**
 * At most this much of what follows the row in the page (its padding, a note) is kept in sight;
 * a longer section after it (projects without Mates) is scrolled to, never squeezes the row.
 */
const BELOW_KEPT_PX = 64;

/** How long a set of cards just landed goes back to its start when something else than a person moves it. */
const START_HELD_MS = 2000;

/** What a person does to move the row, or the page, for themselves. */
const SCROLL_INTENTS = ["wheel", "touchmove", "keydown", "pointerdown"] as const;

/**
 * The row the cards scroll in, which a card watches itself come into sight against: a row that
 * scrolls sideways is the only reliable root for that (the window missed cards scrolled into sight).
 */
const CardRowRoot = createContext<HTMLElement | null>(null);

const NO_APPLICATIONS: ReadonlyArray<string> = [];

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
    (groupId: string, state: "waiting" | "answered" | null, answeredAt?: number) => {
      if (state === null) cards.current.delete(groupId);
      else cards.current.set(groupId, state);
      const states = [...cards.current.values()];
      if (states.length > 0 && states.every((answer) => answer === "answered")) fill.fill();
      // One slow answer does not hold the others long: they fill, and it fades in alone. The wait
      // counts from the first answer, which may have come before the card came into sight.
      else if (state === "answered") {
        const spent = answeredAt === undefined ? 0 : performance.now() - answeredAt;
        timer.current ??= setTimeout(fill.fill, Math.max(0, CARD_ROW_WAITS_MS - spent));
      }
    },
    [fill],
  );
  useEffect(() => () => clearTimeout(timer.current), []);
  return useMemo(() => ({ filled, report }), [filled, report]);
}

/** How tall a row's first cards stood, by their element's id. */
type CardHeights = ReadonlyArray<{ readonly id: string; readonly height: number }>;

/** How many of the row's first cards the next load's stand-ins remember the height of. */
const REMEMBERED_CARDS = 6;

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

const AT_ITS_FIRST_CARD = () => undefined;

/**
 * The row of cards: one width each, side by side; past the window's edge the row scrolls sideways
 * under a fade, with a round back and forward button on the side there is more. The row is as tall
 * as the window leaves under the page's head, so reading a card never scrolls the page; a card
 * taller than the row scrolls inside (`CardBody`).
 */
export function CardRow({
  children,
  contentsKey,
  startsAt = AT_ITS_FIRST_CARD,
  onFilled,
}: {
  readonly children: ReactNode;
  readonly contentsKey: string;
  /** The card (its element's id) a new set of cards starts at, read as the set lands; its first one where absent. One stable function. */
  readonly startsAt?: (() => string | undefined) | undefined;
  /** Once the row has filled: how tall its first cards stand, by their element's id. */
  readonly onFilled?: ((heights: CardHeights) => void) | undefined;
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
    return height;
  }, []);
  useLayoutEffect(() => {
    const element = row.current;
    if (element === null) return;
    // Read where the browser lays the page out anyway: an observer's first notice comes after the
    // frame's layout and before its paint. Read here in the commit, every pass that drew cards
    // forced a layout of its own, one per answer while a page's reads arrive.
    let observer: ResizeObserver | null = null;
    let first = true;
    let stood: number | undefined;
    let frame: number | undefined;
    // The row and every box around it up to the page's scroll: whatever comes in above the row (the
    // filters, a notice) moves its top without a change to the row's own size.
    const watch = () => {
      observer?.observe(element);
      const scroller = scrollingParent(element);
      for (let at = element.parentElement; at !== null; at = at.parentElement) {
        observer?.observe(at);
        if (at === scroller) break;
      }
    };
    // A height set in the notice changes the very boxes it is about, which the browser reports as an
    // error of the page (a ResizeObserver loop). They are watched again from the next frame, whose
    // first notice reads them all, so no change in between is missed.
    const watchFromNextFrame = () => {
      if (observer === null) return;
      observer.disconnect(); // until the next frame
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(watch);
    };
    // A different set starts at its first card, or at the one its address names; scroll snap must
    // not retain a filtered card.
    const place = () => {
      const start = startsAt();
      const card = start === undefined ? null : document.getElementById(start);
      if (card === null) element.scrollLeft = 0;
      else card.scrollIntoView({ block: "nearest", inline: "start" });
    };
    // Safari on an iPhone follows the card it snapped to when others land before it, after the row
    // took its place: until a person moves it, a set just landed goes back to its start.
    let heldUntil = 0;
    const release = () => {
      heldUntil = 0;
    };
    const scrolled = () => {
      if (performance.now() < heldUntil) place();
      measure();
    };
    const settle = () => {
      if (first) {
        first = false;
        heldUntil = performance.now() + START_HELD_MS;
        place();
      }
      measure();
      const height = fit();
      if (height === stood) return;
      stood = height;
      watchFromNextFrame();
    };
    if (typeof ResizeObserver === "undefined") settle();
    else observer = new ResizeObserver(settle);
    observer?.observe(element);
    window.addEventListener("resize", fit);
    element.addEventListener("scroll", scrolled, { passive: true });
    for (const intent of SCROLL_INTENTS)
      window.addEventListener(intent, release, { passive: true, capture: true });
    return () => {
      observer?.disconnect();
      if (frame !== undefined) cancelAnimationFrame(frame);
      window.removeEventListener("resize", fit);
      element.removeEventListener("scroll", scrolled);
      for (const intent of SCROLL_INTENTS)
        window.removeEventListener(intent, release, { capture: true });
    };
  }, [measure, fit, contentsKey, startsAt]);
  // How tall the first cards stand once the row has filled, for the next load's stand-ins
  // (`OverviewCardsStandIn`): read after the frame that drew them, where layout is already done.
  useEffect(() => {
    const element = row.current;
    if (!rowFill.filled || element === null || onFilled === undefined) return;
    const frame = requestAnimationFrame(() => {
      onFilled(
        [...element.querySelectorAll<HTMLElement>(":scope > [id]")]
          .slice(0, REMEMBERED_CARDS)
          .map((card) => ({
            id: card.id,
            height: Math.round(card.getBoundingClientRect().height),
          })),
      );
    });
    return () => cancelAnimationFrame(frame);
  }, [rowFill.filled, contentsKey, onFilled]);
  const step = (direction: -1 | 1) => {
    const reduced = prefersReducedMotion();
    row.current?.scrollBy({ left: direction * CARD_STEP, behavior: reduced ? "auto" : "smooth" });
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
        ref={rowRef}
        role="list"
      >
        <CardRowRoot value={rowElement}>
          <CardRowFill value={rowFill}>{children}</CardRowFill>
        </CardRowRoot>
      </div>
      <span
        className={cn(
          NAV,
          "left-3 group-data-can-left/rail:pointer-events-auto group-data-can-left/rail:opacity-100",
        )}
      >
        <Button
          aria-label="Back"
          onClick={() => step(-1)}
          shape="round"
          size="icon-md"
          tabIndex={-1}
          variant="secondary"
        >
          <ChevronLeftIcon aria-hidden="true" />
        </Button>
      </span>
      <span
        className={cn(
          NAV,
          "right-3 group-data-can-right/rail:pointer-events-auto group-data-can-right/rail:opacity-100",
        )}
      >
        <Button
          aria-label="More projects"
          onClick={() => step(1)}
          shape="round"
          size="icon-md"
          tabIndex={-1}
          variant="secondary"
        >
          <ChevronRightIcon aria-hidden="true" />
        </Button>
      </span>
    </div>
  );
}

/** The row's back and forward presses: on the side where there is more; a finger swipes instead. */
const NAV =
  "pointer-events-none absolute top-2.5 z-2 flex opacity-0 transition-[opacity,scale] duration-150 ease-out-strong active:scale-94 pointer-coarse:hidden";

const PLACE_DOT: Readonly<
  Record<Exclude<PlaceLineData["dot"], "none">, { tone: BadgeTone; word: string }>
> = {
  running: { tone: "success", word: "Running" },
  failed: { tone: "warning", word: "Failed" },
  lacking: { tone: "warning", word: "Missing a value" },
  down: { tone: "danger", word: "Down" },
  releasing: { tone: "info", word: PRODUCTION_RELEASING },
  unknown: { tone: "neutral", word: "Unknown" },
};

/** A place's dot: green running, amber failed or missing a value, red down, blue releasing, hollow when none. */
function PlaceDot({
  dot,
  says,
}: {
  readonly dot: PlaceLineData["dot"];
  /** What its line says of it, where the dot stands for a line. */
  readonly says?: string | undefined;
}) {
  if (dot === "none") return <Badge aria-label="Nothing there yet" dot hollow />;
  const { tone, word } = PLACE_DOT[dot];
  return <Badge aria-label={says ?? word} dot tone={tone} />;
}

const MATES_UNANSWERED = Atom.make(false);
const MOVED_UNSAID = Atom.make<boolean | null>(null);
const NO_CARD = Atom.make<ProjectBoardCard | null>(null);

/** How long a card waits for its Board before it paints what it has: HQ may not answer. */
const BOARD_PATIENCE_MS = 3_000;

/**
 * Shows the project's Board once its card is on screen or one card's width from it: what navigation
 * carries of it (`projectBoardCard`), asked of nobody. Where HQ sends no card its tasks are read, for
 * the cards a person can see and only where one of them ever moved (`projectTasksMoved`). The card
 * holds no application's detail:
 * what it draws is navigation's, read for every project.
 *
 * `answered` once HQ said the Board's tasks, that it has none, or why not, and its Mates'
 * summaries (whose crews' lines stand under them), or past its patience: until then the card stands
 * in, so its Drafts, Backlog and crews paint with the rest of it, once, whole (`tasks`: `null`
 * until HQ said them, where it has none, and where the reader may not read the Board or the read
 * failed). Outside an account there is nothing to wait for.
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
  // Its places are read with it (`nearApplications`): the first row's at once, any other's once the
  // row stands still beside it.
  useApplicationsRead(heldAhead ? [groupId] : NO_APPLICATIONS);
  useEffect(() => {
    if (element !== null && !heldAhead)
      return holdWhileNear(groupId, element, root, `0px ${String(CARD_STEP)}px`);
  }, [element, groupId, heldAhead, root]);
  const moved = useProjection(
    projectTasksMoved,
    held && orgId !== null ? { orgId, appId: groupId } : null,
    MOVED_UNSAID,
  );
  const card = useProjection(
    projectBoardCard,
    held && orgId !== null ? { orgId, appId: groupId } : null,
    NO_CARD,
  );
  // An HQ that sends no card has its Board asked for one.
  const board = useAppTaskSource("hqAppTasks", moved === true && card === null ? groupId : null)
    .read.setting;
  // Out of sight nobody waits for it: a card holds its place there, unread and not busy, until
  // seen, then stands in until it paints with its Board.
  const boardSaid =
    moved === false ||
    card !== null ||
    board.state === "known" ||
    board.state === "failed" ||
    board.state === "withheld";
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
  // One answered from memory as it mounts (a return to the overview) has nothing to wait for: it
  // stands in its first frame, never a stand-in for the beat its row takes to see itself.
  const [stood, setStood] = useState(answered);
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
    tasks: card !== null ? card.tasks : board.state === "known" ? board.held : null,
    counts: card === null ? null : { progress: card.making, queued: card.notStarted },
  };
}

/** A stage the project does not have yet, as its card names it where one would stand. */
const NEW_STAGE: PlaceLineData = {
  projectId: undefined,
  kind: "stage",
  name: "stage",
  dot: "none",
  words: [],
  trouble: false,
  addresses: [],
};

/**
 * A stage's line while it is being added: the step under way, and how long the adding has run —
 * the words its own reading takes over once the adding ends. A card's line has no room for what it
 * usually takes.
 */
function settingUpLine(line: PlaceLineData, settingUp: StageSettingUp | undefined): PlaceLineData {
  const since = settingUp?.startedAtMs ?? null;
  return {
    ...line,
    dot: "unknown",
    words: [settingUp?.step ?? "Setting up…"],
    trouble: false,
    clock: since === null ? undefined : { since },
  };
}

/** A card's quiet line: why it holds no Mate yet, or what it waits for. */
export function CardQuietLine({ words }: { readonly words: string }) {
  return (
    <Text className="mt-px line-clamp-2 max-w-full" render={<p />} variant="description">
      {words}
    </Text>
  );
}

/** What a card says where a stage is not there to open: "No stage", a hollow dot, quiet words. */
function QuietPlace({ children }: { readonly children: string }) {
  return (
    <Text
      // A place line's gap (`PlaceLine`): "No stage" stands on Production's edge.
      className="flex min-h-5 min-w-0 items-center gap-1"
      render={<div />}
      variant="description"
      data-zerops-place-quiet=""
    >
      <PlaceDot dot="none" />
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </Text>
  );
}

/** A Mate being created: waking, named, how far its birth has got, nothing to press. */
function CardComingMate<T>({
  mate,
  birth,
}: {
  readonly mate: Extract<FlowMateEntry<T>, { kind: "coming" }>;
  readonly birth: ComingBirthRow | undefined;
}) {
  return (
    <ComingMateRow
      face={<ComingMateFace coming={mate.coming} size={24} />}
      line={birth?.line ?? comingMateLine(mate.coming)}
      menu={birth?.menu}
      name={mate.mate.name}
      onOpen={birth?.onOpen}
      stopped={birth?.stopped ?? false}
    />
  );
}

/** At most this many Mates stand on a card; the rest are on the project's page. */
const CARD_MATES = 3;

/**
 * A card's Mates: up to three, the ones that need someone first, each as its menu row says it
 * (what waits on the viewer is the card's Needs you); "+ N more" opens the
 * project's page, and *+ Add a Mate* is the label's action.
 */
function CardMates<T>({
  entry,
  reading,
  onAdd,
  addWhy = null,
}: {
  readonly entry: ProjectsFlowGroup<T>;
  readonly reading: CardReading;
  readonly onAdd?: (() => void) | undefined;
  /** Why the project takes no Mate now, known before the press: *Add a Mate* stands off with it. */
  readonly addWhy?: string | null;
}) {
  // The Mates people talk to: the automated ones stand in its Automation row after them.
  const automated = new Set(reading.automation?.ids);
  const mates = matesOf(entry).filter((mate) => !automated.has(mate.mate.projectId));
  const shown = foldMates(
    mates,
    (mate) => mateIsLoud(mate.mate, entry.flow),
    CARD_MATES,
  ).shown.slice(0, CARD_MATES);
  const more = mates.length - shown.length;
  const { setUps } = reading;
  return (
    // A card's Mates stand apart by air alone, on the card's own ground: no rule above them; their
    // label hugs the first row, whose own padding is its hover's, not air.
    <section
      aria-label="Project Mates"
      // With no row under it the label hugs nothing: pulled in, it would read as more below (`CardBody`).
      className={cn(
        "mt-4 grid gap-0.5 [&>[data-slot=section-header]]:px-1.5",
        mates.length > 0 ? "[&>[data-slot=section-header]]:-mb-0.5" : "pointer-coarse:pb-2",
      )}
      data-zerops-step="mates"
    >
      <SectionHeader
        action={
          onAdd === undefined || addWhy !== null ? undefined : (
            // Its words end on the card's own edge, its press reaching past them.
            <span className="-me-2.5 flex">
              <SectionAction onClick={onAdd}>+ Add a Mate</SectionAction>
            </span>
          )
        }
        count={mates.length > 1 ? mates.length : undefined}
        level={3}
        size="panel"
        title="Mates"
      />
      {shown.map((mate) =>
        mate.kind === "coming" ? (
          <CardComingMate
            birth={reading.births.get(mate.mate.projectId)}
            key={comingKeyOf(entry.group, mate.mate.projectId)}
            mate={mate}
          />
        ) : (
          <Fragment key={reading.rows.get(mate.mate.projectId)?.key}>
            {/* The row is face, name, what it is doing and when, as the menu's row says it. */}
            {reading.rows.get(mate.mate.projectId)?.row}
          </Fragment>
        ),
      )}
      {more > 0 ? (
        <CardMoreLink
          groupId={entry.group.groupId}
          label={`${String(more)} more Mates in ${entry.group.name}`}
          more={more}
        />
      ) : null}
      {reading.automation === undefined ? null : (
        <OverviewCardAutomation automation={reading.automation} groupId={entry.group.groupId} />
      )}
      {setUps.map((setUp) => (
        <PressBeside key={setUp.key} why={setUp.why}>
          <ZeropsMateVerb disabled={setUp.disabled} label={setUp.label} onClick={setUp.onPress} />
        </PressBeside>
      ))}
      {/* Standing off, Add a Mate says why under its words, where the label has no room. */}
      {onAdd === undefined || addWhy === null ? null : (
        <div className="opacity-64">
          <Row
            aria-disabled
            data-zerops-surface="add-mate"
            lead={
              // The disabled Add a Mate row's face: a dashed 32 px ring around its plus.
              <span
                aria-hidden="true"
                className="grid size-8 place-items-center rounded-full border border-dashed border-foreground/18"
              >
                <PlusIcon className="size-4" />
              </span>
            }
            line={
              <span data-part="why" id={`${entry.group.groupId}-add-why`}>
                {addWhy}
              </span>
            }
            lineWraps
            pressable
            render={
              <button aria-describedby={`${entry.group.groupId}-add-why`} disabled type="button" />
            }
            title="Add a Mate"
          />
        </div>
      )}
    </section>
  );
}

/** At most this many waits stand on a card until its reader opens the rest. */
const CARD_WAITS = 3;

/** A release the viewer may make in a project that is not theirs: ready, and asking nothing. */
const READY_FOR_PRODUCTION = "Ready for production";

/**
 * What waits on the viewer in a project: whoever wants something of them, each in a
 * sentence with its one verb, the most urgent first; past three the rest open here in place.
 */
function CardWaits({
  project,
  waits,
  heading = NEEDS_YOU_WORD,
}: {
  readonly project: string;
  /**
   * What the strip is of: what waits on the viewer, or — a release that is somebody else's to
   * make — only that it is ready for production.
   */
  readonly heading?: string;
  /** Each wait's row (`WaitRow`), by its key. */
  readonly waits: ReadonlyArray<{ readonly key: string; readonly row: ReactNode }>;
}) {
  const [all, setAll] = useState(false);
  if (waits.length === 0) return null;
  const more = waits.length - CARD_WAITS;
  return (
    // The amber is what waits on the viewer; a release ready for somebody else asks them nothing.
    <Alert
      aria-label={heading}
      className="mt-4"
      data-zerops-surface={heading === NEEDS_YOU_WORD ? "card-waits" : "card-ready"}
      role="region"
      surface="tint"
      variant={heading === NEEDS_YOU_WORD ? "warning" : "default"}
    >
      <AlertTitle>
        <SectionHeader level={3} size="panel" title={heading} />
      </AlertTitle>
      <AlertDescription>
        {/* Each wait a row on the card's own ground inside the callout, reaching out toward its
            edge: a sentence and its one verb; a narrow card puts the verb under the sentence. */}
        <div className="-mx-2 grid gap-2 text-foreground @container/waits">
          {(all ? waits : waits.slice(0, CARD_WAITS)).map((wait) => (
            <Fragment key={wait.key}>{wait.row}</Fragment>
          ))}
          {more > 0 ? (
            <Text className="justify-self-start px-1.5 py-0.5" variant="description">
              <InlineFold
                aria-expanded={all}
                aria-label={
                  all
                    ? `Show fewer waiting in ${project}`
                    : `${String(more)} more waiting in ${project}`
                }
                onClick={() => {
                  setAll(!all);
                }}
              >
                {all ? "Show fewer" : `+ ${String(more)} more`}
              </InlineFold>
            </Text>
          ) : null}
        </div>
      </AlertDescription>
    </Alert>
  );
}

/**
 * A broken production, first among what waits: in its own words, and the viewer's own Mate in the
 * project asked to fix it (`usePlaceFix`); with none of theirs there, its page, which says why.
 */
function BrokenPlaceWait({
  groupId,
  project,
  line,
}: {
  readonly groupId: string;
  readonly project: string;
  readonly line: PlaceLineData;
}) {
  const fix = usePlaceFix(groupId)?.(line);
  const navigate = useNavigate();
  const { projectId } = line;
  const words = placeFixWords(line, fix?.name, project);
  const onVerb =
    fix?.onAsk ??
    (projectId === undefined
      ? undefined
      : () => {
          void navigate(placePageLocation(groupId, projectId));
        });
  return (
    <WaitRow
      face={<PlaceDot dot={line.dot} says={line.words[0]} />}
      text={words.text}
      verb={
        onVerb === undefined ? null : (
          <Button aria-label={words.label} onClick={onVerb} size="sm" variant="secondary">
            {words.verb}
          </Button>
        )
      }
      waitKey="place"
    />
  );
}

/**
 * What waits on the viewer in no project, as cards of their own in the row, first: the
 * organization's own under its name, their Chief's asks, then those of a Mate no project holds.
 */
function outsideCards(waits: ReadonlyArray<NeedsYouEntry>, organization: string) {
  const ofChief = (wait: NeedsYouEntry) =>
    wait.kind === "one" && isMateWait(wait.item) && wait.item.mate.chief === true;
  return [
    { key: "organization", name: organization, waits: waits.filter(isOrgWait) },
    { key: "chief", name: "Chief", waits: waits.filter(ofChief) },
    {
      key: "none",
      name: "No project",
      waits: waits.filter((wait) => !ofChief(wait) && !isOrgWait(wait)),
    },
  ].filter((card) => card.waits.length > 0);
}

/** A card of asks in no project: whose they are, and what waits, as a project's card says it. */
function OutsideCard({
  name,
  waits,
  openMate,
  handOver,
}: {
  readonly name: string;
  readonly waits: ReadonlyArray<NeedsYouEntry>;
  readonly openMate: OpenMateIn;
  readonly handOver: CardPage["handOverMate"];
}) {
  return (
    <WaitsCard
      name={name}
      waits={waits.map((wait) => ({
        key: wait.key,
        row: <NeedsYouWait entry={wait} handOver={handOver} openMate={openMate} />,
      }))}
    />
  );
}

/** A card that holds nothing but what waits, under its name. */
export function WaitsCard({
  name,
  waits,
}: {
  readonly name: string;
  readonly waits: Parameters<typeof CardWaits>[0]["waits"];
}) {
  return (
    <article aria-label={name} className={ROW_CARD} role="listitem">
      <Card className="min-h-0 w-full" variant="sheet">
        <div className={CARD_ROOM}>
          <header className="px-1.5">
            <h2 className="truncate text-title leading-7 font-semibold tracking-tight">{name}</h2>
          </header>
          <CardBody>
            <CardWaits project={name} waits={waits} />
          </CardBody>
        </div>
      </Card>
    </article>
  );
}

/** The stops whose read failed, by name and what they say, beside their one attempt. */
function StopReads<T>({ entry }: { readonly entry: ProjectsFlowGroup<T> }) {
  const { production, stages } = entry.flow;
  const stops = [...("stop" in production ? [production.stop] : []), ...stages];
  // Every stop Zerops can answer is held here, so each keeps the demand that reads what it runs.
  return (
    <div className="contents">
      {readableStops(stops).map((stop) => (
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

/**
 * A project's card, top to bottom: its name, which opens its page, and its ···; production and
 * each stage, one line each, which open the place — production's one slot holding *Put live*,
 * its run or its address (`ProductionRow`); what waits on the viewer; its Board's Drafts and Backlog (`CardBoard`); and its
 * Mates. Its changes, its history and production's rarer verbs are on its pages and in its ··· (P2).
 */
/**
 * What the page's readings say of one card (`cardReadingOf`), read once for each draw of the list:
 * its words, its doors' and places' facts, its menu and each of its Mates' rows, as the card draws
 * them. The card is drawn again only when this, its entry or its place in the row says otherwise.
 */
interface CardReading {
  readonly quiet: string | undefined;
  /** The page has a release door at all, and what it draws for this card. */
  readonly releaseVerb: boolean;
  readonly releaseDoor: ReactNode;
  readonly settingUps: ReturnType<NonNullable<CardPage["stageSettingUp"]>>;
  readonly placeFacts: ReturnType<NonNullable<CardPage["cardPlaces"]>> | undefined;
  readonly devstage: ReturnType<NonNullable<CardPage["stageDevstage"]>> | undefined;
  readonly addMate: ReturnType<NonNullable<CardPage["addMate"]>> | undefined;
  readonly productionOffer: ReturnType<NonNullable<CardPage["productionOffer"]>>;
  readonly cardWaits: ReturnType<NonNullable<CardPage["cardWaits"]>>;
  readonly setUps: ReturnType<NonNullable<CardPage["setUpMate"]>>;
  readonly groupMenu: ReactNode;
  /** Each listed Mate's row and its key, by project. */
  readonly rows: ReadonlyMap<string, { readonly key: string; readonly row: ReactNode }>;
  /** Each coming Mate's birth, by project. */
  readonly births: ReadonlyMap<string, ReturnType<NonNullable<CardPage["renderComingBirth"]>>>;
  /** Its Automation's row, where anything of it is set. */
  readonly automation: CardAutomation | undefined;
}

type CardPage = ZeropsProjectsFlowProps<never>;

function cardReadingOf<T>(
  entry: ProjectCardProps<T>["entry"],
  props: ZeropsProjectsFlowProps<T>,
): CardReading {
  const rows = new Map<string, { readonly key: string; readonly row: ReactNode }>();
  const births = new Map<string, ReturnType<NonNullable<CardPage["renderComingBirth"]>>>();
  for (const { projectId, coming } of entry.flow.mates) {
    const item = entry.mates.get(projectId);
    if (item !== undefined)
      rows.set(projectId, {
        key: props.getKey(item),
        row: props.renderMate(item, { layout: "row" }),
      });
    else if (coming !== undefined) births.set(projectId, props.renderComingBirth?.(projectId));
  }
  return {
    quiet: entry.line ?? props.heldWords?.(entry.group.groupId),
    releaseVerb: props.renderReleaseVerb !== undefined,
    releaseDoor: props.renderReleaseVerb?.(entry),
    settingUps: props.stageSettingUp?.(entry) ?? [],
    placeFacts: props.cardPlaces?.(entry),
    devstage: entry.flow.stages.length > 0 ? undefined : props.stageDevstage?.(entry),
    addMate: props.addMate?.(entry),
    productionOffer: props.productionOffer?.(entry) ?? NO_PRODUCTION_OFFER,
    cardWaits: props.cardWaits?.(entry) ?? [],
    setUps: props.setUpMate?.(entry) ?? [],
    groupMenu: props.renderGroupMenu(entry),
    rows,
    births,
    automation: props.automationOf?.(entry.group.groupId),
  };
}

interface ProjectCardProps<T> {
  readonly entry: ProjectsFlowGroup<T>;
  readonly reading: CardReading;
  readonly openWaitMate: CardPage["openWaitMate"];
  readonly handOverMate: CardPage["handOverMate"];
  readonly openPlaceVault: CardPage["openPlaceVault"];
  readonly focused: boolean;
  readonly ahead: boolean;
}

/**
 * Whether two readings draw the same: data by value, elements by their type, key and props, and a
 * verb as the same verb — one drawn anew for the same facts does what the last did.
 */
function sameDrawn(a: unknown, b: unknown, depth = 0): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a === "function" && typeof b === "function") return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (depth > 16) return false;
  if (isValidElement(a) || isValidElement(b)) {
    return (
      isValidElement(a) &&
      isValidElement(b) &&
      a.type === b.type &&
      a.key === b.key &&
      sameDrawn(a.props, b.props, depth + 1)
    );
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, index) => sameDrawn(item, b[index], depth + 1));
  }
  if (a instanceof Map || b instanceof Map) {
    if (!(a instanceof Map) || !(b instanceof Map) || a.size !== b.size) return false;
    for (const [key, value] of a)
      if (!b.has(key) || !sameDrawn(value, b.get(key), depth + 1)) return false;
    return true;
  }
  const protoA = Object.getPrototypeOf(a);
  if (protoA !== Object.prototype && protoA !== null) return false;
  if (Object.getPrototypeOf(b) !== protoA) return false;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every(
    (key) =>
      Object.hasOwn(b, key) &&
      sameDrawn(
        (a as Record<string, unknown>)[key],
        (b as Record<string, unknown>)[key],
        depth + 1,
      ),
  );
}

/**
 * A card draws again only for what it shows: its entry, its reading (`cardReadingOf`) and its
 * place, its verbs by being there. The page's props are new on each of its draws: compared as
 * they were, every card drew again on every draw of the overview.
 */
function sameCard<T>(before: ProjectCardProps<T>, after: ProjectCardProps<T>): boolean {
  return (
    before.focused === after.focused &&
    before.ahead === after.ahead &&
    (before.openWaitMate === undefined) === (after.openWaitMate === undefined) &&
    (before.handOverMate === undefined) === (after.handOverMate === undefined) &&
    (before.openPlaceVault === undefined) === (after.openPlaceVault === undefined) &&
    sameDrawn(before.entry, after.entry) &&
    sameDrawn(before.reading, after.reading)
  );
}

const ProjectCard = memo(ProjectCardView, sameCard) as typeof ProjectCardView;

function ProjectCardView<T>({
  entry,
  reading,
  openWaitMate,
  handOverMate,
  openPlaceVault,
  focused,
  ahead,
}: ProjectCardProps<T>) {
  const { group, flow } = entry;
  const { tasks: boardTasks, counts, ...board } = useBoardWhileSeen(group.groupId, ahead);
  const { quiet, releaseDoor, settingUps, placeFacts, devstage, addMate, cardWaits } = reading;
  const ready = cardReady(flow);
  const releaseCarries = useReleaseOffers().get(group.groupId);
  // The page's door decides whether a release is offered here at all (`releaseOffers`). Where the
  // page gives none, the card says what the flow says. An offer never waits on the viewer: it
  // stands as ready for production, outside what waits on them.
  const releaseShown = reading.releaseVerb ? drawn(releaseDoor) : ready !== undefined;
  // Each Stage being added that no row carries yet says how far it has got on a new line of its
  // own; a Stage HQ placed reads its own creation on its row (`stageCreationOf`).
  const stageComing =
    flow.stages.length === 0 &&
    devstage === undefined &&
    flow.creatingStages.length > 0 &&
    settingUps.length === 0;
  const removing = useStagesBeingRemoved(group.groupId);
  const lines = usePlaceLines(flow, placeFacts, false).map((line) =>
    line.kind === "stage" && line.projectId !== undefined && line.projectId in removing
      ? stageRemovingLine(line, removing[line.projectId] ?? undefined)
      : line,
  );
  const production = lines.find((line) => line.kind === "production");
  const notLive = flow.production.kind === "absent";
  // Production's one slot (`ProductionRow`): Put live and its run, or its own line.
  const slot = useProductionSlot(group.groupId, reading.productionOffer, flow.production);
  const productionRows = productionRowsOf(slot.slot, !notLive && production !== undefined);
  // A broken production first, the most urgent; then the rest in Needs you's order (`needsYouIn`).
  const broken =
    production !== undefined && (production.dot === "down" || production.dot === "failed")
      ? production
      : undefined;
  const openMate = openWaitMate;
  const waits =
    openMate === undefined
      ? []
      : [
          ...(broken === undefined
            ? []
            : [
                {
                  key: "place",
                  row: (
                    <BrokenPlaceWait groupId={group.groupId} line={broken} project={group.name} />
                  ),
                },
              ]),
          ...cardWaits
            // A failed release is that broken production: its row above says it.
            .filter(
              (wait) =>
                broken === undefined ||
                wait.kind === "hold" ||
                wait.item.kind !== "release" ||
                wait.item.release.outcome === "release-unknown",
            )
            .map((wait) => ({
              key: wait.key,
              row: <NeedsYouWait entry={wait} handOver={handOverMate} openMate={openMate} />,
            })),
        ];
  const releaseWait = {
    key: "release",
    row: (
      <WaitRow
        face={<PackageIcon className="size-4" />}
        // The card is the project and its heading says ready for production: this says how much.
        text={
          (releaseCarries && carriedWords(releaseCarries.count, releaseCarries.commits)) ??
          "Merged changes"
        }
        verb={drawn(releaseDoor) ? releaseDoor : null}
        waitKey="release"
      />
    ),
  };
  // Once somebody asks the viewer for the release, that is its row: never an offer beside it.
  const releaseAsked = cardWaits.some(
    (wait) => wait.kind === "one" && wait.item.kind === "release-asked",
  );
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
    // A card: the project, its places, its Mates, its changes — one light surface on the page (the
    // owner, 2026-10-12: "design wise it still needs to be light and beutiful"), what waits on you
    // a faint tint on it, its sections set apart by air. The card the overview was opened to
    // rings once.
    <article
      aria-label={group.name}
      className={cn(ROW_CARD, focused && "motion-safe:animate-card-ring")}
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
                {/* The name opens the project's page; ··· and every other control keep their own. */}
                {/* Its page's code is fetched as the pointer nears the name, so the first visit
                cross-fades like every later one. */}
                <Link
                  // A quiet underline on hover, the ring on focus.
                  className="tap-room inline-flex max-w-full rounded-control underline decoration-transparent decoration-1 underline-offset-4 outline-none transition-[text-decoration-color] duration-150 ease-out-strong hover:decoration-current/45 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                  params={{ groupId: group.groupId }}
                  preload="intent"
                  to="/group/$groupId/settings"
                >
                  <GroupName entry={entry} />
                </Link>
              </h2>
              {/* The project's menu stays in sight: its verbs are the overview's, not a hover's. */}
              <span className="-me-2 ms-auto flex flex-none text-muted-foreground">
                {reading.groupMenu}
              </span>
            </div>
            {quiet === undefined ? null : <CardQuietLine words={quiet} />}
            <ProjectCreditLine projectIds={flowProjectIds(entry.flow)} />
          </header>
          {/* Its places, a line each, 36 px apart so one's Open never touches the next's; under a finger
          each name and address is a 36 px touch. */}
          <div
            className="mt-2 grid gap-2.5 px-1.5 pointer-coarse:gap-4 pointer-coarse:[&_[data-zerops-place-address]]:relative pointer-coarse:[&_[data-zerops-place-address]]:after:absolute pointer-coarse:[&_[data-zerops-place-address]]:after:-inset-x-1 pointer-coarse:[&_[data-zerops-place-address]]:after:-inset-y-2 pointer-coarse:[&_[data-zerops-place-name]]:relative pointer-coarse:[&_[data-zerops-place-name]]:after:absolute pointer-coarse:[&_[data-zerops-place-name]]:after:-inset-x-1 pointer-coarse:[&_[data-zerops-place-name]]:after:-inset-y-2"
            data-zerops-surface="card-places"
          >
            {production !== undefined && productionRows.own ? (
              <CardPlace groupId={group.groupId} line={production} onVault={openPlaceVault} />
            ) : null}
            {productionRows.slot ? <ProductionRow beside={productionRows.own} slot={slot} /> : null}
            {lines
              .filter((line) => line.kind === "stage")
              .map((line) => (
                <CardPlace
                  groupId={group.groupId}
                  key={`stage:${line.projectId ?? line.name}`}
                  line={line}
                  onVault={openPlaceVault}
                />
              ))}
            {settingUps.map((settingUp) => (
              <div data-zerops-place="stage" data-zerops-setting-up="true" key={settingUp.key}>
                <PlaceLine density="compact" line={settingUpLine(NEW_STAGE, settingUp)} />
              </div>
            ))}
            {devstage !== undefined ? (
              <PlaceLine density="compact" line={{ ...NEW_STAGE, words: [devstage] }} />
            ) : stageComing ? (
              <div data-zerops-place="stage" data-zerops-setting-up="true">
                <PlaceLine density="compact" line={settingUpLine(NEW_STAGE, undefined)} />
              </div>
            ) : settingUps.length === 0 &&
              !notLive &&
              flow.stages.length === 0 &&
              (flow.unreadStages ?? []).length === 0 ? (
              <QuietPlace>No stage</QuietPlace>
            ) : null}
          </div>
          <CardBody>
            <CardWaits project={group.name} waits={waits} />
            {releaseShown && !releaseAsked && !slotHoldsReview(slot.slot) ? (
              <CardWaits
                heading={READY_FOR_PRODUCTION}
                project={group.name}
                waits={[releaseWait]}
              />
            ) : null}
            {boardTasks === null ? null : (
              <CardBoard
                counts={counts}
                groupId={group.groupId}
                project={group.name}
                tasks={boardTasks}
              />
            )}
            <CardMates
              addWhy={addMate?.why ?? null}
              entry={entry}
              onAdd={addMate?.onAdd}
              reading={reading}
            />
            <StopReads entry={entry} />
          </CardBody>
        </div>
      </Card>
    </article>
  );
}

/**
 * A place's line on its card, then its doors (`PlaceDoors`): its Vault where it has one
 * (`placeVaultOf`), and the button that opens its app where its project answers, whose list also
 * leads to its domains. The line prints no address where that button opens them.
 */
function CardPlace({
  line,
  groupId,
  onVault,
}: {
  readonly line: PlaceLineData;
  readonly groupId: string;
  readonly onVault: ((place: PlaceVault) => void) | undefined;
}) {
  const sited =
    line.projectId !== undefined && line.git === undefined && line.nothingDeployed !== true;
  // A card's line is keyed by HQ's environment (`stagePlaceLine`), as its sites are.
  const place =
    !sited || line.projectId === undefined
      ? undefined
      : {
          groupId,
          environmentId: line.projectId,
          addressable: line.dot === "running" && line.addresses.length === 0,
        };
  const vault = onVault === undefined ? undefined : placeVaultOf(line);
  return (
    // The line's box is the measure of its doors' words: a card's is too narrow for them.
    <div className="@container/place flex min-w-0 items-center gap-1">
      <div className="min-w-0 flex-1">
        <PlaceLine density="compact" groupId={groupId} line={line} sited={sited} />
      </div>
      <PlaceDoors
        name={placeLabel(line)}
        place={place}
        vault={
          vault === undefined || onVault === undefined
            ? undefined
            : { onOpen: () => onVault(vault) }
        }
      />
    </div>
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
      // It reaches 4 px past its room, which a lane's rows take so their marks and words stand on the
      // Mates' (`CardLane`).
      className="-mx-1 flex min-h-0 flex-col overflow-y-auto px-1 overscroll-y-contain [scrollbar-width:thin] data-more:[mask-image:linear-gradient(to_bottom,var(--color-black)_calc(100%-28px),transparent)]"
      ref={body}
    >
      {children}
    </div>
  );
}

/**
 * Every project with Mates, in the overview's order (`overviewOrder`: what waits on the person
 * first, then the menu's own order). `focusGroup` (`?group=`) scrolls its card into
 * view and pulses it, once when it is first there, and again while cards before it arrive — until
 * the person scrolls or types for themselves.
 */
export function ProjectCards<T>({
  groups,
  props,
  focusGroup,
}: {
  readonly groups: ReadonlyArray<ProjectsFlowGroup<T>>;
  readonly props: ZeropsProjectsFlowProps<T>;
  readonly focusGroup: string | undefined;
}) {
  const shown = groups.some((entry) => entry.group.groupId === focusGroup);
  const openMate = props.openWaitMate;
  const outside =
    openMate === undefined
      ? []
      : outsideCards(props.waitsOutside ?? [], props.organizationName ?? "Organization");
  const orderKey = [
    ...outside.map((card) => card.key),
    ...groups.map((entry) => entry.group.groupId),
  ].join(",");
  const scrolledTo = useRef<string | undefined>(undefined);
  // The card the address names, until the person scrolls or types for themselves.
  const landing = useRef<string | undefined>(undefined);
  const startsAt = useCallback(
    () => (landing.current === undefined ? undefined : cardId(landing.current)),
    [],
  );
  const [pulsed, setPulsed] = useState<string | undefined>(undefined);
  // How many cards the first row shows, read once: they read their Board from mount.
  const [aheadCount] = useState(() => Math.ceil(window.innerWidth / CARD_STEP));
  useEffect(() => {
    if (focusGroup === undefined) return;
    landing.current = focusGroup;
    const stop = () => {
      landing.current = undefined;
    };
    for (const intent of SCROLL_INTENTS) window.addEventListener(intent, stop, { passive: true });
    return () => {
      stop();
      for (const intent of SCROLL_INTENTS) window.removeEventListener(intent, stop);
    };
  }, [focusGroup]);
  useEffect(() => {
    if (!shown || focusGroup === undefined || orderKey.length === 0) return;
    if (scrolledTo.current !== focusGroup) {
      scrolledTo.current = focusGroup;
      setPulsed(focusGroup);
    } else if (landing.current === undefined) return;
    document
      .getElementById(cardId(focusGroup))
      ?.scrollIntoView({ block: "nearest", inline: "start" });
  }, [focusGroup, shown, orderKey]);
  // What the next load's stand-in draws (`OverviewCardsStandIn`): as many cards, as tall as the
  // first ones stood once the row filled.
  const [heights, setHeights] = useState<CardHeights | undefined>(undefined);
  useEffect(() => {
    rememberOverviewCards(groups.length, heights);
  }, [groups.length, heights]);
  if (groups.length === 0 && outside.length === 0) return null;
  return (
    <CardRow contentsKey={orderKey} onFilled={setHeights} startsAt={startsAt}>
      {openMate === undefined
        ? null
        : outside.map(({ key, name, waits }) => (
            <OutsideCard
              handOver={props.handOverMate}
              key={key}
              name={name}
              openMate={openMate}
              waits={waits}
            />
          ))}
      {groups.map((entry, index) => (
        <ProjectCard
          ahead={index < aheadCount}
          entry={entry}
          focused={pulsed === entry.group.groupId}
          key={entry.group.groupId}
          openPlaceVault={props.openPlaceVault}
          handOverMate={props.handOverMate}
          openWaitMate={props.openWaitMate}
          reading={cardReadingOf(entry, props)}
        />
      ))}
    </CardRow>
  );
}
