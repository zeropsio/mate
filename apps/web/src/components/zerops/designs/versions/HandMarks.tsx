/**
 * Who is drawing, on the canvas, each said once: a ring in the writer's tint around the screen
 * being written, outside it so nothing is covered, and one pointer per writer with its face and
 * name, which walks each of its writes as the frame draws it in and rests where it ended (over the
 * screen's corner until its first write lands); its chip follows it. In the canvas's corner stands
 * a face for each who draws, in view or not: the way to them.
 */
import { countWords } from "@t3tools/shared/listWords";
import { readMateFace } from "@t3tools/shared/mateFaces";
import type { Box } from "@t3tools/shared/design/model";
import {
  memo,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

import { Button } from "~/components/ui/button";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuTrigger,
} from "~/components/ui/menu";
import { Text } from "~/components/ui/text";
import { Separator } from "~/components/ui/separator";
import { Toolbar } from "~/components/ui/toolbar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { MateFace } from "~/components/zerops/primitives/MateFace";
import { personMark } from "~/components/zerops/primitives/person.logic";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import { stepDoingWords } from "~/components/chat/handDoing.logic";

import type { DesignHandStop } from "../source";
import { worldBox } from "../canvas/geometry";
import {
  screenBox,
  shownBox,
  useDesignSession,
  useDesignSessionStore,
  useScreenBox,
  type DesignSession,
  type DesignSessionStore,
  followedPerson,
  followPersonId,
  type FrameWalk,
  type PlacedHand,
} from "../designSession";
import { firstSheetPlace, nothingDrawn, waitingOnSheet } from "../canvas/firstSheet";
import { Pointer, type PointerMotion } from "../people/Pointer";
import { placePlates, type PlateIn, type PlatePlace } from "../people/placePlates";
import type { DesignHand } from "../source";
import type { DesignRoom, RoomPerson, RoomPoint } from "~/zerops/designs/designRoom";
import {
  personPlate,
  RoomFaces,
  RoomMarks,
  RoomPeopleContext,
  useFollowPerson,
  useSayHere,
  useWordsKept,
} from "../people/RoomMarks";
import { tipOn, walkBounds, walkEnd, walkPath } from "../people/walkPath";
import { readNode } from "../people/readNode";
import { SeatFace } from "../people/SeatFace";
import {
  ALL_FOLDED,
  BarGiveWay,
  BARS_APART,
  BARS_STACKED,
  FACES_FOLDED,
} from "../canvas/barGiveWay";

/**
 * Where the bars over the stage stand on it, in the stage's pixels, read again as they change size,
 * as they give way (stacked, the view's bar stands a row lower), and as the tools ride on a sheet
 * (at once with less motion, else once their glide ends).
 */
function useBarBoxes(
  stage: HTMLElement | null,
  bars: ReadonlyArray<HTMLElement | null>,
): ReadonlyArray<Box> {
  const level = use(BarGiveWay);
  const foot = useDesignSession((s) => s.insetBottom);
  const [boxes, setBoxes] = useState<ReadonlyArray<Box>>([]);
  useLayoutEffect(() => {
    if (!stage) return;
    const read = () => {
      const at = stage.getBoundingClientRect();
      const next = bars.flatMap((bar) => {
        const box = bar?.getBoundingClientRect();
        return box === undefined || box.width === 0
          ? []
          : [{ x: box.left - at.left, y: box.top - at.top, width: box.width, height: box.height }];
      });
      setBoxes((was) =>
        was.length === next.length &&
        was.every(
          (one, index) =>
            Math.round(one.x) === Math.round(next[index]!.x) &&
            Math.round(one.y) === Math.round(next[index]!.y) &&
            Math.round(one.width) === Math.round(next[index]!.width) &&
            Math.round(one.height) === Math.round(next[index]!.height),
        )
          ? was
          : next,
      );
    };
    read();
    const observer = new ResizeObserver(read);
    for (const each of [stage, ...bars]) if (each) observer.observe(each);
    stage.addEventListener("transitionend", read);
    return () => {
      observer.disconnect();
      stage.removeEventListener("transitionend", read);
    };
  }, [stage, bars, level, foot]);
  return boxes;
}

/** How far the ring stands outside its screen, in the stage's pixels. */
const RING_ROOM = 1;

const tintOf = (hand: PlacedHand) => readMateFace(hand.face)?.tint ?? "sky";

/**
 * A hand's name on its plate: a subagent is its Mate's hand, so the Mate's name comes first, then
 * what it draws ("Juno · Weekend chalkboard"); never a stranger's name of its own.
 */
/** Below this zoom a hand's plate is its face and the piece it draws, off what it draws. */
const HANDS_FAR_ZOOM = 0.4;
const handsFarOut = (zoom: number) => zoom < HANDS_FAR_ZOOM;

function plateName(hand: {
  readonly by: string;
  readonly of: string | null;
  readonly name: string;
}) {
  return hand.by === "subagent" && hand.of !== null ? `${hand.of} · ${hand.name}` : hand.name;
}

/** Who a hand is, in words: a subagent says whose; another Mate's, which page it draws. */
export function handWho(hand: DesignHand): string {
  if (hand.mate !== undefined && hand.of !== null) return `${hand.of} on ${hand.name}`;
  if (hand.by === "subagent" && hand.of !== null) return `${hand.of}'s subagent ${hand.name}`;
  return hand.name;
}

