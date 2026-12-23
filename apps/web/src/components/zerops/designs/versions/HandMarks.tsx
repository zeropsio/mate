/**
 * Who is drawing, on the canvas, each said once: a ring in the writer's tint around the screen
 * being written, outside it so nothing is covered, and one pointer per writer with its face and
 * name, which walks each of its writes as the frame draws it in and rests where it ended (over the
 * screen's corner until its first write lands); its chip follows it. In the canvas's corner stand
 * only the faces of those whose screen is out of view: the way to them.
 */
import { readMateFace } from "@t3tools/shared/mateFaces";
import type { Box } from "@t3tools/shared/design/model";
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";

import { countWords } from "@t3tools/shared/listWords";
import { SquareIcon } from "lucide-react";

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
import { Toolbar } from "~/components/ui/toolbar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { MateFace } from "~/components/zerops/primitives/MateFace";
import { prefersReducedMotion } from "~/lib/reducedMotion";

import { worldBox } from "../canvas/geometry";
import {
  screenBox,
  useDesignSession,
  useDesignSessionStore,
  useScreenBox,
  type DesignSessionStore,
  type FrameWalk,
  type PlacedHand,
} from "../designSession";
import { Pointer, type PointerMotion } from "../people/Pointer";
import type { DesignRoom, RoomPoint } from "~/zerops/designs/designRoom";
import {
  RoomFaces,
  RoomMarks,
  useFollowPerson,
  useRoomPeople,
  useSayHere,
  useWordsKept,
  type HandRests,
} from "../people/RoomMarks";
import { walkBounds, walkEnd, walkPath } from "../people/walkPath";

/** How far the ring stands outside its screen, in the stage's pixels. */
const RING_ROOM = 1;

const tintOf = (hand: PlacedHand) => readMateFace(hand.face)?.tint ?? "sky";

/** Who a hand is, in words: a subagent says whose. */
export function handWho(hand: PlacedHand): string {
  if (hand.by === "subagent" && hand.of !== null) return `${hand.of}'s subagent ${hand.name}`;
  return hand.name;
}

export const HandMarks = memo(function HandMarks({
  onStop,
  room,
}: {
  /** Stops a hand's turn, its subagents with it; what it wrote stays. Absent: no stop here. */
  readonly onStop?: ((hand: PlacedHand) => void) | undefined;
  /** Everyone else who has the design open; absent: nobody is met here. */
  readonly room?: DesignRoom | undefined;
}) {
  const hands = useDesignSession((s) => s.hands);
  const store = useDesignSessionStore();
  const walkers = useWalksToHands(store);
  const lastWalk = useRef(new Map<string, number>()).current;
  const recent = useRecentlyWalked(store, lastWalk);
  // What the room hears of this canvas, and whom it shows.
  const anchor = useRef<HTMLSpanElement>(null);
  const rests = useRef<HandRests>(new Map()).current;
  const [restsChanged, setRestsChanged] = useState(0);
  const onRest = useCallback(
    (hand: string, point: RoomPoint) => {
      const was = rests.get(hand);
      if (was && was.s === point.s && was.x === point.x && was.y === point.y) return;
      rests.set(hand, point);
      setRestsChanged((count) => count + 1);
    },
    [rests],
  );
  useSayHere(room, anchor, hands, rests, restsChanged);
  const people = useRoomPeople(room);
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
  // Pointers near each other at a small zoom give way: only the one writing now keeps its name;
  // the others stand as their arrow and face, named under the hand.
  const compactKey = useDesignSession((s) => {
    const at = drawn.flatMap((hand) => {
      const rest = rests.get(hand.id);
      const place = s.places.get(hand.screen);
      return rest && place
        ? [
            {
              hand,
              x: s.view.x + (place.x + rest.x) * s.view.zoom,
              y: s.view.y + (place.y + rest.y) * s.view.zoom,
            },
          ]
        : [];
    });
    // Of pointers whose names would touch, the one writing latest keeps its name.
    const rank = (hand: PlacedHand) => (hand.writing ? 1e12 : 0) + (lastWalk.get(hand.id) ?? 0);
    return at
      .filter((one) =>
        at.some(
          (other) =>
            other !== one &&
            Math.abs(other.x - one.x) < CHIP_ROOM &&
            Math.abs(other.y - one.y) < CHIP_CLEAR &&
            (rank(other.hand) > rank(one.hand) ||
              (rank(other.hand) === rank(one.hand) && other.hand.id < one.hand.id)),
        ),
      )
      .map((one) => one.hand.id)
      .join("\n");
  });
  const compact = useMemo(() => new Set(compactKey.split("\n")), [compactKey]);
  const [followingPerson, followPerson] = useFollowPerson(people, anchor);
  useWordsKept(people);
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
      {drawn.map((hand) => (
        <HandPointer
          compact={compact.has(hand.id)}
          hand={hand}
          key={hand.id}
          onRest={onRest}
          walkers={walkers}
        />
      ))}
      <span hidden ref={anchor} />
      <RoomMarks people={people} />
      <DrawingNow
        hands={hands}
        onStop={onStop}
        people={
          people.length === 0 ? null : (
            <RoomFaces following={followingPerson} onFollow={followPerson} people={people} />
          )
        }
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
/** How far apart, up and down, two pointers' chips stand clear of each other. */
const CHIP_CLEAR = 30;

/** How long a screen counts as being written after its last walked change. */
const WRITTEN_LINGER_MS = 2400;

/**
 * Screens whose file changed under a turn a moment ago: a writer whose calls do not name the file
 * (a shell write) is writing there all the same.
 */
function useRecentlyWalked(
  store: DesignSessionStore,
  lastWalk: Map<string, number>,
): ReadonlySet<string> {
  const [recent, setRecent] = useState<ReadonlySet<string>>(() => new Set());
  useEffect(() => {
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const off = store.getState().onWalk((screen) => {
      const writer = store.getState().writerOf(screen);
      if (writer === null) return;
      lastWalk.set(writer, performance.now());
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
        }, WRITTEN_LINGER_MS),
      );
    });
    return () => {
      off();
      for (const timer of timers.values()) clearTimeout(timer);
    };
  }, [lastWalk, store]);
  return recent;
}