export const HandMarks = memo(function HandMarks({
  barRef,
  barSeat,
  bars,
  onStop,
  room,
  stage,
  view,
}: {
  /** The view's bar as an element, for whoever lays out beside it. */
  readonly barRef?: (bar: HTMLElement | null) => void;
  /** Where the view's bar stands among the canvas's elements: right after the corner bar. */
  readonly barSeat: HTMLElement | null;
  /** The bars over the stage: a pointer or a plate under one is out of sight. */
  readonly bars: ReadonlyArray<HTMLElement | null>;
  /** Stops one subagent, or a turn with its subagents; what they wrote stays. Absent: no stop here. */
  readonly onStop?: ((stop: DesignHandStop) => void) | undefined;
  /** Everyone else who has the design open; absent: nobody is met here. */
  readonly room?: DesignRoom | undefined;
  /** The stage: where the person's pointer moves and their keys land. */
  readonly stage: HTMLElement | null;
  /** How the design is looked at (play, zoom, the properties column): the end of the view's corner. */
  readonly view?: ReactNode;
}) {
  const hands = useDesignSession((s) => s.hands);
  const allWaiting = useDesignSession((s) => s.waitingHands);
  // Another Mate's hands with no page known stand on none: one plate a Mate, with their count.
  const waiting = useMemo(() => gatherWaiting(allWaiting), [allWaiting]);
  const store = useDesignSessionStore();
  // Where a waiting pointer stood when its hand began to draw: its pointer there goes on from it.
  const [handoff] = useState(() => new Map<string, { x: number; y: number }>());
  const walkers = useWalksToHands(store);
  const recent = useRecentlyWalked(store);
  // Where each pointer rests, when it last set off, and how big its plate is: every plate on the
  // stage is placed from these (`placePlates`), laid again as one moves or its words change.
  const rests = useRef<Map<string, RoomPoint>>(new Map()).current;
  const moves = useRef<Map<string, number>>(new Map()).current;
  const sizes = useRef<Map<string, { width: number; height: number }>>(new Map()).current;
  const [, layAgain] = useState(0);
  const onRest = useCallback(
    (hand: string, point: RoomPoint) => {
      const was = rests.get(hand);
      if (was && was.s === point.s && was.x === point.x && was.y === point.y) return;
      rests.set(hand, point);
      moves.set(hand, moves.size === 0 ? 1 : Math.max(...moves.values()) + 1);
      layAgain((count) => count + 1);
    },
    [moves, rests],
  );
  const onPlateSize = useCallback(
    (plate: string, size: { width: number; height: number }) => {
      const was = sizes.get(plate);
      if (was && was.width === size.width && was.height === size.height) return;
      sizes.set(plate, size);
      layAgain((count) => count + 1);
    },
    [sizes],
  );
  useSayHere(room, stage);
  const people = use(RoomPeopleContext);
  // Who is writing this moment: a call that names their screen runs, or their screen just changed.
  const writingNow = (hand: PlacedHand) =>
    hand.writing || (recent.has(hand.screen) && store.getState().writerOf(hand.screen) === hand.id);
  // A Mate waiting for its subagents is no hand on the canvas: they are, each where it writes.
  const drawn = hands.filter(
    (hand) =>
      !hand.copy &&
      /\.html?$/iu.test(hand.screen) &&
      !hand.screen.includes("/") &&
      !(hand.waiting && !writingNow(hand)),
  );
  // Every plate on the stage, a hand's, a waiting one's, a person's, placed together where none
  // lies on another, from where each pointer goes. Asked as the view moves, it re-renders only
  // when a plate's place changes; each keeps the place it had while that is free.
  const placedBefore = useRef<ReadonlyMap<string, PlatePlace>>(new Map());
  const barBoxes = useBarBoxes(stage, bars);
  const spotsKey = useDesignSession((s) => {
    const { view } = s;
    const onStage = (x: number, y: number) => ({
      x: view.x + x * view.zoom,
      y: view.y + y * view.zoom,
    });
    const boxOnStage = (box: Box): Box => ({
      ...onStage(box.x, box.y),
      width: box.width * view.zoom,
      height: box.height * view.zoom,
    });
    const sizeOf = (plate: string) => sizes.get(plate) ?? PLATE_GUESS;
    const plates: Array<PlateIn> = [];
    // Who stood longest keeps its plate's place: waiting ones, then hands by when they last set off.
    for (const [index, { hand }] of waiting.entries()) {
      const at = waitingSpot(s, hand, index);
      plates.push({ id: hand.id, tip: onStage(at.x, at.y), size: sizeOf(hand.id), page: null });
    }
    const still = drawn.toSorted((a, b) => (moves.get(a.id) ?? 0) - (moves.get(b.id) ?? 0));
    // Far out a hand's plate keeps off what it draws.
    const offWork = handsFarOut(view.zoom);
    for (const hand of still) {
      const rest = rests.get(hand.id);
      const page = screenBox(s, hand.screen);
      if (!rest || !page) continue;
      plates.push({
        id: hand.id,
        tip: onStage(page.x + rest.x, page.y + rest.y),
        size: sizeOf(hand.id),
        page: boxOnStage(page),
        ...(offWork ? { offWork } : {}),
      });
    }
    for (const person of people) {
      const at = person.here.p;
      const place = at ? s.places.get(at.s) : undefined;
      if (!at || !place) continue;
      const plate = personPlate(person.id);
      plates.push({
        id: plate,
        tip: onStage(place.x + at.x, place.y + at.y),
        size: sizeOf(plate),
        page: null,
      });
    }
    if (plates.length === 0) return "";
    const stage = {
      x: s.insetLeft,
      y: 0,
      width: s.viewport.width - s.insetLeft - s.insetRight,
      height: s.viewport.height - s.insetBottom,
    };
    const pages = s.screens.flatMap((screen) => {
      const box = screenBox(s, screen);
      return box === null ? [] : [boxOnStage(box)];
    });
    return [...placePlates(plates, { stage, pages, bars: barBoxes }, placedBefore.current)]
      .map(([plate, spot]) =>
        [
          plate,
          spot.side,
          spot.above ? "1" : "0",
          String(spot.lane),
          String(Math.round(spot.shift.x)),
          String(Math.round(spot.shift.y)),
          spot.away ? "1" : "0",
        ].join("\u0000"),
      )
      .join("\n");
  });
  const spots = useMemo(
    () =>
      new Map(
        spotsKey
          .split("\n")
          .filter((line) => line !== "")
          .map((line): [string, PlatePlace] => {
            const [plate = "", side, above, lane, x, y, away] = line.split("\u0000");
            return [
              plate,
              {
                side: side === "left" ? "left" : "right",
                above: above === "1",
                lane: Number(lane),
                shift: { x: Number(x), y: Number(y) },
                away: away === "1",
              },
            ];
          }),
      ),
    [spotsKey],
  );
  useEffect(() => {
    placedBefore.current = spots;
  }, [spots]);
  useFollowPerson(people);
  useWordsKept(people, room);
  const byScreen = useMemo(() => {
    const map = new Map<string, PlacedHand[]>();
    for (const hand of hands) {
      if (!/\.html?$/iu.test(hand.screen) || hand.screen.includes("/")) continue;
      map.set(hand.screen, [...(map.get(hand.screen) ?? []), hand]);
    }
    return map;
  }, [hands]);
  return (
    <>
      {[...byScreen].flatMap(([screen, here]) => {
        // Writing: a call that names the screen runs, or its file just changed under the turn.
        const writing = here.filter(
          (hand) =>
            hand.writing || (recent.has(screen) && store.getState().writerOf(screen) === hand.id),
        );
        return writing.length === 0
          ? []
          : [<WritingRing hands={writing} key={screen} screen={screen} />];
      })}
      {waiting.map(({ hand, count }, index) => (
        <WaitingPointer
          count={count}
          hand={hand}
          handoff={handoff}
          index={index}
          key={hand.id}
          onPlateSize={onPlateSize}
          spot={spots.get(hand.id)}
        />
      ))}
      {drawn.map((hand) => (
        <HandPointer
          handoff={handoff}
          hand={hand}
          key={hand.id}
          onPlateSize={onPlateSize}
          onRest={onRest}
          spot={spots.get(hand.id)}
          stop={
            onStop === undefined || hand.mate !== undefined
              ? null
              : { words: stopWords(hand, hands), run: () => onStop(hand) }
          }
          walkers={walkers}
        />
      ))}
      <RoomMarks onPlateSize={onPlateSize} people={people} spots={spots} />
      <FollowFrame people={people} stage={stage} />
      <DrawingNow
        hands={hands}
        waiting={allWaiting}
        onStop={onStop}
        people={people}
        barRef={barRef}
        seat={barSeat}
        view={view}
      />
    </>
  );
});

function WritingRing({
  screen,
  hands,
}: {
  readonly screen: string;
  readonly hands: ReadonlyArray<PlacedHand>;
}) {
  const box = useScreenBox(screen);
  if (!box) return null;
  const first = hands[0]!;
  const copy = hands.every((hand) => hand.copy);
  const style: CSSProperties = {
    ...worldBox(box),
    // The tint of whoever writes: a person's eye finds its own Mate's screen by colour.
    outline: `1.5px ${copy ? "dashed" : "solid"} var(--zerops-mate-tint-${tintOf(first)})`,
    outlineOffset: RING_ROOM,
  };
  return (
    <div className="pointer-events-none absolute top-0 left-0" style={style}>
      {/* The dashed ring alone cannot say which copy: these words tell two alike screens apart. */}
      {copy ? (
        <div className="absolute top-full left-0 pt-3">
          <Text variant="meta">In another copy</Text>
        </div>
      ) : null}
    </div>
  );
}

type WalkTo = (screen: string, walk: FrameWalk) => void;

/** The stage's pixels a writer's chip needs to the right of its pointer. */
const CHIP_ROOM = 180;
/** A plate's size until it is first measured. */
const PLATE_GUESS = { width: CHIP_ROOM, height: 24 };

/** How long after a walk ends its pointer sets off for where the next thing will stand. */
const NEXT_AFTER_MS = 1400;
/** That move's time: one slow glide, as a hand settling. */
const NEXT_GLIDE_MS = 1600;

/**
 * Where the next thing will stand after a walk that added elements: under the lowest of them, at
 * their left. A walk that only changed what stood (a word, a colour) has no next place.
 */
function walkUnder(steps: FrameWalk["steps"]): { x: number; y: number } | null {
  const added = steps.filter((step) => step.kind === "add");
  if (added.length === 0) return null;
  const left = Math.min(...added.map((step) => step.box.x));
  const bottom = Math.max(...added.map((step) => step.box.y + step.box.height));
  return { x: left + 14, y: bottom + 28 };
}

/** How wide each hand's doing last stood, by hand: a plate that comes after another eases on from it. */
const doingWidth = new Map<string, number>();

/** How long one word of a hand's doing stays at least, so its plate never flickers. */
const DOING_HELD_MS = 1500;

/**
 * What a hand says it does: the conversation's own turn's as its working card says it; a subagent,
 * and any hand of another Mate's, by the call it runs now as that Mate tells it, a subagent
 * thinking while none runs.
 */
function useHandDoing(hand: DesignHand): string | null {
  const own = useDesignSession((s) =>
    s.doing !== null && s.doing.conversation === hand.conversation && hand.by !== "subagent"
      ? s.doing.words
      : null,
  );
  if (hand.mate !== undefined && hand.step !== undefined) return stepDoingWords(hand.step);
  if (hand.by !== "subagent") return own;
  return hand.step === undefined ? "thinking" : stepDoingWords(hand.step);
}

/** Words that change at most every DOING_HELD_MS: each new one waits until the last was read. */
function useHeldDoing(words: string | null): string | null {
  const [shown, setShown] = useState(words);
  const since = useRef(0);
  useEffect(() => {
    if (words === shown) return;
    const wait = Math.max(0, since.current + DOING_HELD_MS - performance.now());
    const timer = setTimeout(() => {
      since.current = performance.now();
      setShown(words);
    }, wait);
    return () => clearTimeout(timer);
  }, [shown, words]);
  return shown;
}

/**
 * What a hand does, on its plate after its name in the quieter colour ("Juno reading your pages"),
 * as a pause is said ("thinking"): the plate fits its words, and eases to new words' width rather
 * than jumping; the words keep their left edge. Its waiting pointer's plate hands its width on to
 * its writing one.
 */
function PlateDoing({ id, words }: { readonly id: string; readonly words: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const outer = box.current;
    const inner = text.current;
    if (!outer || !inner) return;
    const to = inner.offsetWidth;
    const from = outer.style.width === "" ? doingWidth.get(id) : outer.offsetWidth;
    doingWidth.set(id, to);
    for (const easing of outer.getAnimations()) easing.cancel();
    if (from === undefined || from === to || prefersReducedMotion()) {
      outer.style.width = `${String(to)}px`;
      return;
    }
    outer.animate([{ width: `${String(from)}px` }, { width: `${String(to)}px` }], {
      duration: DOING_EASE_MS,
      easing: "cubic-bezier(0.23, 1, 0.32, 1)",
    });
    outer.style.width = `${String(to)}px`;
  }, [id, words]);
  return (
    <span className="inline-flex overflow-hidden" ref={box}>
      <span className="shrink-0 whitespace-nowrap" ref={text}>
        <Text variant="meta">{words}</Text>
      </span>
    </span>
  );
}

/** How long a plate eases to its new words' width. */
const DOING_EASE_MS = 200;

/** How long a writer rests between writes before its plate says it is thinking. */
const IDLE_SAID_MS = 10_000;

/** How long a screen counts as being written after its walked change is drawn in. */
const WRITTEN_LINGER_MS = 2400;

/**
 * Screens whose file changed under a turn a moment ago, until its walk is drawn in: a writer whose
 * calls do not name the file (a shell write) is writing there all the same.
 */
function useRecentlyWalked(store: DesignSessionStore): ReadonlySet<string> {
  const [recent, setRecent] = useState<ReadonlySet<string>>(() => new Set());
  useEffect(() => {
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const off = store.getState().onWalk((screen, walk) => {
      if ((walk.hand ?? store.getState().writerOf(screen)) === null) return;
      const last = walk.steps.at(-1);
      const drawing = walk.animated && last ? last.at + last.span : 0;
      clearTimeout(timers.get(screen));
      setRecent((was) => (was.has(screen) ? was : new Set(was).add(screen)));
      timers.set(
        screen,
        setTimeout(() => {
          timers.delete(screen);
          setRecent((was) => {
            const next = new Set(was);
            next.delete(screen);
            return next;
          });
        }, drawing + WRITTEN_LINGER_MS),
      );
    });
    return () => {
      off();
      for (const timer of timers.values()) clearTimeout(timer);
    };
  }, [store]);
  return recent;
}

/** How long a walk waits for its writer's pointer to come: the next frames, never a later write. */
const WALK_WAITS_MS = 250;