/**
 * Every walked change goes to the pointer of whoever wrote it (`writerOf`); a change nobody's turn
 * made (a person's) walks no pointer. Nothing is kept: a walk is a moment, the file is the record.
 */
function useWalksToHands(store: DesignSessionStore) {
  const walkers = useRef(new Map<string, WalkTo>());
  useEffect(
    () =>
      store.getState().onWalk((screen, walk) => {
        const hand = store.getState().writerOf(screen);
        if (hand) walkers.current.get(hand)?.(screen, walk);
      }),
    [store],
  );
  return walkers.current;
}

/**
 * A writer's pointer: it waits over its screen's far corner until its first write lands, then
 * walks each write as the frame draws it (new elements in reading order, colours, typed words)
 * and rests where the write ended. Its chip is the press that follows it.
 */
function HandPointer({
  hand,
  walkers,
  onRest,
  compact,
}: {
  readonly hand: PlacedHand;
  /** Among others close by: its arrow and face alone, its name under the hand. */
  readonly compact: boolean;
  readonly walkers: Map<string, WalkTo>;
  /** Where it now rests on its screen, for the others in the room. */
  readonly onRest: (hand: string, point: RoomPoint) => void;
}) {
  const store = useDesignSessionStore();
  const pointer = useRef<PointerMotion>(null);
  const place = useScreenBox(hand.screen);
  const followed = useDesignSession((s) => s.following === hand.id);
  // Where it rests, on which screen and from that screen's corner: a screen moved carries it.
  const rest = useRef<{ screen: string; x: number; y: number } | null>(null);

  useEffect(() => {
    const walkTo: WalkTo = (screen, walk) => {
      const motion = pointer.current;
      const path = walkPath(walk.steps, { x: 0, y: 0, width: 0, height: 0 });
      const end = walkEnd(path);
      if (!motion || !end) return;
      rest.current = { screen, ...end };
      onRest(hand.id, { s: screen, x: Math.round(end.x), y: Math.round(end.y) });
      const origin = () => store.getState().places.get(screen) ?? { x: 0, y: 0 };
      if (walk.animated && !prefersReducedMotion()) motion.walk(path, origin);
      else motion.set(origin().x + end.x, origin().y + end.y);
      // Followed, the view glides once to hold the whole walk, never step by step.
      const bounds = walkBounds(path);
      if (bounds && store.getState().following === hand.id)
        keepInView(store, hand.id, screen, bounds);
    };
    walkers.set(hand.id, walkTo);
    return () => {
      walkers.delete(hand.id);
    };
  }, [hand.id, onRest, store, walkers]);

  // Until a write lands on its screen, it waits over the screen's far corner.
  useEffect(() => {
    const motion = pointer.current;
    if (!motion || !place) return;
    const resting = rest.current;
    if (resting && resting.screen === hand.screen) {
      motion.set(place.x + resting.x, place.y + resting.y);
      return;
    }
    rest.current = null;
    onRest(hand.id, { s: hand.screen, x: Math.round(place.width), y: 0 });
    const corner = { x: place.x + place.width, y: place.y };
    if (motion.at() === null) motion.set(corner.x, corner.y);
    else motion.glide(corner.x, corner.y);
  }, [hand.id, hand.screen, onRest, place]);

  const face = readMateFace(hand.face);
  const roomRight = (x: number) => {
    const { view, viewport, insetRight } = store.getState();
    return view.x + x * view.zoom < viewport.width - insetRight - CHIP_ROOM;
  };
  return (
    <Pointer
      colour={`var(--zerops-mate-tint-${tintOf(hand)})`}
      label={handWho(hand)}
      ref={pointer}
      roomRight={roomRight}
    >
      <div className="pointer-events-auto w-fit" data-canvas-chrome>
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
              <MateFace shape={face?.shape} size={16} state="working" tint={face?.tint ?? "sky"} />
              {compact ? null : hand.name}
            </TooltipTrigger>
            <TooltipPopup>
              {followed ? `Stop following ${handWho(hand)}` : `Follow ${handWho(hand)}`}
            </TooltipPopup>
          </Tooltip>
        </Toolbar>
      </div>
    </Pointer>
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
 * crewmate's: its subagents stop with it, so they stand under it rather than apart. What was
 * written stays.
 */
function StopMenu({
  hands,
  onStop,
}: {
  readonly hands: ReadonlyArray<PlacedHand>;
  readonly onStop: (hand: PlacedHand) => void;
}) {
  const turns = new Map<string, { lead: PlacedHand; subagents: number }>();
  for (const hand of hands) {
    const turn = turns.get(hand.conversation);
    if (!turn)
      turns.set(hand.conversation, { lead: hand, subagents: hand.by === "subagent" ? 1 : 0 });
    else {
      if (turn.lead.by === "subagent" && hand.by !== "subagent") turn.lead = hand;
      if (hand.by === "subagent") turn.subagents += 1;
    }
  }
  const whose = (lead: PlacedHand) => (lead.by === "subagent" ? (lead.of ?? lead.name) : lead.name);
  return (
    <Menu>
      <MenuTrigger render={<Button aria-label="Stop drawing" size="icon-sm" variant="ghost" />}>
        <SquareIcon aria-hidden />
      </MenuTrigger>
      <MenuPopup align="end">
        <MenuGroup>
          <MenuGroupLabel>What is drawn stays</MenuGroupLabel>
          {[...turns.values()].map(({ lead, subagents }) => (
            <MenuItem key={lead.conversation} onClick={() => onStop(lead)}>
              {subagents === 0
                ? `Stop ${whose(lead)}`
                : `Stop ${whose(lead)} and ${countWords(subagents, "subagent")}`}
            </MenuItem>
          ))}
          {turns.size > 1 ? (
            <MenuItem
              onClick={() => {
                for (const { lead } of turns.values()) onStop(lead);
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

/** Everyone drawing now, each a press that follows them. */
function DrawingNow({
  hands,
  onStop,
  people,
}: {
  readonly hands: ReadonlyArray<PlacedHand>;
  readonly onStop: ((hand: PlacedHand) => void) | undefined;
  /** The people here, before the Mates: always shown, the way to each of them. */
  readonly people: ReactNode;
}) {
  const following = useDesignSession((s) => s.following);
  const follow = useDesignSession((s) => s.follow);
  const inset = useDesignSession((s) => s.insetRight);
  const nameOf = useDesignSession((s) => s.screenName);
  // Which screens are out of view, as one word: a pan re-renders this only when one comes or goes.
  const away = useDesignSession((s) => {
    const { view, viewport } = s;
    const out: string[] = [];
    for (const hand of s.hands) {
      const box = screenBox(s, hand.screen);
      if (!box) continue;
      const left = view.x + box.x * view.zoom;
      const top = view.y + box.y * view.zoom;
      const seen =
        left < viewport.width - s.insetRight &&
        left + box.width * view.zoom > s.insetLeft &&
        top < viewport.height &&
        top + box.height * view.zoom > 0;
      if (!seen && !out.includes(hand.screen)) out.push(hand.screen);
    }
    return out.join("\n");
  });
  // One face per who, at the first screen they write that is out of view.
  const writers = useMemo(() => {
    const screens = new Set(away === "" ? [] : away.split("\n"));
    const seen = new Map<string, PlacedHand>();
    for (const hand of hands) {
      if (!screens.has(hand.screen)) continue;
      const key = `${hand.by}\u0000${hand.of ?? ""}\u0000${hand.name}`;
      if (!seen.has(key)) seen.set(key, hand);
    }
    return [...seen.values()];
  }, [hands, away]);
  if (writers.length === 0 && people === null) return null;
  return (
    <div
      className="pointer-events-auto absolute top-3"
      data-canvas-chrome
      style={{ right: 12 + inset }}
    >
      <Toolbar aria-label="Here and drawing" size="stage">
        {people}
        {writers.map((hand) => {
          const face = readMateFace(hand.face);
          const on = following === hand.id;
          const where = nameOf(hand.screen);
          return (
            <Tooltip key={hand.id}>
              <TooltipTrigger
                render={
                  <Button
                    aria-label={on ? `Stop following ${hand.name}` : `Follow ${hand.name}`}
                    aria-pressed={on}
                    data-pressed={on || undefined}
                    onClick={() => follow(on ? null : hand.id)}
                    size="icon-sm"
                    variant="ghost"
                  />
                }
              >
                <MateFace
                  shape={face?.shape}
                  size={20}
                  state="working"
                  tint={face?.tint ?? "sky"}
                />
              </TooltipTrigger>
              <TooltipPopup side="bottom">
                {handWho(hand)} · {where}
              </TooltipPopup>
            </Tooltip>
          );
        })}
        {onStop && hands.length > 0 ? <StopMenu hands={hands} onStop={onStop} /> : null}
      </Toolbar>
    </div>
  );
}