/** Who walks each write: a hand's pointer takes its walks while it stands (`take` stops it). */
interface Walkers {
  readonly take: (hand: string, walkTo: WalkTo) => () => void;
}

/**
 * Every walked change goes to the pointer of whoever wrote it (`writerOf`); a change nobody's turn
 * made (a person's) walks no pointer. A writer whose pointer comes with this very write (a Mate
 * that waited for its subagents) gets it as it comes, a moment later; a page its same write made
 * beside the one it draws (`ToldWalk.beside`) draws in without it. Nothing else is kept: a walk is
 * a moment, the file is the record.
 */
function useWalksToHands(store: DesignSessionStore): Walkers {
  const [walkers] = useState(() => {
    const takers = new Map<string, WalkTo>();
    const waiting = new Map<string, { screen: string; walk: FrameWalk; at: number }>();
    return {
      takers,
      waiting,
      take: (hand: string, walkTo: WalkTo) => {
        takers.set(hand, walkTo);
        const walk = waiting.get(hand);
        waiting.delete(hand);
        if (walk && performance.now() - walk.at <= WALK_WAITS_MS) walkTo(walk.screen, walk.walk);
        return () => {
          if (takers.get(hand) === walkTo) takers.delete(hand);
        };
      },
    };
  });
  useEffect(
    () =>
      store.getState().onWalk((screen, walk) => {
        const hand = walk.hand ?? store.getState().writerOf(screen);
        // A page its write made beside the one its hand draws draws in by itself.
        if (hand === null || walk.beside) return;
        const taker = walkers.takers.get(hand);
        if (taker) taker(screen, walk);
        else walkers.waiting.set(hand, { screen, walk, at: performance.now() });
      }),
    [store, walkers],
  );
  return walkers;
}

/**
 * A writer's pointer: it waits over its screen's far corner until its first write lands, then
 * walks each write as the frame draws it (new elements in reading order, colours, typed words)
 * and rests where the write ended. Its chip is the press that follows it.
 */
function HandPointer({
  hand,
  handoff,
  walkers,
  onRest,
  spot,
  onPlateSize,
  stop,
}: {
  readonly hand: PlacedHand;
  /** Its turn's stop, with its subagents; null where nobody here may stop it. */
  readonly stop: { readonly words: string; readonly run: () => void } | null;
  /** Where its plate stands among every plate on the stage (`placePlates`). */
  readonly spot: PlatePlace | undefined;
  readonly onPlateSize: (plate: string, size: { width: number; height: number }) => void;
  /** Where its waiting pointer stood before it drew: it comes on from there. */
  readonly handoff: Map<string, { x: number; y: number }>;
  readonly walkers: Walkers;
  /** Where it now rests on its screen, for the others in the room. */
  readonly onRest: (hand: string, point: RoomPoint) => void;
}) {
  const store = useDesignSessionStore();
  const pointer = useRef<PointerMotion>(null);
  const place = useScreenBox(hand.screen);
  const followed = useDesignSession((s) => s.following === hand.id);
  // A tap of the plate shows its Stop, as a hover does; another tap puts it away.
  const [opened, setOpened] = useState(false);
  // Between writes the arrow rests; only a pause that lasts is said, quietly, on the plate.
  const [idle, setIdle] = useState(false);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const waitIdle = useCallback(() => {
    clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => setIdle(true), IDLE_SAID_MS);
  }, []);
  const restAgain = useCallback(() => {
    setIdle(false);
    waitIdle();
  }, [waitIdle]);
  // A writing call ends: the pause counts from then (while it writes, nothing is said anyway).
  useEffect(() => {
    if (!hand.writing) waitIdle();
    return () => clearTimeout(idleTimer.current);
  }, [hand.writing, waitIdle]);
  // Where it rests, on which screen and from that screen's corner: a screen moved carries it.
  const rest = useRef<{ screen: string; x: number; y: number } | null>(null);
  // Once a walk is done, the pointer goes once, slowly, to where the next thing will stand (under
  // what it just wrote) and waits there; nothing else moves it until the next write.
  const nextTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(nextTimer.current), []);

  useEffect(() => {
    const walkTo: WalkTo = (screen, walk) => {
      restAgain();
      clearTimeout(nextTimer.current);
      const motion = pointer.current;
      const path = walkPath(walk.steps, { x: 0, y: 0, width: 0, height: 0 });
      const end = walkEnd(path);
      if (!motion || !end) return;
      rest.current = { screen, ...end };
      onRest(hand.id, { s: screen, x: Math.round(end.x), y: Math.round(end.y) });
      // The page as it is shown: pulled by a person's hand, the Mate's hand goes with it.
      const origin = () => shownBox(store.getState(), screen) ?? { x: 0, y: 0 };
      // A pointer that comes with its write sets out from where it waited, else from the page's
      // far corner, as one that stood there.
      const from = handoff.get(hand.id);
      const page = shownBox(store.getState(), screen);
      if (motion.at() === null && from) motion.set(from.x, from.y);
      else if (motion.at() === null && page) motion.set(page.x + page.width, page.y);
      // A frame asleep says its walk still: the pointer glides to where it ended, never jumps.
      if (prefersReducedMotion()) motion.set(origin().x + end.x, origin().y + end.y);
      else if (walk.animated) motion.walk(path, origin);
      else motion.glide(origin().x + end.x, origin().y + end.y);
      const under = walkUnder(walk.steps);
      if (under && walk.animated && !prefersReducedMotion()) {
        nextTimer.current = setTimeout(
          () => {
            const now = pointer.current;
            if (!now || now.walking() || rest.current?.screen !== screen) return;
            rest.current = { screen, ...under };
            onRest(hand.id, { s: screen, x: Math.round(under.x), y: Math.round(under.y) });
            now.glide(origin().x + under.x, origin().y + under.y, NEXT_GLIDE_MS);
          },
          (path.at(-1)?.t ?? 0) + NEXT_AFTER_MS,
        );
      }
      // Followed, the view glides once to hold the whole walk, never step by step.
      const bounds = walkBounds(path);
      if (bounds && store.getState().following === hand.id)
        keepInView(store, hand.id, screen, bounds);
    };
    return walkers.take(hand.id, walkTo);
  }, [handoff, hand.id, onRest, restAgain, store, walkers]);

  // Until a write lands on its screen, it waits over the screen's far corner. Resting on it, only
  // the screen's own move carries it, as far as the screen went: a screen growing as it is written
  // moves nothing, and a walk is never cut short (it reads its screen's place each frame).
  const placeX = place?.x;
  const placeY = place?.y;
  useEffect(() => {
    const motion = pointer.current;
    const resting = rest.current;
    if (!motion || placeX === undefined || placeY === undefined || !resting) return;
    if (resting.screen !== hand.screen || motion.walking()) return;
    motion.glide(placeX + resting.x, placeY + resting.y);
  }, [hand.screen, placeX, placeY]);
  useEffect(() => {
    const motion = pointer.current;
    if (!motion || !place) return;
    const resting = rest.current;
    if (resting && resting.screen === hand.screen) return;
    rest.current = null;
    onRest(hand.id, { s: hand.screen, x: Math.round(place.width), y: 0 });
    const corner = { x: place.x + place.width, y: place.y };
    const from = handoff.get(hand.id);
    handoff.delete(hand.id);
    if (motion.at() === null && from) motion.set(from.x, from.y);
    if (motion.at() === null) motion.set(corner.x, corner.y);
    else motion.glide(corner.x, corner.y);
  }, [handoff, hand.id, hand.screen, onRest, place]);

  // Between its writes it stands where its last call read, as the call says: the element that
  // stands for the lines, words or selector it read, a component's first use; a read of the page
  // whole, at the page's top. A place the page does not hold moves it nowhere.
  const readingKey = hand.reading === undefined ? "" : JSON.stringify(hand.reading);
  useEffect(() => {
    const motion = pointer.current;
    if (readingKey === "" || !motion || motion.walking()) return;
    const screen = hand.screen;
    const reading = JSON.parse(readingKey) as NonNullable<DesignHand["reading"]>;
    const state = store.getState();
    const text = state.files.get(screen)?.text;
    const tree = state.tree(screen);
    const node = text === undefined || tree === null ? null : readNode(text, tree, reading);
    let gone = false;
    const restAt = (point: { x: number; y: number }) => {
      const origin = shownBox(store.getState(), screen);
      if (gone || !origin || motion.walking()) return;
      rest.current = { screen, ...point };
      onRest(hand.id, { s: screen, x: Math.round(point.x), y: Math.round(point.y) });
      motion.glide(origin.x + point.x, origin.y + point.y);
    };
    if (node === null) {
      if (reading.kind === "whole") restAt(tipOn({ x: 0, y: 0, width: 28, height: 20 }));
    } else
      void state
        .frame(screen)
        ?.looks([node])
        .then((looks) => {
          const box = looks[0]?.box;
          if (box) restAt(tipOn(box));
        });
    return () => {
      gone = true;
    };
  }, [hand.id, hand.screen, onRest, readingKey, store]);

  const plateFace = readMateFace(hand.ofFace ?? hand.face);
  // The turn's own hand says what its working card says it does, a word held long enough to read.
  const doing = useHeldDoing(useHandDoing(hand));
  const far = useDesignSession((s) => handsFarOut(s.view.zoom));
  // A subagent by the page it draws ("Home"); the Mate's own by its name.
  const shortName = useDesignSession((s) =>
    hand.by === "subagent" ? s.screenName(hand.screen) : hand.name,
  );
  return (
    <Pointer
      colour={`var(--zerops-mate-tint-${tintOf(hand)})`}
      label={handWho(hand)}
      onPlateSize={(size) => onPlateSize(hand.id, size)}
      ref={pointer}
      spot={spot}
    >
      {/* At rest the plate is its face and name; its Stop shows under the pointer, on focus, on a tap. */}
      <div
        className="group/plate pointer-events-auto w-fit"
        data-canvas-chrome="design"
        data-says="plate"
        data-open={opened || undefined}
        onPointerUp={(event) => {
          if (event.pointerType !== "mouse") setOpened((was) => !was);
        }}
      >
        <Toolbar aria-label={handWho(hand)}>
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  aria-pressed={followed}
                  data-pressed={followed || undefined}
                  onClick={() => store.getState().follow(followed ? null : hand.id)}
                  size="2xs"
                  variant="ghost"
                />
              }
            >
              <MateFace
                shape={plateFace?.shape}
                size={16}
                state="working"
                tint={plateFace?.tint ?? "sky"}
              />
              {/* Far out it says who in the fewest words, the piece a subagent draws; pointed at
                  or focused, its whole words. */}
              {far ? (
                <span className="group-hover/plate:hidden group-focus-within/plate:hidden">
                  {shortName}
                </span>
              ) : null}
              <span
                className={
                  far
                    ? "hidden items-center gap-1.5 group-hover/plate:flex group-focus-within/plate:flex"
                    : "contents"
                }
              >
                {plateName(hand)}
                {doing !== null ? (
                  <PlateDoing id={hand.id} words={doing} />
                ) : !idle || hand.writing ? null : (
                  <Text variant="meta">
                    {hand.waiting ? "waiting for its subagents" : "thinking"}
                  </Text>
                )}
              </span>
            </TooltipTrigger>
            <TooltipPopup>
              {followed ? `Stop following ${handWho(hand)}` : `Follow ${handWho(hand)}`}
            </TooltipPopup>
          </Tooltip>
          {stop === null ? null : (
            <span className="hidden group-focus-within/plate:flex group-hover/plate:flex pointer-coarse:group-data-[open]/plate:flex">
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button aria-label={stop.words} onClick={stop.run} size="2xs" variant="ghost" />
                  }
                >
                  <StopGlyph />
                  Stop
                </TooltipTrigger>
                <TooltipPopup>What is drawn stays</TooltipPopup>
              </Tooltip>
            </span>
          )}
        </Toolbar>
      </div>
    </Pointer>
  );
}

/** How far apart waiting pointers stand, one under the other, in the stage's pixels. */
const WAITING_GAP_PX = 44;
/** What the lowest of them keeps free at the canvas's foot: its own plate and the tools. */
const WAITING_FOOT_PX = 120;
/** How far right of the design a waiting pointer comes in from, in the stage's pixels. */
const WAITING_FROM_PX = 120;

/**
 * Somebody started who has not drawn yet (a subagent just begun, a Mate starting): its pointer
 * comes in from beside the design and waits there with its name, one under the other, until its
 * first write takes it to its screen.
 */
/**
 * Where a waiting pointer stands, in the world: beside the design's top right; under its bottom
 * left where the stage has no room beside it; on the blank page, under its words, while nothing is
 * drawn yet. Hands of a turn asked of one page wait beside that page, one under the other.
 */
function waitingSpot(
  s: DesignSession,
  hand: DesignHand,
  index: number,
): { x: number; y: number; zoom: number } {
  const zoom = s.view.zoom;
  const boxes = s.screens.flatMap((screen) => screenBox(s, screen) ?? []);
  if (boxes.length === 0 || nothingDrawn(s)) {
    const at = waitingOnSheet(firstSheetPlace(s), index);
    return { x: (at.x - s.view.x) / zoom, y: (at.y - s.view.y) / zoom, zoom };
  }
  const gap = (index * WAITING_GAP_PX) / zoom;
  const asked =
    s.doing?.conversation === hand.conversation && s.askedScreen !== null
      ? screenBox(s, s.askedScreen)
      : null;
  // Asked of one page: they wait beside it, one under the other, never on its words. Where a
  // panel leaves no room for their names beside it (the names would turn back onto the page and
  // lie on its photo), they wait under it, their names to the right.
  if (asked) {
    const beside = asked.x + asked.width + 40 / zoom;
    const roomBeside = (s.viewport.width - s.insetRight - CHIP_ROOM - s.view.x) / zoom;
    return beside <= roomBeside
      ? { x: beside, y: asked.y + gap, zoom }
      : { x: asked.x, y: asked.y + asked.height + 48 / zoom + gap, zoom };
  }
  const furthest = (s.viewport.width - s.insetRight - CHIP_ROOM - 16 - s.view.x) / zoom;
  const beside = Math.max(...boxes.map((box) => box.x + box.width)) + 40 / zoom;
  if (beside <= furthest)
    return { x: beside, y: Math.min(...boxes.map((box) => box.y)) + gap, zoom };
  // Under the pages where they end in view; else left of them where the stage has room for a
  // name; else over their top. Never on a page: a hand with no page known stands on none.
  const left = Math.min(...boxes.map((box) => box.x));
  const top = Math.min(...boxes.map((box) => box.y));
  const under = Math.max(...boxes.map((box) => box.y + box.height)) + 48 / zoom + gap;
  // Counted as they stand: another Mate's several as one plate.
  const after = gatherWaiting(s.waitingHands).length - 1 - index;
  const lowest =
    (s.viewport.height - s.insetBottom - WAITING_FOOT_PX - after * WAITING_GAP_PX - s.view.y) /
    zoom;
  if (under <= lowest) return { x: left, y: under, zoom };
  const leftOf = left - (CHIP_ROOM + 40) / zoom;
  if (s.view.x + leftOf * zoom >= s.insetLeft + 16) return { x: leftOf, y: top + gap, zoom };
  const over = top - (48 + (after + 1) * WAITING_GAP_PX) / zoom;
  if (s.view.y + over * zoom >= 16) return { x: left, y: over, zoom };
  // The pages fill the stage: at its foot, the least they hide there.
  return { x: (s.insetLeft + 16 - s.view.x) / zoom, y: lowest, zoom };
}

/**
 * The waiting hands as they stand: this Mate's each with its pointer; another Mate's, which tells
 * no page for them (an older Mate tells none), one plate a Mate, its first hand standing for all.
 */
function gatherWaiting(
  hands: ReadonlyArray<DesignHand>,
): ReadonlyArray<{ readonly hand: DesignHand; readonly count: number }> {
  const out: Array<{ hand: DesignHand; count: number }> = [];
  const byMate = new Map<string, { hand: DesignHand; count: number }>();
  for (const hand of hands) {
    const first = hand.mate === undefined ? undefined : byMate.get(hand.mate);
    if (first !== undefined) {
      first.count += 1;
      continue;
    }
    const one = { hand, count: 1 };
    if (hand.mate !== undefined) byMate.set(hand.mate, one);
    out.push(one);
  }
  return out;
}

function WaitingPointer({
  hand,
  count,
  index,
  handoff,
  spot,
  onPlateSize,
}: {
  readonly hand: DesignHand;
  /** How many of another Mate's hands it stands for. */
  readonly count: number;
  readonly index: number;
  readonly handoff: Map<string, { x: number; y: number }>;
  /** Where its plate stands among every plate on the stage (`placePlates`). */
  readonly spot: PlatePlace | undefined;
  readonly onPlateSize: (plate: string, size: { width: number; height: number }) => void;
}) {
  const pointer = useRef<PointerMotion>(null);
  const waitsAt = useDesignSession((s) => {
    const at = waitingSpot(s, hand, index);
    return `${String(Math.round(at.x))} ${String(Math.round(at.y))} ${String(at.zoom)}`;
  });
  useEffect(() => {
    const motion = pointer.current;
    if (!motion) return;
    const [x = 0, y = 0, zoom = 1] = waitsAt.split(" ").map(Number);
    if (motion.at() === null) motion.set(x + WAITING_FROM_PX / zoom, y);
    motion.glide(x, y, NEXT_GLIDE_MS);
  }, [waitsAt]);
  useEffect(
    () => () => {
      const at = pointer.current?.at();
      if (at) handoff.set(hand.id, at);
    },
    [hand.id, handoff],
  );
  const plateFace = readMateFace(hand.ofFace ?? hand.face);
  // The turn's own hand says what its working card says it does, a word held long enough to read.
  const waitingDoing = useHeldDoing(useHandDoing(hand));
  // Another Mate's: no page known, so no arrow; several, their count, as the head says them.
  const theirs = hand.mate !== undefined;
  const many = count > 1 ? `${hand.of ?? hand.name} · ${countWords(count, "subagent")}` : null;
  return (
    <Pointer
      bare={theirs}
      colour={`var(--zerops-mate-tint-${readMateFace(hand.face)?.tint ?? "sky"})`}
      label={
        many ??
        (hand.by === "subagent" && hand.of !== null
          ? `${hand.of}'s subagent ${hand.name}`
          : hand.name)
      }
      onPlateSize={(size) => onPlateSize(hand.id, size)}
      ref={pointer}
      spot={spot}
    >
      <div className="w-fit">
        <Toolbar aria-label={hand.name}>
          <span className="flex items-center gap-1.5 px-1.5 whitespace-nowrap">
            <MateFace
              shape={plateFace?.shape}
              size={16}
              state="working"
              tint={plateFace?.tint ?? "sky"}
            />
            {/* As the plate of a hand that drew says it: the name as its press does, then what
                it does, quieter. */}
            <span className="text-2xs font-medium text-foreground">{many ?? plateName(hand)}</span>
            {waitingDoing === null || many !== null ? null : (
              <PlateDoing id={hand.id} words={waitingDoing} />
            )}
          </span>
        </Toolbar>
      </div>
    </Pointer>
  );
}

/**
 * Whom the view follows, said by a thin frame round the stage in their colour (their name stands on
 * the top edge, `FollowingLabel`): a Mate's hand in its tint, a person in theirs. Escape, or a pan
 * or zoom of one's own, ends it.
 */
function FollowFrame({
  people,
  stage,
}: {
  readonly people: ReadonlyArray<RoomPerson>;
  readonly stage: HTMLElement | null;
}) {
  const store = useDesignSessionStore();
  const following = useDesignSession((s) => s.following);
  const hand = useDesignSession((s) => s.hands.find((one) => one.id === s.following) ?? null);
  // Escape anywhere on the stage, a press of its chrome focused or not, ends the following first.
  useEffect(() => {
    if (following === null || !stage) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      store.getState().follow(null);
    };
    stage.addEventListener("keydown", onKey, { capture: true });
    return () => stage.removeEventListener("keydown", onKey, { capture: true });
  }, [following, stage, store]);
  if (following === null) return null;
  const personId = followedPerson(following);
  const person = personId === null ? null : (people.find((one) => one.id === personId) ?? null);
  if (hand === null && person === null) return null;
  const name = hand ? handWho(hand) : person!.name;
  const face = hand ? readMateFace(hand.face) : null;
  return (
    <div
      aria-label={`Following ${name}`}
      className={
        person
          ? "pointer-events-none absolute inset-0 outline-1 -outline-offset-1 outline-person-to outline-solid"
          : "pointer-events-none absolute inset-0"
      }
      role="status"
      style={
        person
          ? ({ "--person-hue": personMark({ name: person.called }).hue } as CSSProperties)
          : {
              outline: `1px solid var(--zerops-mate-tint-${face?.tint ?? "sky"})`,
              outlineOffset: -1,
            }
      }
    />
  );
}

/**
 * Whom the view follows, said once, with their face, among what stands on the canvas's top edge
 * (`barGiveWay`'s notice: between the corner bars where it has room, else under them); a press of
 * it stops following, as Escape does.
 */
export function FollowingLabel() {
  const store = useDesignSessionStore();
  const following = useDesignSession((s) => s.following);
  const hand = useDesignSession((s) => s.hands.find((one) => one.id === s.following) ?? null);
  const people = use(RoomPeopleContext);
  if (following === null) return null;
  const personId = followedPerson(following);
  const person = personId === null ? null : (people.find((one) => one.id === personId) ?? null);
  if (hand === null && person === null) return null;
  const name = hand ? handWho(hand) : person!.name;
  const face = hand ? readMateFace(hand.face) : null;
  return (
    <Toolbar aria-label={`Following ${name}`}>
      <Button
        aria-label={`Stop following ${name}`}
        onClick={() => store.getState().follow(null)}
        size="2xs"
        variant="ghost"
      >
        {person ? (
          <SeatFace person={person} size={16} />
        ) : (
          <MateFace shape={face?.shape} size={16} state="working" tint={face?.tint ?? "sky"} />
        )}
        <Text variant="meta">Following {name} · Esc</Text>
      </Button>
    </Toolbar>
  );
}

/** While a hand is followed, the view glides calmly to hold where it writes. */
function keepInView(store: DesignSessionStore, hand: string, screen: string, box: Box) {
  const state = store.getState();
  const place = state.places.get(screen);
  if (state.following !== hand || !place) return;
  const { view, viewport } = state;
  const top = view.y + (place.y + box.y) * view.zoom;
  const bottom = view.y + (place.y + box.y + box.height) * view.zoom;
  const left = view.x + (place.x + box.x) * view.zoom;
  const width = viewport.width - state.insetRight;
  if (top > 80 && bottom < viewport.height - 120 && left > state.insetLeft && left < width - 160) {
    return;
  }
  // The walk's middle comes to the stage's middle, at the zoom the person chose.
  state.glideView({
    zoom: view.zoom,
    x: (state.insetLeft + width) / 2 - (place.x + box.x + box.width / 2) * view.zoom,
    y: viewport.height / 2 - (place.y + box.y + box.height / 2) * view.zoom,
  });
}

/**
 * Stops drawing: one turn at a time, or every one. A turn is a conversation's, the Mate's own or a
 * crewmate's: its subagents stop with it, so they stand under it rather than apart; one alone stops
 * at its own plate. What was written stays.
 */
export function StopMenu({
  hands,
  onStop,
}: {
  readonly hands: ReadonlyArray<DesignHand>;
  readonly onStop: (stop: DesignHandStop) => void;
}) {
  const turns = turnsOf(hands);
  return (
    <Menu>
      {/* The canvas's one stop says its word: a bare square beside faces reads as nothing. */}
      <MenuTrigger render={<Button aria-label="Stop drawing" size="xs" variant="ghost" />}>
        <StopGlyph />
        <span className="@max-md:sr-only">Stop</span>
      </MenuTrigger>
      <MenuPopup align="end">
        <MenuGroup>
          <MenuGroupLabel>What is drawn stays</MenuGroupLabel>
          {turns.map((turn) => (
            <MenuItem key={turn.conversation} onClick={() => onStop(turn)}>
              {stopWords(turn, hands)}
            </MenuItem>
          ))}
          {turns.length > 1 ? (
            <MenuItem
              onClick={() => {
                for (const turn of turns) onStop(turn);
              }}
            >
              Stop everyone
            </MenuItem>
          ) : null}
        </MenuGroup>
      </MenuPopup>
    </Menu>
  );
}

/** Stop, as the composer draws it: a filled square, never an empty box that reads as a checkbox. */
function StopGlyph() {
  return (
    <svg aria-hidden="true" fill="currentColor" viewBox="0 0 12 12">
      <rect height="8" rx="1.5" width="8" x="2" y="2" />
    </svg>
  );
}

/** The turns at work now, one per conversation: each stops whole, whoever of it draws or waits. */
function turnsOf(hands: ReadonlyArray<DesignHand>): ReadonlyArray<DesignHand> {
  const turns = new Map<string, DesignHand>();
  for (const hand of hands) {
    const turn = turns.get(hand.conversation);
    if (!turn || (turn.by === "subagent" && hand.by !== "subagent"))
      turns.set(hand.conversation, { ...hand, alone: null });
  }
  return [...turns.values()];
}

/** A stop, said as it stops: one subagent alone where it can be, else its turn, subagents and all. */
function stopWords(hand: DesignHand, hands: ReadonlyArray<DesignHand>): string {
  if (hand.alone !== null) return `Stop ${hand.name}`;
  const whose = hand.by === "subagent" ? (hand.of ?? hand.name) : hand.name;
  return hands.some((one) => one.by === "subagent" && one.conversation === hand.conversation)
    ? `Stop ${whose} and its subagents`
    : `Stop ${whose}`;
}

/** One face in the corner: a hand drawing a screen, or one waiting (`screen` null) at its spot. */
interface Worker {
  readonly key: string;
  readonly hand: DesignHand;
  readonly screen: string | null;
  /** Its place among the waiting pointers; -1 while it draws. */
  readonly index: number;
}

const whoKey = (hand: DesignHand): string => `${hand.by}\u0000${hand.of ?? ""}\u0000${hand.name}`;

/**
 * Everyone at work on the design now, each a press: a drawing hand's follows it, a waiting one's
 * (a turn or subagent that has not written yet) goes to where its pointer waits.
 */
function DrawingNow({
  barRef,
  hands,
  onStop,
  people,
  seat,
  view,
  waiting,
}: {
  readonly hands: ReadonlyArray<PlacedHand>;
  readonly onStop: ((stop: DesignHandStop) => void) | undefined;
  /** The people here, before the Mates: always shown, the way to each of them. */
  readonly people: ReadonlyArray<RoomPerson>;
  readonly view: ReactNode;
  readonly barRef: ((bar: HTMLElement | null) => void) | undefined;
  readonly seat: HTMLElement | null;
  /** Who is at work but has not written yet, each where its waiting pointer stands. */
  readonly waiting: ReadonlyArray<DesignHand>;
}) {
  const store = useDesignSessionStore();
  const following = useDesignSession((s) => s.following);
  const follow = useDesignSession((s) => s.follow);
  const nameOf = useDesignSession((s) => s.screenName);
  // Each who keeps the seat it first took, waiting or drawing: its first write never moves it.
  const [seats] = useState(() => new Map<string, number>());
  // One face per who at work now (a Mate, each subagent), in view or not: it comes and goes with
  // its hand, at the first screen it writes, or where it waits until it writes.
  const workers = useMemo(() => {
    const seen = new Map<string, Worker>();
    for (const hand of hands) {
      const key = whoKey(hand);
      if (!seen.has(key)) seen.set(key, { key, hand, screen: hand.screen, index: -1 });
    }
    waiting.forEach((hand, index) => {
      const key = whoKey(hand);
      if (!seen.has(key)) seen.set(key, { key, hand, screen: null, index });
    });
    for (const key of seen.keys()) if (!seats.has(key)) seats.set(key, seats.size);
    return [...seen.values()].toSorted((a, b) => seats.get(a.key)! - seats.get(b.key)!);
  }, [hands, seats, waiting]);
  // The canvas's one stop stands here while anyone is at work, drawing or still waiting, in view
  // or not: never a minute after the faces.
  // Another Mate's hands stop only at that Mate.
  const atWork = useMemo(
    () => [...hands, ...waiting].filter((hand) => hand.mate === undefined),
    [hands, waiting],
  );
  const stop = onStop && atWork.length > 0 ? <StopMenu hands={atWork} onStop={onStop} /> : null;
  // Where the corner bars are short of room (`barGiveWay`), the faces at work fold to the first
  // and how many more, as the people here do.
  const giveWay = use(BarGiveWay);
  const folded = giveWay >= FACES_FOLDED;
  // Shorter still, everybody is one face and how many more: whoever draws now in front, the list
  // behind it holds everybody, people and Mates.
  const together = giveWay >= ALL_FOLDED && people.length > 0 && workers.length > 0;
  const front = together ? (workers.find((worker) => worker.screen !== null) ?? workers[0]!) : null;
  const shownWorkers = front !== null ? [front] : folded ? workers.slice(0, 1) : workers;
  const moreWorkers =
    front !== null ? workers.filter((worker) => worker !== front) : folded ? workers.slice(1) : [];
  const morePeople = front !== null ? people : [];
  const more = moreWorkers.length + morePeople.length;
  const anyone = workers.length > 0 || people.length > 0 || stop !== null;
  // Nobody to show, nothing at all: never an empty bar.
  if (!anyone && (view === null || view === undefined)) return null;
  const goTo = (worker: Worker) => {
    const state = store.getState();
    const at = waitingSpot(state, worker.hand, worker.index);
    const { viewport, insetLeft, insetRight } = state;
    state.glideView({
      x: (insetLeft + viewport.width - insetRight) / 2 - at.x * at.zoom,
      y: viewport.height / 2 - at.y * at.zoom,
      zoom: at.zoom,
    });
  };
  // Drawn into its seat beside the corner bar, so the keys reach it right after that one.
  if (seat === null) return null;
  return createPortal(
    <div
      className="pointer-events-auto absolute top-3 z-1"
      data-canvas-chrome
      ref={barRef}
      // Stacked, it stands a row lower, under the corner bar, which is as tall as it is.
      style={{
        right: 12,
        ...(giveWay >= BARS_STACKED ? { translate: `0 calc(100% + ${String(BARS_APART)}px)` } : {}),
      }}
    >
      <Toolbar aria-label="Who is here, and the view" size="stage">
        {people.length === 0 || front !== null ? null : <RoomFaces people={people} />}
        {shownWorkers.map((worker) => {
          const { hand, screen } = worker;
          const face = readMateFace(hand.ofFace ?? hand.face);
          const on = screen !== null && following === hand.id;
          return (
            <Tooltip key={worker.key}>
              <TooltipTrigger
                render={
                  <Button
                    aria-label={
                      screen === null
                        ? `Go to ${hand.name}`
                        : on
                          ? `Stop following ${hand.name}`
                          : `Follow ${hand.name}`
                    }
                    aria-pressed={screen === null ? undefined : on}
                    data-pressed={on || undefined}
                    onClick={() => (screen === null ? goTo(worker) : follow(on ? null : hand.id))}
                    size="icon-sm"
                    variant="ghost"
                  />
                }
              >
                <MateFace
                  shape={face?.shape}
                  size={20}
                  state={screen === null ? "idle" : "working"}
                  tint={face?.tint ?? "sky"}
                />
              </TooltipTrigger>
              <TooltipPopup side="bottom">
                {handWho(hand)} · {screen === null ? "not drawing yet" : nameOf(screen)}
              </TooltipPopup>
            </Tooltip>
          );
        })}
        {more === 0 ? null : (
          <Menu>
            <MenuTrigger
              render={
                <Button
                  aria-label={`${String(more)} more here: ${[
                    ...morePeople.map((person) => person.name),
                    ...moreWorkers.map(({ hand }) => handWho(hand)),
                  ].join(", ")}`}
                  size="sm"
                  variant="ghost"
                />
              }
            >
              +{more}
            </MenuTrigger>
            <MenuPopup align="end">
              {morePeople.map((person) => {
                const on = following === followPersonId(person.id);
                return (
                  <MenuItem
                    key={person.id}
                    onClick={() => follow(on ? null : followPersonId(person.id))}
                  >
                    <SeatFace person={person} size={16} />
                    {on ? `Following ${person.name}` : person.name}
                  </MenuItem>
                );
              })}
              {moreWorkers.map((worker) => {
                const face = readMateFace(worker.hand.ofFace ?? worker.hand.face);
                return (
                  <MenuItem
                    key={worker.key}
                    onClick={() => (worker.screen === null ? goTo(worker) : follow(worker.hand.id))}
                  >
                    <MateFace
                      shape={face?.shape}
                      size={16}
                      state={worker.screen === null ? "idle" : "working"}
                      tint={face?.tint ?? "sky"}
                    />
                    {handWho(worker.hand)}
                  </MenuItem>
                );
              })}
            </MenuPopup>
          </Menu>
        )}
        {stop}
        {anyone && view ? (
          // On a narrow canvas the bar's own gaps part who is here from the view.
          <span className="contents @max-lg:hidden">
            <Separator className="mx-1 h-4" orientation="vertical" />
          </span>
        ) : null}
        {view}
      </Toolbar>
    </div>,
    seat,
  );
}
