/**
 * The others on the canvas, through the design's room (`DesignRoom`): each person's pointer with
 * their name, what they selected (a thin outline in their colour) and the text they type in ("Mira
 * is typing here", on the element, before anyone's words are at stake), what they drag and the
 * box they draw out, both riding their pointer as it plays here (`personHand`). It says the
 * person's own the same way: the pointer and its path wherever it moves on the canvas, the
 * selection, the text being typed, what is dragged or drawn out.
 * Never oneself; nothing is kept. The other Mates' hands come as each Mate tells them to the room
 * (`useMatesDrawing`), and are drawn as the canvas's own hands are.
 */
import { runsOf } from "@t3tools/shared/design/edit";
import type { Box, NodeId, WordRun } from "@t3tools/shared/design/model";
import type { OpStep } from "@t3tools/shared/design/ops";
import { readScreen } from "@t3tools/shared/design/tree";
import { clashWords, names, takenWords } from "./clashLines";
import {
  fileSaid,
  heardOf,
  mateSaid,
  momentSaid,
  ofSeat,
  wentApart,
  type FileHeard,
} from "./fileLine";
import {
  createContext,
  memo,
  use,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type Ref,
  type RefObject,
} from "react";

import { Button } from "~/components/ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { Text } from "~/components/ui/text";
import { Toolbar } from "~/components/ui/toolbar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { personMark } from "~/components/zerops/primitives/person.logic";
import { prefersReducedMotion } from "~/lib/reducedMotion";

import { BarGiveWay, FACES_FOLDED } from "../canvas/barGiveWay";
import { boxBetween, toWorld, worldBox, worldPoint } from "../canvas/geometry";
import {
  screenBox,
  useDesignSession,
  useDesignSessionStore,
  useScreenBox,
  followedPerson,
  followPersonId,
  type BringBackOffer,
  type DesignSession,
  type DesignSessionStore,
  type PageHeld,
} from "../designSession";
import type { ToFrame } from "../frame/protocol";
import type { PlatePlace } from "./placePlates";
import { Pointer, type PointerMotion } from "./Pointer";
import { personHand, type PersonHand } from "./personHand";
import { hearPath, playedOut, playNewest, stepPlayback, type HandPlayback } from "./handPlayback";
import { valuesAt } from "./handLooks";
import { textMark, textsSeen, type TextsSeen } from "./roomNames";
import { lineNow, type Typing, type Typist } from "./heardLine";
import { TOLD_STANDS_MS } from "./toldOnce";
import { changedBy } from "./whoWrote";
import { wordsAfterOwn, wordsTakenLine, wordsTakenOver, type OwnWords } from "./wordsKept";
import {
  hereChanges,
  laidOf,
  savedOf,
  CHOICE_IDS_MOST,
  PULL_PAGES_MOST,
  laidSaid,
  MAX_TYPED,
  seatNames,
  stepsSaid,
  type DesignRoom,
  type RoomChoice,
  type RoomElements,
  type RoomHere,
  type RoomPerson,
  lookSaid,
  madeSaid,
  pointerSaid,
  type RoomPoint,
  type RoomMade,
  type RoomValues,
  type RoomView,
} from "~/zerops/designs/designRoom";
import { formatMateFace } from "@t3tools/shared/mateFaces";

import type { MateHandsHere } from "./matesHands";
import { SeatFace } from "./SeatFace";
import { elementOfId, idOfElement } from "../elementIds";

/** The least time between two of the person's own words to the room: about 20 a second. */
const SAY_EVERY_MS = 50;
/** The path a pointer says: a little more than two words, so one folded or lost loses none. */
const PATH_MS = 120;
/** The least time between two points of the path said: about one a frame. */
const PATH_STEP_MS = 15;
/** How long a box drawn and let go stands, waiting for what it made to be said. */
const BOX_WAITS_MADE_MS = 400;
/** The most a person's whole here is said as, in bytes: HQ refuses past 2 KiB. */
const HERE_MOST_BYTES = 1900;
/** How long what a change made or took away is said: the others' pages hold it long before. */
const MADE_SAID_MS = 10_000;
/** The values that show a thing made, as the others draw it before their page holds it. */
const MADE_SHOWN = [
  "background-color",
  "border-radius",
  "border",
  "opacity",
  "rotate",
  "color",
  "font-size",
  "font-weight",
] as const;
/** The least time between two values of a drag said: the others pass through those between. */
const LOOK_STEP_MS = 40;
/**
 * How long the Mate's words of a file's happenings gather before they are said together, one note
 * for all that came close together.
 */
const CLASH_WINDOW_MS = 1_500;

type Clash = FileHeard["mate"][number];

/** A thing as both tellers name it: its id, else what it is called. */
const thingOf = (one: { readonly id?: string | undefined; readonly label: string }) =>
  one.id ?? one.label;

/** A step as the told lines key it. */
const stepKey = (step: { readonly seat: string; readonly clock: number }) =>
  `${step.seat}:${String(step.clock)}`;
/** When a change's moved elements stand where they go (the frame eases them 240 ms). */
const SETTLED_MS = 320;

/** The people in the room, for every part of the canvas that shows them: heard once, by the canvas. */
export const RoomPeopleContext = createContext<ReadonlyArray<RoomPerson>>([]);

/** Their elements as this canvas names them now, each left out while its text is not here yet. */
function namedHere(
  person: RoomPerson,
  seen: TextsSeen,
  store: DesignSessionStore,
  /** Each person's elements as last found, by the mark of this canvas's text they were found in. */
  found: Map<string, { readonly mark: string; readonly n: ReadonlyArray<NodeId> }>,
): RoomPerson {
  const { sel, typing, drag, look, ...rest } = person.here;
  const here: { -readonly [K in keyof RoomHere]: RoomHere[K] } = rest;
  // The mark stays: it says whether their text is this canvas's own (a change of theirs is not here
  // yet). Until it is, the same elements of theirs stand as last found, while this text stands.
  const name = <T extends RoomElements>(
    member: string,
    elements: T | null | undefined,
  ): T | null => {
    const key = `${person.id}\u0000${member}`;
    if (!elements) {
      found.delete(key);
      return null;
    }
    const text = store.getState().files.get(elements.s)?.text;
    const mark = text === undefined ? "" : textMark(text);
    const n = seen.now(store, elements.s, elements.h, elements.n);
    if (n !== null) found.set(key, { mark, n });
    const last = found.get(key);
    const named = n ?? (last && last.mark === mark && mark !== "" ? last.n : null);
    return named === null ? null : ({ ...elements, n: named } as T);
  };
  // A choice said by ids is named by them: its text may not be here yet, its elements are. One
  // not named here yet (a thing just made that this page does not hold) is kept without elements:
  // its text is said, and what stands in for the thing wears the outline and the words typed.
  const byIds = <T extends RoomChoice>(member: string, chosen: T | null | undefined) => {
    const nodes = chosen?.i?.map((id) => nodeOfId(store, chosen.s, id));
    const named =
      chosen && nodes?.every((node) => node !== null)
        ? { ...chosen, n: nodes as ReadonlyArray<NodeId> }
        : name(member, chosen);
    return named ?? (chosen ? { ...chosen, n: [] } : null);
  };
  const nowSel = byIds("sel", sel);
  if (nowSel) here.sel = nowSel;
  const nowTyping = byIds("typing", typing);
  if (nowTyping) here.typing = nowTyping;
  const nowDrag = name("drag", drag);
  if (nowDrag) here.drag = nowDrag;
  // Each element of a look by itself, by its id where said: the text it was named in may not be
  // here yet (an arrow's press changes it), its element is. One this page does not hold yet is
  // kept by its id alone (`""`): what was just made stands in for it, and the look plays on that.
  if (look) {
    const named = look.n.map((node, index) => {
      const id = look.i?.[index];
      return (
        (id === undefined
          ? seen.now(store, look.s, look.h, [node])?.[0]
          : nodeOfId(store, look.s, id)) ?? ""
      );
    });
    if (look.i !== undefined || named.some((node) => node !== ""))
      here.look = { ...look, n: named };
  }
  return { ...person, here };
}

const namesSomething = (person: RoomPerson) =>
  Boolean(
    person.here.sel ??
    person.here.typing ??
    person.here.drag ??
    person.here.look ??
    person.here.made ??
    person.here.gone,
  );

/**
 * The people in the room, as it last said, their elements named as this canvas names them: the
 * room names each in its sender's text, which this canvas may not hold yet or hold a later one of.
 */
export function useRoomPeople(
  room: DesignRoom | undefined,
  store: DesignSessionStore,
): ReadonlyArray<RoomPerson> {
  const [people, setPeople] = useState<ReadonlyArray<RoomPerson>>([]);
  const [seen] = useState(textsSeen);
  useEffect(() => {
    if (!room) return;
    let heard: ReadonlyArray<RoomPerson> = [];
    const found = new Map<string, { readonly mark: string; readonly n: ReadonlyArray<NodeId> }>();
    const name = () => setPeople(heard.map((person) => namedHere(person, seen, store, found)));
    seen.keep(store.getState().files, null);
    const unsubscribe = store.subscribe((state, previous) => {
      if (state.files === previous.files) return;
      seen.keep(state.files, previous.files);
      if (heard.some(namesSomething)) name();
    });
    const unhear = room.hear((seats) => {
      heard = seatNames(seats, room.reader(), room.mateOf);
      name();
    });
    return () => {
      unsubscribe();
      unhear();
    };
  }, [room, seen, store]);
  return room ? people : [];
}

const NO_MATES_DRAWING: ReadonlyArray<MateHandsHere> = [];

/**
 * The other Mates drawing in the design, as each tells the room, named and faced as the canvas
 * knows them; never the canvas's own Mate, whose hands it reads itself, nor one it cannot name.
 */
export function useMatesDrawing(room: DesignRoom | undefined): ReadonlyArray<MateHandsHere> {
  const [mates, setMates] = useState<ReadonlyArray<MateHandsHere>>(NO_MATES_DRAWING);
  useEffect(() => {
    if (!room?.hearHands) return;
    const unhear = room.hearHands((told) => {
      const own = room.reader().mateId;
      const here = told.flatMap(({ mate, hands }): ReadonlyArray<MateHandsHere> => {
        const known = mate === own ? null : room.mateOf(mate);
        return known === null
          ? []
          : [
              {
                mate,
                name: known.name,
                face:
                  known.shape === undefined
                    ? known.tint
                    : formatMateFace({ tint: known.tint, shape: known.shape }),
                hands,
              },
            ];
      });
      setMates(here.length === 0 ? NO_MATES_DRAWING : here);
    });
    return () => {
      unhear();
      setMates(NO_MATES_DRAWING);
    };
  }, [room]);
  return mates;
}

export const personHue = (person: RoomPerson) =>
  personMark({ name: person.called, picture: person.picture }).hue;

/** The screen nearest a world point (the one it is on, else the closest), with its box. */
function nearestScreen(store: DesignSessionStore, x: number, y: number) {
  const state = store.getState();
  let nearest: { s: string; box: Box; far: number } | null = null;
  for (const screen of state.screens) {
    const box = screenBox(state, screen);
    if (!box) continue;
    const far = Math.hypot(
      Math.max(box.x - x, 0, x - box.x - box.width),
      Math.max(box.y - y, 0, y - box.y - box.height),
    );
    if (nearest === null || far < nearest.far) nearest = { s: screen, box, far };
    if (far === 0) break;
  }
  return nearest;
}

/**
 * A world point as the room says it: from the screen it is on, else the nearest one, so a pointer
 * between pages stands where it is on every canvas.
 */
function onScreen(store: DesignSessionStore, x: number, y: number): RoomPoint | null {
  const nearest = nearestScreen(store, x, y);
  return nearest === null
    ? null
    : { s: nearest.s, x: Math.round(x - nearest.box.x), y: Math.round(y - nearest.box.y) };
}

/** Where the person looks: the middle of the room the bars and cards leave, and the zoom. */
export function lookingAt(store: DesignSessionStore): RoomView | null {
  const { view, viewport, insetLeft, insetRight } = store.getState();
  const middle = toWorld(view, {
    x: (insetLeft + viewport.width - insetRight) / 2,
    y: viewport.height / 2,
  });
  const at = onScreen(store, middle.x, middle.y);
  return at === null ? null : { ...at, z: Math.round(view.zoom * 1000) / 1000 };
}

/**
 * Says the person's own here to the room: what changed only, at most every `SAY_EVERY_MS`, the
 * pointer only while it moves.
 */
export function useSayHere(room: DesignRoom | undefined, stage: HTMLElement | null) {
  const store = useDesignSessionStore();
  /** A box drawn and let go goes when what it made is said, or after a while. */
  const boxEnds = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const tell = useMemo(() => (room === undefined ? null : tellerOf(room)), [room]);
  useEffect(() => (tell ? () => tell.stop() : undefined), [tell]);
  // The person's steps go to the others as they are made; theirs are drawn here (`hearSteps`).
  useEffect(() => (tell ? store.getState().tellSteps(tell.steps) : undefined), [tell, store]);
  useEffect(() => room?.hearSteps?.((steps) => store.getState().hearSteps(steps)), [room, store]);

  // The pointer, in the screen's own pixels, wherever it moves on the canvas (from the nearest
  // screen), with the path it took since a little before the last word; and where it rests on the
  // page as the view moves under it (a zoom, a pan, following someone).
  useEffect(() => {
    if (!tell || !stage) return;
    let at: { x: number; y: number } | null = null;
    /** The hand's recent path in the world, oldest first, on this page's clock. */
    let trail: Array<{ t: number; x: number; y: number }> = [];
    const say = (time: number) => {
      if (at === null) return;
      const world = toWorld(store.getState().view, at);
      const point = { t: time, x: world.x, y: world.y };
      // One point a frame or so: a later one in the same moment takes the newest's place.
      const before = trail.at(-2);
      if (before !== undefined && time - before.t < PATH_STEP_MS) trail[trail.length - 1] = point;
      else trail.push(point);
      // The path since a little more than two words ago, from the point just before it.
      const from = trail.findIndex((one) => one.t >= time - PATH_MS);
      if (from > 1) trail = trail.slice(from - 1);
      const screen = nearestScreen(store, world.x, world.y);
      tell.want({
        p:
          screen === null
            ? null
            : pointerSaid(
                screen.s,
                trail.map((one) => ({
                  t: Math.round(one.t),
                  x: Math.round(one.x - screen.box.x),
                  y: Math.round(one.y - screen.box.y),
                })),
              ),
      });
    };
    const move = (event: PointerEvent) => {
      // One hand: a second finger (a pinch on a phone) is never said as a jump to it and back.
      if (!event.isPrimary) return;
      const rect = stage.getBoundingClientRect();
      at = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      say(event.timeStamp);
    };
    const leave = () => {
      at = null;
      trail = [];
      tell.want({ p: null });
    };
    stage.addEventListener("pointermove", move);
    stage.addEventListener("pointerleave", leave);
    const unsubscribe = store.subscribe((state, previous) => {
      if (state.view !== previous.view) say(performance.now());
    });
    return () => {
      stage.removeEventListener("pointermove", move);
      stage.removeEventListener("pointerleave", leave);
      unsubscribe();
    };
  }, [tell, stage, store]);

  // Where the person looks, for whoever follows them.
  useEffect(() => {
    if (!tell) return;
    const say = () => tell.want({ v: lookingAt(store) });
    say();
    let was = store.getState();
    return store.subscribe((state) => {
      if (state.view === was.view && state.places === was.places) return;
      was = state;
      say();
    });
  }, [tell, store]);

  // What is selected and what is typed in, the words as they are typed.
  useEffect(() => {
    if (!tell) return;
    let words: string | null = null;
    let typingId: number | null = null;
    let stopTyping: (() => void) | null = null;
    /**
     * The page's words for the element since the field opened, oldest first: its saves change this
     * page before they reach the others', which lay the typing from the newest they hold.
     */
    let since: string[] = [];
    /** The words typed, with what the typing changed of the page's: within the room's bound. */
    const typedSaid = (screen: string, node: NodeId) => {
      const laid = pageWordsOf(store, screen, node);
      if (laid !== null && since.at(-1) !== laid) since = [...since, laid];
      const t = words;
      if (t === null || t.length > MAX_TYPED) return {};
      const f = laid === null ? null : laidSaid(laid, t);
      if (f === null || t.length + f[2].length > MAX_TYPED) return { t };
      const k = since.slice(0, -1).map((one) => laidSaid(one, t));
      const bytes = k.reduce((sum, one) => sum + one[2].length, t.length + f[2].length);
      return k.length === 0 || bytes > MAX_TYPED ? { t, f } : { t, f, k };
    };
    const say = () => {
      const { selection, editingText } = store.getState();
      tell.want({
        sel:
          selection.kind === "nodes"
            ? {
                s: selection.screen,
                n: selection.nodes.slice(0, 24),
                ...markOf(store, selection.screen),
                ...idsOf(store, selection.screen, selection.nodes),
              }
            : null,
        typing:
          editingText && !editingText.gone
            ? {
                s: editingText.screen,
                n: [editingText.node],
                ...markOf(store, editingText.screen),
                ...idsOf(store, editingText.screen, [editingText.node]),
                ...typedSaid(editingText.screen, editingText.node),
              }
            : null,
      });
    };
    const listen = () => {
      const { editingText } = store.getState();
      const id = editingText && !editingText.gone ? editingText.id : null;
      if (id === typingId) return;
      stopTyping?.();
      stopTyping = null;
      words = null;
      typingId = id;
      since = [];
      if (!editingText || id === null) return;
      stopTyping =
        store
          .getState()
          .frame(editingText.screen)
          ?.typing((message) => {
            if (message.kind !== "typed") return;
            words = wordsOf(message.html);
            say();
          }) ?? null;
    };
    listen();
    say();
    let was = store.getState();
    const unsubscribe = store.subscribe((state) => {
      // A change of the text names its elements anew: they are said again with its mark.
      if (
        state.selection === was.selection &&
        state.editingText === was.editingText &&
        state.files === was.files
      )
        return;
      was = state;
      listen();
      say();
    });
    return () => {
      unsubscribe();
      stopTyping?.();
    };
  }, [tell, store]);

  // A page held by its bottom edge, how tall, while it goes.
  useEffect(() => {
    if (!tell) return;
    let was = store.getState().sizing;
    return store.subscribe((state) => {
      if (state.sizing === was) return;
      was = state.sizing;
      tell.want({ size: was && { s: was.screen, h: Math.round(was.height) } });
    });
  }, [tell, store]);

  // What is dragged, by how far, while it goes; the box drawn out, from where it was pressed.
  useEffect(() => {
    if (!tell) return;
    let was = store.getState().drag;
    return store.subscribe((state) => {
      if (state.drag === was) return;
      const before = was;
      was = state.drag;
      const drag = state.drag;
      const from = drag?.kind === "marquee" || drag?.kind === "draw" ? drag.from : null;
      const corner = from === null ? null : onScreen(store, from.x, from.y);
      // A box drawn into a thing stands where it was let go until the thing made is said
      // (`made`, which takes the box away), so the others' outline becomes the thing itself.
      if (corner === null && before?.kind === "draw") {
        const start = onScreen(store, before.from.x, before.from.y);
        const end = start && worldOf(store, start);
        if (start && end) {
          clearTimeout(boxEnds.current);
          boxEnds.current = setTimeout(() => tell.want({ box: null }), BOX_WAITS_MADE_MS);
          tell.want({
            box: {
              ...start,
              k: before.tool === "ellipse" ? "o" : "d",
              e: [
                Math.round(start.x + before.to.x - end.x),
                Math.round(start.y + before.to.y - end.y),
              ],
            },
            drag: null,
            pull: null,
          });
          return;
        }
      }
      tell.want({
        box:
          corner === null
            ? null
            : {
                ...corner,
                k:
                  drag?.kind === "marquee"
                    ? "m"
                    : drag?.kind === "draw" && drag.tool === "ellipse"
                      ? "o"
                      : "d",
              },
        drag:
          drag?.kind === "move"
            ? {
                s: drag.screen,
                n: drag.nodes.slice(0, 24),
                ...markOf(store, drag.screen),
                x: Math.round(drag.by.x),
                y: Math.round(drag.by.y),
              }
            : null,
        pull:
          drag?.kind === "screens"
            ? {
                p: drag.screens.slice(0, PULL_PAGES_MOST),
                x: Math.round(drag.by.x),
                y: Math.round(drag.by.y),
              }
            : null,
      });
    });
  }, [tell, store]);

  // What the hand changes, value by value as it goes (a size, a radius, a colour dragged, arrows
  // pressed), with the values just before: a picture for the others, never a change.
  useEffect(() => {
    if (!tell) return;
    let was = store.getState().handLook;
    let said: Array<{ t: number; values: ReadonlyArray<RoomValues> }> = [];
    let gesture = "";
    return store.subscribe((state) => {
      const look = state.handLook;
      if (look === was) return;
      was = look;
      if (!look || look.ended === "dropped") {
        said = [];
        gesture = "";
        tell.want({ look: null });
        return;
      }
      const key = `${look.screen}\n${look.nodes.join(" ")}\n${String(look.eased)}`;
      if (key !== gesture) said = [];
      gesture = key;
      if (look.ended === null) {
        const point = { t: Math.round(look.at), values: look.values };
        // A drag's values one a frame or so; every press its own.
        const before = said.at(-2);
        if (look.eased && before !== undefined && point.t - before.t < LOOK_STEP_MS)
          said[said.length - 1] = point;
        else said.push(point);
        said = said.filter((one) => one.t >= point.t - PATH_MS);
      }
      tell.want({
        look: lookSaid(
          look.screen,
          look.nodes,
          said,
          look.eased,
          look.ended === "kept",
          markOf(store, look.screen),
          look.nodes.map((node) => idOfNode(store, look.screen, node)),
        ),
      });
    });
  }, [tell, store]);

  // What a change of the hand made or took away, said at once: the others show it before their
  // page holds it. What was made is said once its page has drawn it, by its box and look.
  useEffect(() => {
    if (!tell) return;
    let was = store.getState().handMade;
    let quiet: ReturnType<typeof setTimeout> | undefined;
    let live = true;
    const unsubscribe = store.subscribe((state) => {
      const change = state.handMade;
      if (change === was || !change) return;
      was = change;
      const t = Math.round(change.at);
      clearTimeout(quiet);
      quiet = setTimeout(() => tell.want({ made: null, gone: null }), MADE_SAID_MS);
      tell.want({
        gone:
          change.gone.length === 0 ? null : { s: change.screen, t, i: change.gone.slice(0, 24) },
        ...(change.made.length === 0 ? { made: null } : {}),
      });
      if (change.made.length === 0) return;
      const nodes = change.made.flatMap((id) => {
        const node = nodeOfId(store, change.screen, id);
        return node === null ? [] : [{ id, node }];
      });
      void state
        .wake(change.screen)
        .then((port) => port?.looks(nodes.map(({ node }) => node)))
        .then((looks) => {
          if (!live || !looks || store.getState().handMade !== change) return;
          const m = nodes.flatMap(({ id, node }) => {
            const look = looks.find((one) => one.node === node);
            if (!look) return [];
            const v = Object.fromEntries(
              MADE_SHOWN.flatMap((name) => {
                const value =
                  name === "border-radius"
                    ? look.style["border-top-left-radius"]
                    : name === "border"
                      ? `${look.style["border-top-width"] ?? "0px"} ${look.style["border-top-style"] ?? "none"} ${look.style["border-top-color"] ?? ""}`.trim()
                      : look.style[name];
                return value === undefined || value.length > 64 ? [] : [[name, value] as const];
              }),
            );
            const words = pageWordsOf(store, change.screen, node)?.slice(0, 120);
            const { x, y, width, height } = look.box;
            const left = Number.parseFloat(look.style.left ?? "");
            const top = Number.parseFloat(look.style.top ?? "");
            return [
              {
                i: id,
                b: [Math.round(x), Math.round(y), Math.round(width), Math.round(height)] as const,
                ...(Number.isFinite(left) && Number.isFinite(top)
                  ? { p: [Math.round(left), Math.round(top)] as const }
                  : {}),
                v,
                ...(words ? { w: words } : {}),
              },
            ];
          });
          clearTimeout(boxEnds.current);
          tell.want({
            made: m.length === 0 ? null : madeSaid({ s: change.screen, t, m }),
            box: null,
          });
        });
    });
    return () => {
      live = false;
      clearTimeout(quiet);
      unsubscribe();
    };
  }, [tell, store]);
}

/** A few chosen elements' ids, so another page names them before it holds this text. */
const idsOf = (store: DesignSessionStore, screen: string, nodes: ReadonlyArray<NodeId>) => {
  if (nodes.length > CHOICE_IDS_MOST) return {};
  const ids = nodes.map((node) => idOfNode(store, screen, node));
  return ids.every((id) => id !== null) ? { i: ids as ReadonlyArray<string> } : {};
};

/** The mark of the screen's text its elements are named in now. */
const markOf = (store: DesignSessionStore, screen: string) => {
  const text = store.getState().files.get(screen)?.text;
  return text === undefined ? {} : { h: textMark(text) };
};

/** The words of what the frame says is typed (tags and words, parsed inert): its text alone. */
const wordsOf = (html: string) =>
  new DOMParser().parseFromString(`<div>${html}</div>`, "text/html").body.textContent ?? "";

/** An element's words as this canvas's page has them, as a field's text reads them. */
function pageWordsOf(store: DesignSessionStore, screen: string, node: NodeId): string | null {
  const session = store.getState();
  const text = session.files.get(screen)?.text;
  const tree = session.tree(screen);
  if (text === undefined || !tree?.nodes.has(node)) return null;
  const letters = (runs: ReadonlyArray<WordRun>): string =>
    runs
      .map((run) => (typeof run === "string" ? run : "break" in run ? "" : letters(run.runs)))
      .join("");
  return letters(runsOf(text, tree, node));
}

/** What the person says to one room: only what changed since it last spoke, at most every tick. */
function tellerOf(room: DesignRoom) {
  let said: RoomHere = {};
  let wanted: RoomHere = {};
  /** Steps made since the last word, the newest of each stamp: sent before what is said with them. */
  const steps = new Map<string, OpStep>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let last = 0;
  const soon = () => {
    timer ??= setTimeout(flush, Math.max(0, SAY_EVERY_MS - (performance.now() - last)));
  };
  const flush = () => {
    timer = null;
    if (steps.size > 0) {
      for (const word of stepsSaid([...steps.values()])) room.saySteps?.(word);
      steps.clear();
      last = performance.now();
    }
    // Within HQ's bound for a person's whole here: what was made goes as plain boxes, then not.
    if (JSON.stringify(wanted).length > HERE_MOST_BYTES && wanted.made)
      wanted = {
        ...wanted,
        made: { ...wanted.made, m: wanted.made.m.map(({ i, b }) => ({ i, b })) },
      };
    if (JSON.stringify(wanted).length > HERE_MOST_BYTES) wanted = { ...wanted, made: null };
    const changes = hereChanges(said, wanted);
    if (!changes) return;
    said = wanted;
    last = performance.now();
    room.say(changes);
  };
  return {
    want: (here: RoomHere) => {
      wanted = { ...wanted, ...here };
      soon();
    },
    steps: (made: ReadonlyArray<OpStep>) => {
      for (const step of made) steps.set(`${step.seat}:${String(step.clock)}`, step);
      soon();
    },
    stop: () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
    },
  };
}

/** The world point of a point on a screen, or null while that screen is not on the canvas. */
const worldOf = (store: DesignSessionStore, point: RoomPoint) => {
  const place = store.getState().places.get(point.s);
  return place ? { x: place.x + point.x, y: place.y + point.y } : null;
};

/** Each person's hand on this canvas, by person, heard from what they say (`personHand`). */
const HandsContext = createContext<(person: string) => PersonHand>(() => personHand());

/**
 * Each person's hand, fed their pointer as they say it, before anything that moves with it reads
 * it; a person gone takes theirs along.
 */
function useHands(people: ReadonlyArray<RoomPerson>): (person: string) => PersonHand {
  const store = useDesignSessionStore();
  const [hands] = useState(() => new Map<string, PersonHand>());
  // A person's hand is there from their first render on: what moves with it holds it at once.
  const [handOf] = useState(() => (person: string) => {
    let hand = hands.get(person);
    if (!hand) {
      hand = personHand();
      hands.set(person, hand);
    }
    return hand;
  });
  useLayoutEffect(() => {
    const placeOf = (screen: string) => store.getState().places.get(screen);
    for (const person of people) handOf(person.id).hear(person.here.p ?? null, placeOf);
    for (const [id, hand] of hands) {
      if (people.some((person) => person.id === id)) continue;
      hand.stop();
      hands.delete(id);
    }
  }, [people, hands, handOf, store]);
  useEffect(
    () => () => {
      for (const hand of hands.values()) hand.stop();
    },
    [hands],
  );
  return handOf;
}

/**
 * A person's pointer: it plays their hand as it went, wherever it goes on the canvas; it fades
 * out as they leave the canvas and in where they come back.
 */
const PersonPointer = memo(function PersonPointer({
  person,
  spot,
  onPlateSize,
}: {
  readonly person: RoomPerson;
  /** Where its plate stands among every plate on the stage (`placePlates`). */
  readonly spot: PlatePlace | undefined;
  readonly onPlateSize: (plate: string, size: { width: number; height: number }) => void;
}) {
  const hand = use(HandsContext)(person.id);
  const pointer = useRef<PointerMotion>(null);
  useEffect(() => {
    const draw = (at: { x: number; y: number } | null) => {
      if (at) pointer.current?.set(at.x, at.y);
    };
    draw(hand.at());
    return hand.listen(draw);
  }, [hand]);
  const here = person.here.p != null;
  // Leaving, its plate fades where it stood.
  const [kept, keep] = useState(spot);
  if (spot && spot !== kept) keep(spot);
  return (
    <Pointer
      hue={personHue(person)}
      label={person.name}
      onPlateSize={(size) => onPlateSize(personPlate(person.id), size)}
      ref={pointer}
      spot={here ? spot : kept ? { ...kept, away: true } : GONE}
    >
      <Toolbar aria-label={person.name}>
        <span className="flex items-center gap-1 px-1 whitespace-nowrap">
          <SeatFace person={person} size={16} />
          <Text variant="meta">{person.name}</Text>
        </span>
      </Toolbar>
    </Pointer>
  );
});

/** A pointer whose person left the canvas: out of sight where it was. */
const GONE: PlatePlace = {
  side: "right",
  above: false,
  lane: 0,
  shift: { x: 0, y: 0 },
  away: true,
};

/**
 * Boxes of elements on a screen, as this canvas's frame draws them (where they are written, never
 * where somebody's drag shows them), asked again as it changes. Other elements have none until
 * their boxes are in: an outline never stands where something else is.
 */
function useBoxes(
  screen: string | null,
  nodes: ReadonlyArray<NodeId>,
  /** Asked again whenever this changes too: the words typed in them. */
  again = "",
): ReadonlyArray<Measured> {
  const store = useDesignSessionStore();
  const drawn = useDesignSession((s) => (screen === null ? 0 : (s.drawn.get(screen) ?? 0)));
  const key = screen === null || nodes.length === 0 ? "" : `${screen}\n${nodes.join("\n")}`;
  const [boxes, setBoxes] = useState<{
    readonly key: string;
    readonly boxes: ReadonlyArray<Measured>;
  }>({
    key: "",
    boxes: [],
  });
  useEffect(() => {
    if (key === "") return;
    const [page = "", ...named] = key.split("\n");
    let live = true;
    // Someone's choice on a page that is its picture wakes it; the boxes last measured stand.
    const ask = () =>
      void store
        .getState()
        .wake(page)
        .then((port) => port?.looks(named))
        .then((looks) => {
          if (live && looks)
            setBoxes({
              key,
              boxes: looks.map((look) => ({
                ...look.box,
                node: look.node,
                left: Number.parseFloat(look.style.left ?? ""),
                top: Number.parseFloat(look.style.top ?? ""),
              })),
            });
        });
    ask();
    // Moved elements ease to their place: asked again once they stand there.
    const settled = setTimeout(ask, SETTLED_MS);
    return () => {
      live = false;
      clearTimeout(settled);
    };
  }, [drawn, key, store, again]);
  return boxes.key === key ? boxes.boxes : NO_BOXES;
}

const NO_BOXES: ReadonlyArray<Measured> = [];

/** An element's box as this canvas's frame measured it, with its `left` and `top` then. */
interface Measured extends Box {
  readonly node: NodeId;
  readonly left: number;
  readonly top: number;
}

/**
 * Where a measured element stands with values somebody's hand gives it now (`RoomLook`): their
 * size as said, moved by what their `left` and `top` moved since it was measured.
 */
const lookedBox = (measured: Measured, values: RoomValues | undefined): Box => {
  const number = (name: string) => Number.parseFloat(values?.[name] ?? "");
  const width = number("width");
  const height = number("height");
  const left = number("left");
  const top = number("top");
  return {
    x:
      measured.x +
      (Number.isFinite(left) && Number.isFinite(measured.left) ? left - measured.left : 0),
    y:
      measured.y + (Number.isFinite(top) && Number.isFinite(measured.top) ? top - measured.top : 0),
    width: Number.isFinite(width) ? width : measured.width,
    height: Number.isFinite(height) ? height : measured.height,
  };
};

/** What others let go stands here this long: over any text of the page that does not hold it. */
const LOOK_STANDS_MS = 10_000;
/** What others made, or took away, stands so this long at most, waiting for their change. */
const MADE_STANDS_MS = 10_000;
/** A thing made stays over the page's own while the frame draws that in. */
const STAND_IN_AFTER_MS = 700;
/** A gap this long between two values a hand said is the hand holding still. */
const LOOK_STILL_MS = 100;
/** Room a press's step keeps past the quickest a word came: a word waits up to a tick at HQ. */
const PRESS_ROOM_MS = 50;
/** The most a press's lateness shrinks from one word to the next: a step never comes visibly early. */
const PRESS_EASE_MS = 4;
/** A drag let go stands where it was dropped until its change comes, at most this long. */
const LANDING_MS = 5_000;
/** Words typed stand as typed until their change comes, at most this long. */
const WORDS_LANDING_MS = 8_000;

/** Tells a screen's frame, waking it when it is a picture. */
function postTo(store: DesignSessionStore, screen: string, message: ToFrame) {
  const port = store.getState().frame(screen);
  if (port) port.post(message);
  else
    void store
      .getState()
      .wake(screen)
      .then((woken) => woken?.post(message));
}

/** The person's outline and name stand off by the offset their drag shows, in the world's pixels. */
function standOff(held: RefObject<HTMLDivElement | null>, x: number, y: number) {
  held.current?.style.setProperty("translate", `calc(${x}px * var(--vz)) calc(${y}px * var(--vz))`);
}

/** Elements somebody carries on one screen: what their outline stands on meanwhile. */
interface Carried {
  readonly s: string;
  readonly n: ReadonlyArray<NodeId>;
}

/**
 * What a person drags, travelling on this canvas while it goes: the elements in their frame and
 * the person's outline (`held`) ride their hand, frame by frame on its clock, held where they took
 * hold of it. Let go, it rides on to where the hand let go, then stands there until the change
 * that holds it is in (`landed`, the outline's measure, moves), or a while.
 */
function useCarried(
  person: RoomPerson,
  held: RefObject<HTMLDivElement | null>,
  setCarried: (carried: Carried | null) => void,
  /** Where the outline's elements are measured: it moves once the dropped change is in. */
  landed: string,
) {
  const store = useDesignSessionStore();
  const hand = use(HandsContext)(person.id);
  const drag = person.here.drag ?? null;
  const carry = useRef<{
    s: string;
    n: ReadonlyArray<NodeId>;
    /** Where the hand holds it, in the world: the hand's place less the offset said with it. */
    grab: { x: number; y: number } | null;
    /** The offset said last. */
    target: { x: number; y: number };
    /** Riding the hand: how to stop. */
    riding: (() => void) | null;
    /** Let go: when, on the hand's clock; it rides until the hand's playback is there. */
    dropAt: number | null;
    landing: { at: string; timer: ReturnType<typeof setTimeout> } | null;
  } | null>(null);
  const show = (x: number, y: number) => standOff(held, x, y);
  const say = (one: NonNullable<typeof carry.current>, x: number, y: number, landing = false) =>
    postTo(store, one.s, {
      kind: "carried",
      who: person.id,
      moves: Object.fromEntries(one.n.map((node) => [node, [x, y] as const])),
      ...(landing ? { landing } : {}),
    });
  const unride = (one: NonNullable<typeof carry.current>) => {
    one.riding?.();
    one.riding = null;
  };
  const end = () => {
    const one = carry.current;
    if (!one) return;
    unride(one);
    if (one.landing) clearTimeout(one.landing.timer);
    postTo(store, one.s, { kind: "carried", who: person.id, moves: {} });
    show(0, 0);
    carry.current = null;
    setCarried(null);
  };
  /** Stands where it was let go until the page holds the move. */
  const land = (one: NonNullable<typeof carry.current>) => {
    unride(one);
    const { target } = one;
    say(one, target.x, target.y, true);
    show(target.x, target.y);
    one.landing = { at: landed, timer: setTimeout(end, LANDING_MS) };
  };
  const screen = drag?.s ?? null;
  const names = drag?.n.join(" ") ?? "";
  const x = drag?.x ?? 0;
  const y = drag?.y ?? 0;
  useEffect(() => {
    let one = carry.current;
    if (!drag) {
      // Let go: it stands at the last place said until the page holds the move; a drop that
      // changed nothing (their text is this canvas's own) goes home at once, as on theirs.
      if (!one || one.landing || one.dropAt !== null) return;
      const text = store.getState().files.get(one.s)?.text;
      const mark = person.here.sel?.h;
      if (text !== undefined && mark !== undefined && mark === textMark(text)) {
        end();
        return;
      }
      const clock = hand.clock();
      if (!one.riding || !clock || clock.play >= clock.newest) land(one);
      else one.dropAt = clock.newest;
      return;
    }
    if (one && one.s !== drag.s) {
      end();
      one = null;
    }
    if (!one) {
      one = {
        s: drag.s,
        n: drag.n,
        grab: null,
        target: { x: 0, y: 0 },
        riding: null,
        dropAt: null,
        landing: null,
      };
      carry.current = one;
    }
    if (one.landing) {
      clearTimeout(one.landing.timer);
      one.landing = null;
    }
    one.dropAt = null;
    // The same elements named anew (a change of the text meanwhile) go on where they are.
    if (one.n.join(" ") !== names) one.n = drag.n;
    setCarried({ s: one.s, n: one.n });
    one.target = { x, y };
    const pointer = person.here.p;
    const place = pointer ? store.getState().places.get(pointer.s) : undefined;
    one.grab = pointer && place ? { x: place.x + pointer.x - x, y: place.y + pointer.y - y } : null;
    const current = one;
    const ride = (at: { x: number; y: number } | null) => {
      const clock = hand.clock();
      if (current.dropAt !== null && (!clock || clock.play >= current.dropAt)) {
        land(current);
        return;
      }
      const offset =
        at && current.grab
          ? { x: at.x - current.grab.x, y: at.y - current.grab.y }
          : current.target;
      say(current, offset.x, offset.y);
      show(offset.x, offset.y);
    };
    if (!current.grab || prefersReducedMotion()) {
      unride(current);
      ride(null);
      return;
    }
    current.riding ??= hand.listen(ride);
    ride(hand.at());
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the drag is read by its screen, names and offset
  }, [screen, names, x, y]);
  // The dropped change is in, measured: the elements and the outline stand where it put them,
  // before the next picture is painted.
  useLayoutEffect(() => {
    const one = carry.current;
    if (one?.landing && one.landing.at !== landed) end();
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- only a new measure ends a landing
  }, [landed]);
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- once, as the person goes
  useEffect(() => () => end(), []);
}

/**
 * A hold of pages by another person's hand, played on this canvas as their hand goes: it rides
 * the played pointer from where it took them, as a carried thing does (`held` gives what is shown
 * for an offset, in the canvas's pixels). Let go, it stands as it was let go until what it moves
 * (`stands`) stands otherwise here, the change in, or a while; then the pages stand as they are.
 */
function useRidden(
  person: RoomPerson,
  /** Which hold of theirs: one each, at once. */
  which: string,
  said: { readonly pages: ReadonlyArray<string>; readonly x: number; readonly y: number } | null,
  held: (pages: ReadonlyArray<string>, by: { x: number; y: number }) => PageHeld,
  /** What of the pages the change moves, as this canvas holds it: their places, their heights. */
  stands: (state: DesignSession, page: string) => string,
) {
  const store = useDesignSessionStore();
  const hand = use(HandsContext)(person.id);
  const who = `${person.id}\u0000${which}`;
  const ride = useRef<{
    pages: ReadonlyArray<string>;
    /** Where the hand holds them, in the world: its place less the offset said with it. */
    grab: { x: number; y: number } | null;
    target: { x: number; y: number };
    riding: (() => void) | null;
    /** Let go: when, on the hand's clock; it rides until the hand's playback is there. */
    dropAt: number | null;
    /** Let go and standing: until the change is in, or the while is over. */
    landing: { stop: () => void } | null;
  } | null>(null);
  const shows = (pages: ReadonlyArray<string>, by: { x: number; y: number } | null) =>
    store.getState().pull(who, by === null ? null : { pages, held: held(pages, by) });
  const unride = (one: NonNullable<typeof ride.current>) => {
    one.riding?.();
    one.riding = null;
  };
  const end = () => {
    const one = ride.current;
    if (!one) return;
    unride(one);
    one.landing?.stop();
    ride.current = null;
    shows(one.pages, null);
  };
  const land = (one: NonNullable<typeof ride.current>) => {
    unride(one);
    shows(one.pages, one.target);
    // As long as a thing made waits for the page that holds it: the same saves bring both.
    const timer = setTimeout(end, MADE_STANDS_MS);
    // The change is in once what it moves stands otherwise here, by value: places and heights are
    // worked out anew at every change of the design, the same values in new objects.
    const before = one.pages.map((page) => stands(store.getState(), page));
    const stop = store.subscribe((state) => {
      if (one.pages.some((page, at) => stands(state, page) !== before[at])) end();
    });
    one.landing = {
      stop: () => {
        clearTimeout(timer);
        stop();
      },
    };
  };
  const pages = said?.pages.join("\u0000") ?? "";
  const x = said?.x ?? 0;
  const y = said?.y ?? 0;
  useEffect(() => {
    let one = ride.current;
    if (!said) {
      if (!one || one.landing || one.dropAt !== null) return;
      const clock = hand.clock();
      if (!one.riding || !clock || clock.play >= clock.newest) land(one);
      else one.dropAt = clock.newest;
      return;
    }
    if (one && one.pages.join("\u0000") !== pages) {
      end();
      one = null;
    }
    if (!one) {
      one = {
        pages: said.pages,
        grab: null,
        target: { x: 0, y: 0 },
        riding: null,
        dropAt: null,
        landing: null,
      };
      ride.current = one;
    }
    if (one.landing) {
      one.landing.stop();
      one.landing = null;
    }
    one.dropAt = null;
    one.target = { x, y };
    // Where the hand took them, in the world: its pointer is said from where its page stands.
    const pointer = person.here.p;
    const place = pointer ? store.getState().places.get(pointer.s) : undefined;
    one.grab = pointer && place ? { x: place.x + pointer.x - x, y: place.y + pointer.y - y } : null;
    const current = one;
    const follow = (at: { x: number; y: number } | null) => {
      const clock = hand.clock();
      if (current.dropAt !== null && (!clock || clock.play >= current.dropAt)) {
        land(current);
        return;
      }
      shows(
        current.pages,
        at && current.grab
          ? { x: at.x - current.grab.x, y: at.y - current.grab.y }
          : current.target,
      );
    };
    if (!current.grab || prefersReducedMotion()) {
      unride(current);
      follow(null);
      return;
    }
    current.riding ??= hand.listen(follow);
    follow(hand.at());
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the hold is read by its pages and offset
  }, [pages, x, y]);
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- once, as the person goes
  useEffect(() => () => end(), []);
}

/**
 * Pages a person pulls by their names, travelling on this canvas as their hand goes, with all that
 * stands on them (`heldPageBox`); let go, they stand there until this canvas's places of them move.
 */
function usePulled(person: RoomPerson) {
  const pull = person.here.pull ?? null;
  useRidden(
    person,
    "pull",
    pull && { pages: pull.p, x: pull.x, y: pull.y },
    (_, by) => by,
    (state, page) => {
      const place = state.places.get(page);
      return place ? `${String(place.x)},${String(place.y)}` : "";
    },
  );
}

/**
 * A page a person holds by its bottom edge, as tall on this canvas as their hand makes it; let go,
 * it stands so until this canvas's height of it moves (the height is in).
 */
function useSized(person: RoomPerson) {
  const store = useDesignSessionStore();
  const size = person.here.size ?? null;
  // The page's height as their hand took it: the hand's way down from there makes it taller.
  const from = useRef<{ s: string; h: number } | null>(null);
  if (size === null) {
    if (from.current !== null && !store.getState().pulled.has(from.current.s)) from.current = null;
  } else if (from.current?.s !== size.s) {
    const box = screenBox(store.getState(), size.s);
    from.current = box ? { s: size.s, h: box.height } : null;
  }
  const start = from.current;
  useRidden(
    person,
    "size",
    size && start ? { pages: [size.s], x: 0, y: size.h - start.h } : null,
    (_, by) => ({ x: 0, y: 0, height: Math.max(1, Math.round((start?.h ?? 0) + by.y)) }),
    (state, page) => String(state.heights.get(page) ?? ""),
  );
}

/**
 * Things others just made, standing on this canvas until its page holds them (`PersonMade`), by
 * id: a look on one this page does not hold yet plays on it (`useLooked`).
 */
const StandInsContext = createContext<Map<string, (values: RoomValues) => void>>(new Map());

/** A value in the page's pixels as it shows on the stage at the view's zoom. */
const zoomed = (value: string) =>
  /^-?[\d.]+px$/u.test(value) ? `calc(${value} * var(--vz))` : value;

/**
 * What a person's change just made, standing where it stands on their page (its box, its fill,
 * radius, words) until this page holds it by its id and has drawn it in, then gone in one frame:
 * the page's own is the same thing in the same place. A while at most (`MADE_STANDS_MS`). What
 * they change of it meanwhile shows on it (`StandInsContext`).
 */
function PersonMade({ person }: { readonly person: RoomPerson }) {
  const made = person.here.made ?? null;
  return made === null ? null : (
    <MadeOnce key={`${made.s}\u0000${String(made.t)}`} made={made} person={person} />
  );
}

function MadeOnce({ made, person }: { readonly made: RoomMade; readonly person: RoomPerson }) {
  const store = useDesignSessionStore();
  const standIns = use(StandInsContext);
  const place = useScreenBox(made.s);
  const text = useDesignSession((s) => s.files.get(made.s));
  const drawn = useDesignSession((s) => s.drawn.get(made.s) ?? 0);
  /** Ids this page holds and has drawn in: their stand-in goes once the drawing in is done. */
  const [held, setHeld] = useState<ReadonlySet<string>>(() => new Set());
  const [over, setOver] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setOver(true), MADE_STANDS_MS);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    const now = made.m.filter((one) => !held.has(one.i) && nodeOfId(store, made.s, one.i) !== null);
    if (now.length === 0) return;
    // Drawn in by the frame meanwhile (an easing of its own): the stand-in stays over it until done.
    const timer = setTimeout(
      () => setHeld((was) => new Set([...was, ...now.map((one) => one.i)])),
      STAND_IN_AFTER_MS,
    );
    return () => clearTimeout(timer);
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- asked again as the page changes
  }, [text, drawn]);
  if (!place || over) return null;
  return (
    <>
      {made.m.map((one) =>
        held.has(one.i) ? null : (
          <StandIn
            chosen={person.here.sel?.s === made.s && person.here.sel.n.length === 0}
            hue={personHue(person)}
            key={one.i}
            one={one}
            place={place}
            standIns={standIns}
            typed={typedIn(person, made.s, one.i)}
          />
        ),
      )}
    </>
  );
}

/** The words a person types in a thing of theirs standing in here, as they type them. */
const typedIn = (person: RoomPerson, screen: string, id: string): string | undefined => {
  const typing = person.here.typing;
  return typing?.s === screen && typing.i?.[0] === id ? typing.t : undefined;
};

function StandIn({
  one,
  place,
  standIns,
  hue,
  chosen,
  typed,
}: {
  /** The words they type in it now: they stand for its first words, kept as they leave it. */
  readonly typed: string | undefined;
  /** It is what the person has chosen: their outline is on it, moving with it. */
  readonly chosen: boolean;
  readonly one: RoomMade["m"][number];
  readonly place: { readonly x: number; readonly y: number };
  readonly standIns: Map<string, (values: RoomValues) => void>;
  readonly hue: number;
}) {
  const element = useRef<HTMLDivElement>(null);
  // Left, their last words stay in it until the page's own stands here.
  const [kept, keep] = useState(typed);
  if (typed !== undefined && typed !== kept) keep(typed);
  const [x, y, width, height] = one.b;
  useEffect(() => {
    const box = { x: place.x + x, y: place.y + y, width, height };
    /** Every value said of it so far, the latest of each: one look sets its size, the next its place. */
    let now: RoomValues = {};
    let soon = 0;
    // A frame later, as the page's own frame paints what it is told: the thing over it, its
    // outline and the page's own element go together.
    const show = (said: RoomValues) => {
      cancelAnimationFrame(soon);
      soon = requestAnimationFrame(() => apply(said));
    };
    const apply = (said: RoomValues) => {
      const shape = element.current;
      if (!shape) return;
      now = { ...now, ...said };
      const values = now;
      const number = (name: string) => Number.parseFloat(values[name] ?? "");
      const at = { ...box };
      if (Number.isFinite(number("width"))) at.width = number("width");
      if (Number.isFinite(number("height"))) at.height = number("height");
      if (one.p && Number.isFinite(number("left"))) at.x = box.x + number("left") - one.p[0];
      if (one.p && Number.isFinite(number("top"))) at.y = box.y + number("top") - one.p[1];
      Object.assign(shape.style, worldBox(at));
      for (const [name, value] of Object.entries(said)) {
        if (["width", "height", "left", "top"].includes(name)) continue;
        shape.style.setProperty(name, value === null ? null : zoomed(value));
      }
    };
    standIns.set(one.i, show);
    return () => {
      cancelAnimationFrame(soon);
      if (standIns.get(one.i) === show) standIns.delete(one.i);
    };
  }, [one, place.x, place.y, x, y, width, height, standIns]);
  const style: Record<string, string> = Object.fromEntries(
    Object.entries(one.v ?? {}).flatMap(([name, value]) =>
      value === null
        ? []
        : [[name.replace(/-([a-z])/gu, (_, c: string) => c.toUpperCase()), zoomed(value)]],
    ),
  );
  return (
    <div
      className={`pointer-events-none absolute top-0 left-0 overflow-hidden ${chosen ? "ring-2 ring-person-to" : ""}`}
      ref={element}
      style={
        {
          ...worldBox({ x: place.x + x, y: place.y + y, width, height }),
          // Too big to say: a calm plain box in its place, in their colour.
          "--person-hue": hue,
          ...(one.v === undefined ? { outline: "1px solid var(--color-person-to)" } : style),
        } as CSSProperties
      }
    >
      {kept ?? one.w}
    </div>
  );
}

/**
 * What a person's change just took away: gone here at once, until this page no longer holds it,
 * or back after a while if the change never comes (`MADE_STANDS_MS`). Once this page has let go of
 * it that change is in: the same thing on a later page is one brought back, and shows.
 */
function useGone(person: RoomPerson) {
  const store = useDesignSessionStore();
  const gone = person.here.gone ?? null;
  const files = useDesignSession((s) => (gone ? s.files.get(gone.s) : undefined));
  const who = `${person.id}\u0000gone`;
  const since = useRef<{ key: string; at: number; held: boolean; done: boolean } | null>(null);
  useEffect(() => {
    const tell = (screen: string, looks: Record<NodeId, RoomValues>) =>
      store.getState().frame(screen)?.post({ kind: "carried", who, moves: {}, looks });
    if (!gone) {
      if (since.current) {
        const [screen = ""] = since.current.key.split("\n");
        tell(screen, {});
      }
      since.current = null;
      return;
    }
    const key = `${gone.s}\n${String(gone.t)}`;
    if (since.current?.key !== key)
      since.current = { key, at: performance.now(), held: false, done: false };
    const hold = since.current;
    const nodes = gone.i.flatMap((id) => nodeOfId(store, gone.s, id) ?? []);
    if (nodes.length > 0) hold.held = true;
    else if (hold.held) hold.done = true;
    const late = hold.done || performance.now() - hold.at > MADE_STANDS_MS;
    tell(
      gone.s,
      late ? {} : Object.fromEntries(nodes.map((node) => [node, { display: "none" }] as const)),
    );
    if (nodes.length === 0 || late) return;
    // Back if the change never comes: asked once more when the while is over.
    const timer = setTimeout(
      () => tell(gone.s, {}),
      MADE_STANDS_MS - (performance.now() - hold.at),
    );
    return () => clearTimeout(timer);
  }, [gone, files, store, who]);
}

/**
 * What a person changes by hand, shown on this canvas's page while they do it (`RoomLook`): the
 * values they said, played on their hand's clock as their pointer is (a drag's passing through
 * those between, each press at its moment), never written; on a thing just made that this page
 * does not hold yet, on what stands in for it. Let go into a change, the last values stand a
 * while: hidden while this page is a text they have said since (`sel`, `look`), which holds
 * them, shown over any other, an older one too, so the page never steps back under their hand.
 * Broken off, they go back calmly. Nothing where this person's own hand is, nor on a page that is a picture now.
 */
function useLooked(
  person: RoomPerson,
  /** Their outline and name, drawn from the same values at every frame: frame and thing are one. */
  follow: (values: ReadonlyMap<NodeId, RoomValues>) => void,
) {
  const store = useDesignSessionStore();
  const standIns = use(StandInsContext);
  const look = person.here.look ?? null;
  // The outline as this render measured it: the frame loop runs across renders.
  const following = useRef(follow);
  useLayoutEffect(() => {
    following.current = follow;
  });
  type Shown = {
    /** Each gesture its own: one let go stands until its change is in while the next goes. */
    who: string;
    /** Its place among this person's gestures: a later one's values are newer. */
    seq: number;
    s: string;
    /** Its elements by id where said, else as named. */
    key: string;
    n: ReadonlyArray<NodeId>;
    i: ReadonlyArray<string> | undefined;
    eased: boolean;
    said: Array<ReadonlyArray<RoomValues>>;
    /** When each was said, on the hand's clock. */
    times: Array<number>;
    newest: number;
    /** A drag's values: played as the pointer is. */
    playback: HandPlayback | null;
    /** Presses: each stands this long after it was pressed (with `PRESS_ROOM_MS`). */
    late: number;
    kept: boolean;
    frame: number;
    /** Let go and played out: its last values stand until its change is here, or a while. */
    standing: {
      readonly marks: Set<string>;
      readonly timer: ReturnType<typeof setTimeout>;
      /** This page holds it: the frame's drawn count then; hidden once the frame has drawn it. */
      held: number | null;
      /** Shown on the page now, over an older text; hidden over one that holds it. */
      shown: boolean;
    } | null;
    /** Texts they said while the gesture went: made on, never holding it. */
    during: Set<string>;
    /** What it shows on this page now, by element. */
    looks: Record<NodeId, RoomValues>;
  };
  const shown = useRef<Shown | null>(null);
  const all = useRef(new Set<Shown>());
  const gestures = useRef(0);
  const tell = (one: Shown, message: Omit<Extract<ToFrame, { kind: "carried" }>, "kind" | "who">) =>
    store
      .getState()
      .frame(one.s)
      ?.post({ kind: "carried", who: one.who, ...message });
  const stop = (one: Shown, ease: boolean) => {
    cancelAnimationFrame(one.frame);
    if (one.standing) clearTimeout(one.standing.timer);
    tell(one, { moves: {}, ...(ease ? { ease: true } : {}) });
    all.current.delete(one);
    if (shown.current === one) shown.current = null;
    one.looks = {};
    followAll();
  };
  /** Their outline from every look of theirs still shown, a later one's values over an earlier one's. */
  const followAll = () => {
    const merged = new Map<NodeId, RoomValues>();
    for (const one of all.current)
      for (const [node, values] of Object.entries(one.looks))
        merged.set(node, { ...merged.get(node), ...values });
    following.current(merged);
  };
  /**
   * The values at a place among those said, on the elements as this page names them now, and on
   * what stands in for one not here yet; none on what this person's own hand is on.
   */
  const show = (one: Shown, at: number) => {
    const own = store.getState().handLook;
    const mine = new Set(own?.screen === one.s ? own.nodes : []);
    const values = valuesAt(one.said, at, one.eased);
    const n = one.i ? one.i.map((id) => nodeOfId(store, one.s, id) ?? "") : one.n;
    const looks: Record<NodeId, RoomValues> = {};
    for (const [index, node] of n.entries()) {
      const id = one.i?.[index];
      if (id !== undefined) standIns.get(id)?.(values[index]!);
      if (node !== "" && !mine.has(node)) looks[node] = values[index]!;
    }
    tell(one, { moves: {}, looks });
    one.looks = looks;
    followAll();
  };
  /** Let go: its last values stand until this page's text is one said since they were let go. */
  const land = (one: Shown, mark: string | undefined) => {
    cancelAnimationFrame(one.frame);
    one.frame = 0;
    if (one.standing) return;
    show(one, one.said.length - 1);
    one.standing = {
      marks: new Set(mark === undefined || one.during.has(mark) ? [] : [mark]),
      timer: setTimeout(() => stop(one, one.standing?.shown === true), LOOK_STANDS_MS),
      held: null,
      shown: true,
    };
    if (shown.current === one) shown.current = null;
  };
  // Every text they say they stand on from now (`sel`, `look`): a page here that has one holds
  // what they let go.
  const said = person.here.sel?.h ?? person.here.look?.h;
  useEffect(() => {
    if (said === undefined) return;
    for (const one of all.current) if (!one.during.has(said)) one.standing?.marks.add(said);
  }, [said]);
  // As this page changes: what stands is hidden once the page is a text they said since letting
  // go (and the frame has drawn it), and shown again over any other, an older one too.
  useEffect(
    () =>
      store.subscribe((state, previous) => {
        if (
          state.files === previous.files &&
          state.handLook === previous.handLook &&
          state.drawn === previous.drawn
        )
          return;
        const own = state.handLook;
        for (const one of all.current) {
          if (!one.standing) continue;
          const text = state.files.get(one.s)?.text;
          const holds = text !== undefined && one.standing.marks.has(textMark(text));
          // This person's own hand on it now: hers wins, theirs is over.
          const hers =
            own?.screen === one.s &&
            (one.i ?? one.n).some((_, index) =>
              own.nodes.includes(
                one.i ? (nodeOfId(store, one.s, one.i[index]!) ?? "") : one.n[index]!,
              ),
            );
          if (hers) {
            stop(one, false);
            continue;
          }
          // Held: hidden once the frame has drawn that page, its values then the page's own, so
          // nothing moves at the hand-over. Not held (a text older than what they let go, or
          // none they said): shown over it, so the page never steps back under their hand.
          const drawn = state.drawn.get(one.s) ?? 0;
          if (holds) {
            if (!one.standing.shown) continue;
            if (one.standing.held === null) one.standing.held = drawn;
            else if (drawn > one.standing.held) {
              tell(one, { moves: {} });
              one.standing.shown = false;
              one.looks = {};
              followAll();
            }
            continue;
          }
          one.standing.held = null;
          // A later gesture of theirs on the same elements holds newer values: this one is never
          // shown again over it (told again, the frame would lay it on top).
          const key = new Set(one.i ?? one.n);
          if (
            [...all.current].some(
              (other) =>
                other.seq > one.seq &&
                other.s === one.s &&
                (other.i ?? other.n).some((element) => key.has(element)),
            )
          )
            continue;
          if (!one.standing.shown || state.files !== previous.files) {
            show(one, one.said.length - 1);
            one.standing.shown = true;
          }
        }
      }),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the store's own subscription
    [store],
  );
  useEffect(() => {
    let one = shown.current;
    if (!look) {
      // Let go into a change: it plays to its end and stands there. Broken off: back, calmly.
      if (one && !one.kept) stop(one, true);
      return;
    }
    const key = `${look.s}\n${(look.i ?? look.n).join(" ")}\n${String(look.e === 1)}`;
    if (one && one.key !== key) {
      if (one.kept) land(one, look.h);
      else stop(one, true);
      one = null;
    }
    if (!one) {
      gestures.current += 1;
      one = {
        who: `${person.id}\u0000look\u0000${String(gestures.current)}`,
        seq: gestures.current,
        s: look.s,
        key,
        n: look.n,
        i: look.i,
        eased: look.e === 1,
        said: [],
        times: [],
        newest: -Infinity,
        playback: null,
        late: Infinity,
        kept: false,
        frame: 0,
        standing: null,
        during: new Set(),
        looks: {},
      };
      shown.current = one;
      all.current.add(one);
    }
    one.n = look.n;
    // Its values by the hand's clock, each new one a step of a path the playback walks.
    const now = performance.now();
    const current = one;
    const path = [
      ...(look.q ?? []).toReversed().map(([earlier, values]) => ({ t: look.t - earlier, values })),
      { t: look.t, values: look.v },
    ].flatMap((point) => {
      if (point.t <= current.newest) return [];
      current.said.push(point.values);
      current.times.push(point.t);
      current.newest = point.t;
      return [{ t: point.t, x: current.said.length - 1, y: 0 }];
    });
    current.kept = look.l === 1;
    const keptMark = look.h;
    if (!current.kept && look.h !== undefined) current.during.add(look.h);
    // The quickest a word came, reached a little at a time, so the steps keep the pace they were
    // pressed at; a word later than its room shows its step as it comes, the next on pace again.
    current.late =
      current.late === Infinity
        ? now - look.t
        : Math.max(Math.min(current.late, now - look.t), current.late - PRESS_EASE_MS);
    if (current.eased) current.playback = hearPath(current.playback, path, now, LOOK_STILL_MS);
    // Presses step at the pace they were pressed: each its time after the first, never sooner
    // than the quickest word came; a value between two presses stands, nothing to play.
    const pressedAt = (time: number) => {
      const due = time - current.late - PRESS_ROOM_MS;
      let index = -1;
      while (index + 1 < current.times.length && current.times[index + 1]! <= due) index += 1;
      return index;
    };
    if (!current.eased) {
      const step = (time: number) => {
        current.frame = 0;
        const at = pressedAt(time);
        const last = at === current.said.length - 1;
        if (last && current.kept) {
          land(current, keptMark);
          return;
        }
        // Before the first press is due the page stands as it is.
        if (at >= 0) show(current, at);
        if (!last) current.frame = requestAnimationFrame(step);
      };
      if (prefersReducedMotion() || store.getState().frame(current.s) === undefined) {
        if (current.kept) land(current, keptMark);
        else show(current, current.said.length - 1);
      } else if (!current.frame) step(performance.now());
      return;
    }
    if (!current.playback) return;
    // Less motion, or a page that is a picture now: the newest values at once, no frames.
    if (prefersReducedMotion() || store.getState().frame(current.s) === undefined) {
      playNewest(current.playback);
      if (current.kept) land(current, keptMark);
      else show(current, current.said.length - 1);
      return;
    }
    if (current.frame) return;
    const tick = (time: number) => {
      current.frame = 0;
      const playback = current.playback;
      if (!playback) return;
      const at = stepPlayback(playback, time).x;
      if (playedOut(playback) && current.kept) {
        land(current, keptMark);
        return;
      }
      show(current, at);
      if (!playedOut(playback)) current.frame = requestAnimationFrame(tick);
    };
    current.frame = requestAnimationFrame(tick);
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- a look is read whole as it is said
  }, [look]);
  useEffect(
    () => () => {
      for (const one of all.current) stop(one, !one.standing);
    },
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once, as the person goes
    [],
  );
}

/** An element's lasting id as this canvas holds it now (`elementIds.ts`). */
const idOfNode = (store: DesignSessionStore, screen: string, node: NodeId): string | null =>
  idOfElement(store.getState(), screen, node);

/** The element of that id as this canvas names it now; null where it is gone. */
const nodeOfId = (store: DesignSessionStore, screen: string, id: string): NodeId | null =>
  elementOfId(store.getState(), screen, id);

/** One person's typing in an element, found again by the element's id in its screen. */
interface HeardTyping extends Typing {
  readonly s: string;
  readonly node: NodeId;
  readonly id: string | null;
}

/**
 * The words others type, shown in this canvas's frames as they type them: one line an element, all
 * its typists' changes laid together on the page's own words (`lineNow`), in the room's order,
 * so their letters stand at once and each frame is told one line once. Left, a person's words
 * stand until the page told holds them, or a while; an element gone takes them along. Only here
 * is it decided what of the room's typing stands: a frame lays the line it is told.
 */
function useHeardLines(people: ReadonlyArray<RoomPerson>) {
  const store = useDesignSessionStore();
  // What is saved here meanwhile (somebody's words their field has not taken in yet) stands in the
  // line too: every line is laid again on the page as it is now.
  const files = useDesignSession((s) => s.files);
  // A frame that drew a new page let go of every line heard on it (its elements are named anew):
  // each is told again once it has.
  const drawn = useDesignSession((s) => s.drawn);
  /** Each person's typing as last seen. */
  const last = useRef(new Map<string, HeardTyping>());
  /** Typing left (or gone on to another element), by person: it stands where it was until held, or a while. */
  const done = useRef(
    new Map<string, HeardTyping & { readonly timer: ReturnType<typeof setTimeout> }>(),
  );
  /** What each line's frame was told, by its line: its screen, element and words. */
  const told = useRef(
    new Map<
      string,
      {
        readonly s: string;
        readonly node: NodeId;
        readonly words: string;
        /** The frame's drawing it was told on (`drawn`). */
        readonly on: number;
      }
    >(),
  );
  const [ended, setEnded] = useState(0);
  useEffect(() => {
    const now = new Map<string, HeardTyping>();
    for (const person of people) {
      const typing = person.here.typing;
      if (!typing || typing.t === undefined) continue;
      const node = typing.n[0];
      // A thing of theirs this page does not hold yet is kept by its id: their words stand in it
      // as it comes, though they left it before.
      const id = node === undefined ? (typing.i?.[0] ?? null) : idOfNode(store, typing.s, node);
      if (node === undefined && id === null) continue;
      now.set(person.id, {
        s: typing.s,
        node: node ?? "",
        id,
        laid: laidOf(typing) ?? null,
        ...(typing.k === undefined ? {} : { saved: savedOf(typing) ?? [] }),
        typed: typing.t,
      });
    }
    const same = (a: HeardTyping, b: HeardTyping) =>
      a.s === b.s && (a.id ?? a.node) === (b.id ?? b.node);
    for (const [who, was] of last.current) {
      const is = now.get(who);
      if (is && same(is, was)) continue;
      clearTimeout(done.current.get(who)?.timer);
      const timer = setTimeout(() => {
        done.current.delete(who);
        setEnded((n) => n + 1);
      }, WORDS_LANDING_MS);
      done.current.set(who, { ...was, timer });
    }
    last.current = now;
    /** Each element's typists, and those who left it whose words may still stand. */
    const lines = new Map<string, { s: string; node: NodeId; typing: Typist[]; left: Typist[] }>();
    const add = (who: string, one: HeardTyping, gone: boolean) => {
      const node = one.id === null ? one.node : nodeOfId(store, one.s, one.id);
      // Its element gone (or not here yet): the words go with it, never left standing on another.
      if (node === null) return;
      const key = `${one.s}\u0000${one.id ?? node}`;
      const line = lines.get(key) ?? { s: one.s, node, typing: [], left: [] };
      (gone ? line.left : line.typing).push({
        who,
        laid: one.laid,
        ...(one.saved === undefined ? {} : { saved: one.saved }),
        typed: one.typed,
      });
      lines.set(key, line);
    };
    for (const [who, one] of done.current) add(who, one, true);
    for (const [who, one] of now) add(who, one, false);
    for (const [key, line] of lines) {
      const page = pageWordsOf(store, line.s, line.node);
      const { words, left } = lineNow(page ?? "", line.typing, line.left);
      // Left, and the page told holds their words (or they type there again): let go of for good.
      for (const one of line.left) {
        if (left.some((each) => each.who === one.who)) continue;
        clearTimeout(done.current.get(one.who)?.timer);
        done.current.delete(one.who);
      }
      const was = told.current.get(key);
      if (words === null) {
        if (was) postTo(store, was.s, { kind: "heard", line: key, node: null });
        told.current.delete(key);
        continue;
      }
      const on = drawn.get(line.s) ?? 0;
      if (was && was.node === line.node && was.words === words && was.on === on) continue;
      told.current.set(key, { s: line.s, node: line.node, words, on });
      postTo(store, line.s, { kind: "heard", line: key, node: line.node, words });
    }
    for (const [key, was] of told.current) {
      if (lines.has(key)) continue;
      told.current.delete(key);
      postTo(store, was.s, { kind: "heard", line: key, node: null });
    }
    // Also when a page changed (`files`), a frame drew one (`drawn`) or a landing ended (`ended`):
    // every line is laid again.
  }, [people, files, drawn, ended, store]);
  useEffect(
    () => () => {
      for (const { timer } of done.current.values()) clearTimeout(timer);
      done.current.clear();
      for (const [key, was] of told.current)
        postTo(store, was.s, { kind: "heard", line: key, node: null });
      told.current.clear();
    },
    [store],
  );
}

/** Who holds it, said at an element's top left: their face and name, over the element. */
function HeldBy({
  person,
  words,
  at,
  lane,
  ref,
}: {
  readonly person: RoomPerson;
  readonly words: string;
  readonly at: { readonly x: number; readonly y: number };
  /** Its place among plates over the same element: each above the one before (`heldLanes`). */
  readonly lane: number;
  /** Moved with a look as it plays (`useLooked`). */
  readonly ref?: Ref<HTMLDivElement>;
}) {
  return (
    <div
      className="pointer-events-none absolute top-0 left-0"
      ref={ref}
      style={{ ...worldPoint(at.x, at.y), "--person-hue": personHue(person) } as CSSProperties}
    >
      <div className="pb-1" style={{ transform: `translateY(${String(-100 * (lane + 1))}%)` }}>
        <Toolbar aria-label={words}>
          <span className="flex items-center gap-1 px-1 whitespace-nowrap">
            <SeatFace person={person} size={16} />
            <Text variant="meta">{words}</Text>
          </span>
        </Toolbar>
      </div>
    </div>
  );
}

/**
 * The box a person draws out, from where they pressed to their pointer as it plays here: it
 * grows with their hand, frame by frame, and goes as they let go.
 */
function PersonBox({ person }: { readonly person: RoomPerson }) {
  const store = useDesignSessionStore();
  const hand = use(HandsContext)(person.id);
  const box = person.here.box ?? null;
  const shape = useRef<HTMLDivElement>(null);
  const s = box?.s;
  const x = box?.x;
  const y = box?.y;
  const ex = box?.e?.[0];
  const ey = box?.e?.[1];
  useEffect(() => {
    if (s === undefined || x === undefined || y === undefined) return;
    const corner = worldOf(store, { s, x, y });
    const draw = (at: { x: number; y: number } | null) => {
      const element = shape.current;
      if (!element) return;
      element.style.visibility = corner && at ? "visible" : "hidden";
      if (corner && at) Object.assign(element.style, worldBox(boxBetween(corner, at)));
    };
    // Let go: it stands at the corner it was let go at, whatever the pointer does.
    if (ex !== undefined && ey !== undefined) {
      draw(worldOf(store, { s, x: ex, y: ey }));
      return;
    }
    draw(hand.at());
    return hand.listen(draw);
  }, [hand, s, x, y, ex, ey, store]);
  if (!box) return null;
  return (
    <div
      className={`pointer-events-none invisible absolute top-0 left-0 border border-person-to bg-person-to/8 ${box.k === "o" ? "rounded-full" : ""}`}
      ref={shape}
      style={{ "--person-hue": personHue(person) } as CSSProperties}
    />
  );
}

/**
 * What a person holds: an outline in their colour, the pointer's, never the blue of one's own
 * choice, and their name on it; the text they type, named on it.
 */
const PersonElements = memo(function PersonElements({
  person,
  lane,
}: {
  readonly person: RoomPerson;
  readonly lane: number;
}) {
  const place = useScreenBox(person.here.typing?.s ?? person.here.sel?.s ?? null);
  const typing = person.here.typing ?? null;
  const words = typing?.t ?? "";
  // What they drag travels with their outline and name: the outline stands on what is carried.
  const [carried, setCarried] = useState<Carried | null>(null);
  const outlined = carried ?? person.here.sel ?? null;
  const selected = useBoxes(outlined?.s ?? null, outlined?.n ?? [], words);
  const typed = useBoxes(typing?.s ?? null, typing?.n ?? [], words);
  const selPlace = useScreenBox(outlined?.s ?? null);
  const hue = { "--person-hue": personHue(person) } as CSSProperties;
  const first = selected[0];
  const held = useRef<HTMLDivElement>(null);
  const rings = useRef<Array<HTMLDivElement | null>>([]);
  const named = useRef<HTMLDivElement>(null);
  useCarried(person, held, setCarried, first ? `${first.x},${first.y}` : "");
  // Their looks as last followed: laid again over each measure React draws.
  const lastLooked = useRef<ReadonlyMap<NodeId, RoomValues>>(new Map());
  const outline = (values: ReadonlyMap<NodeId, RoomValues>) => {
    lastLooked.current = values;
    if (!selPlace) return;
    for (const [index, measured] of selected.entries()) {
      const box = lookedBox(measured, values.get(measured.node));
      const at = { ...box, x: selPlace.x + box.x, y: selPlace.y + box.y };
      const ring = rings.current[index];
      if (ring) Object.assign(ring.style, worldBox(at));
      if (index === 0 && named.current && !typed[0])
        Object.assign(named.current.style, worldPoint(at.x, at.y));
    }
  };
  // A page's frame paints what it is told a frame later: the outline goes with it, not before.
  const outlineSoon = useRef(0);
  useLooked(person, (values) => {
    cancelAnimationFrame(outlineSoon.current);
    outlineSoon.current = requestAnimationFrame(() => outline(values));
  });
  useLayoutEffect(() => {
    if (lastLooked.current.size > 0) outline(lastLooked.current);
  });
  useGone(person);
  usePulled(person);
  useSized(person);
  return (
    <div className="pointer-events-none absolute inset-0" ref={held}>
      {selPlace
        ? selected.map((box, index) => (
            <div
              className="pointer-events-none absolute top-0 left-0 ring-2 ring-person-to"
              key={`sel-${index}`}
              ref={(ring) => {
                rings.current[index] = ring;
              }}
              style={{
                ...worldBox({ ...box, x: selPlace.x + box.x, y: selPlace.y + box.y }),
                ...hue,
              }}
            />
          ))
        : null}
      {place && typed[0] ? (
        <HeldBy
          at={{ x: place.x + typed[0].x, y: place.y + typed[0].y }}
          lane={lane}
          person={person}
          words={`${person.name} is typing here`}
        />
      ) : selPlace && first ? (
        <HeldBy
          at={{ x: selPlace.x + first.x, y: selPlace.y + first.y }}
          lane={lane}
          person={person}
          ref={named}
          words={person.name}
        />
      ) : null}
    </div>
  );
});

/** A person's pointer's plate among every plate on the stage (`placePlates`). */
export const personPlate = (person: string) => `person:${person}`;

/**
 * Plates over one element (two people holding the same headline) stand one above the other, in
 * the room's order: by person id, its lane, 0 for one that stands alone.
 */
function heldLanes(people: ReadonlyArray<RoomPerson>): ReadonlyMap<string, number> {
  const held = new Map<string, number>();
  const over = new Map<string, number>();
  for (const person of people) {
    const on = person.here.typing ?? person.here.sel ?? null;
    const first = on?.n[0];
    if (!on || first === undefined) continue;
    const key = `${on.s}\u0000${first}`;
    const lane = over.get(key) ?? 0;
    over.set(key, lane + 1);
    if (lane > 0) held.set(person.id, lane);
  }
  return held;
}

export const RoomMarks = memo(function RoomMarks({
  people,
  spots,
  onPlateSize,
}: {
  readonly people: ReadonlyArray<RoomPerson>;
  /** Where each pointer's plate stands, by plate (`personPlate`). */
  readonly spots: ReadonlyMap<string, PlatePlace>;
  readonly onPlateSize: (plate: string, size: { width: number; height: number }) => void;
}) {
  useHeardLines(people);
  const hands = useHands(people);
  const [standIns] = useState(() => new Map<string, (values: RoomValues) => void>());
  const held = useMemo(() => heldLanes(people), [people]);
  return (
    <HandsContext value={hands}>
      <StandInsContext value={standIns}>
        {people.map((person) => (
          <PersonElements
            key={`elements-${person.id}`}
            lane={held.get(person.id) ?? 0}
            person={person}
          />
        ))}
        {people.map((person) => (
          <PersonBox key={`box-${person.id}`} person={person} />
        ))}
        {people.map((person) => (
          <PersonMade key={`made-${person.id}`} person={person} />
        ))}
        {people.map((person) => (
          <PersonPointer
            key={`pointer-${person.id}`}
            onPlateSize={onPlateSize}
            person={person}
            spot={spots.get(personPlate(person.id))}
          />
        ))}
      </StandInsContext>
    </HandsContext>
  );
});

/**
 * The people here, in the canvas's corner beside the Mates drawing: each a press that follows
 * them, the view looking where they look.
 */
export function RoomFaces({ people }: { readonly people: ReadonlyArray<RoomPerson> }) {
  const store = useDesignSessionStore();
  const following = useDesignSession((s) => s.following);
  // Past three, or where the corner bars are short of room (`barGiveWay`), the rest are a count.
  const folded = useContext(BarGiveWay) >= FACES_FOLDED;
  const shown = folded ? 1 : people.length > MOST_FACES ? MOST_FACES - 1 : people.length;
  const onFollow = (next: string | null) =>
    store.getState().follow(next === null ? null : followPersonId(next));
  const rest = people.slice(shown);
  return (
    <>
      {people.slice(0, shown).map((person) => {
        const on = following === followPersonId(person.id);
        return (
          <Tooltip key={person.id}>
            <TooltipTrigger
              render={
                <Button
                  aria-label={on ? `Stop following ${person.name}` : `Follow ${person.name}`}
                  aria-pressed={on}
                  data-pressed={on || undefined}
                  onClick={() => onFollow(on ? null : person.id)}
                  size="icon-sm"
                  variant="ghost"
                />
              }
            >
              <SeatFace person={person} size={20} />
            </TooltipTrigger>
            <TooltipPopup side="bottom">
              {on ? `Following ${person.name}` : person.name}
            </TooltipPopup>
          </Tooltip>
        );
      })}
      {rest.length > 0 ? (
        <Popover>
          <PopoverTrigger
            render={
              <Button
                aria-label={`${rest.length} more here: ${rest.map((one) => one.name).join(", ")}`}
                size="sm"
                variant="ghost"
              />
            }
          >
            +{rest.length}
          </PopoverTrigger>
          <PopoverPopup align="end" side="bottom" sideOffset={8}>
            <div className="flex flex-col">
              {rest.map((person) => {
                const on = following === followPersonId(person.id);
                return (
                  <Button
                    aria-pressed={on}
                    data-pressed={on || undefined}
                    key={person.id}
                    onClick={() => onFollow(on ? null : person.id)}
                    size="sm"
                    variant="ghost"
                  >
                    <SeatFace person={person} size={20} />
                    {on ? `Following ${person.name}` : person.name}
                  </Button>
                );
              })}
            </div>
          </PopoverPopup>
        </Popover>
      ) : null}
    </>
  );
}

/** The most faces the view's bar shows; past it the last place is how many more. */
const MOST_FACES = 3;

/** How long the view takes to come to where the followed person looks, at each word of theirs. */
const FOLLOW_GLIDE_MS = 140;

/**
 * Following a person: the view looks where they look, their middle at the middle of this canvas's
 * free room and at their zoom; the person's own pan, zoom or press lets go, as Escape does.
 */
export function useFollowPerson(people: ReadonlyArray<RoomPerson>) {
  const store = useDesignSessionStore();
  const following = useDesignSession((s) =>
    s.following === null ? null : followedPerson(s.following),
  );
  const person = people.find((one) => one.id === following) ?? null;
  const looks = person?.here.v ?? null;
  // One who left is followed no more.
  useEffect(() => {
    if (following !== null && person === null) store.getState().follow(null);
  }, [following, person, store]);
  useEffect(() => {
    if (!looks) return;
    const world = worldOf(store, looks);
    if (!world) return;
    const { view, viewport, insetLeft, insetRight } = store.getState();
    const zoom = looks.z;
    const to = {
      zoom,
      x: (insetLeft + viewport.width - insetRight) / 2 - world.x * zoom,
      y: viewport.height / 2 - world.y * zoom,
    };
    if (Math.abs(to.x - view.x) < 0.5 && Math.abs(to.y - view.y) < 0.5 && to.zoom === view.zoom)
      return;
    store.getState().glideView(to, FOLLOW_GLIDE_MS);
  }, [looks, store]);
}

/**
 * Offers the person back what somebody else's change took of their recent work (`ownWork`), and says
 * once when one took over or away words they typed here before that (`wordsTakenOver`), naming who
 * where the room or a writer says it.
 */
export function useWordsKept(people: ReadonlyArray<RoomPerson>, room: DesignRoom | undefined) {
  const store = useDesignSessionStore();
  // Who was last at each screen (pointing, selecting, typing): a change comes after they let go.
  const lastAt = useRef(new Map<string, string>());
  // Who sits at two Mates of the design now: named with the Mate, as every surface names a seat.
  const seated = useRef(people);
  useEffect(() => {
    seated.current = people;
    for (const person of people) {
      for (const screen of [person.here.typing?.s, person.here.sel?.s, person.here.p?.s]) {
        if (screen !== undefined) lastAt.current.set(screen, person.name);
      }
    }
  }, [people]);
  useEffect(() => {
    /**
     * The person's words per file, with the elements of the page they were typed into, and whether
     * that page was seen taken away since.
     */
    const own = new Map<
      string,
      {
        text: string;
        words: OwnWords;
        ids: ReadonlyArray<string> | undefined;
        gone?: true;
      }
    >();
    /**
     * What of a write the Mate's clashes tell, said once with whatever else knows that write
     * (`toldOnce`): the clashes not yet told; one with no step is said as it comes.
     */
    const once = (file: string, clashes: ReadonlyArray<Clash>, press: boolean) =>
      [
        ...Map.groupBy(clashes, (clash) => (clash.step === undefined ? "" : stepKey(clash.step))),
      ].flatMap(([, group]) => {
        const step = group[0]!.step;
        if (step === undefined) return group;
        const said = store.getState().heardOnce({
          file,
          step,
          things: group.map(thingOf),
          press,
          at: performance.now(),
        });
        return said.kind === "nothing" ? [] : group;
      });
    /** The person's things the canvas saw deleted, per file: what the Mate's line's press brings back. */
    const backs = new Map<
      string,
      {
        readonly ids: ReadonlyArray<string>;
        readonly backable: boolean;
        readonly change: BringBackOffer["change"];
      }
    >();
    /** The things a canvas offer on screen names, per file: the Mate's word of their deletion takes its place. */
    const shown = new Map<string, ReadonlyArray<string>>();
    /** This canvas's Mate, and a Mate's name by its id: the person through another Mate. */
    const mates = {
      own: room?.reader().mateId ?? null,
      nameOf: (id: string) => room?.mateOf(id)?.name ?? null,
    };
    /** A hand as every surface names its seat (`seatNames`): "Ana · Mira" where she sits at two. */
    const seatOf = <
      B extends {
        readonly kind: string;
        readonly id: string;
        readonly name: string;
        readonly mate?: string | undefined;
      },
    >(
      one: B,
    ): B => {
      const mate = one.kind === "person" && one.mate !== undefined ? mates.nameOf(one.mate) : null;
      const two = seated.current.some((seat) => seat.personId === one.id && seat.mate !== null);
      return mate === null || !two ? one : { ...one, name: `${one.name} · ${mate}` };
    };
    /**
     * What is heard of the files' happenings within a moment, the Mate's and the canvas's, per
     * file, said once and together when the moment is over (`momentSaid`), each press with it
     * where there is one. The moment lasts from the first of them to a while after the last file
     * that came into it, at most two whiles.
     */
    const heard = new Map<string, { said: FileHeard; offer: (() => void) | null }>();
    /**
     * The Mate's line of a file said without its press, the canvas not yet holding what brings
     * its things back: it takes the press in place once the canvas does, while it is shown.
     */
    const saidPlain = new Map<string, { readonly said: FileHeard; readonly line: string }>();
    let moment: { readonly began: number; timer: ReturnType<typeof setTimeout> } | null = null;
    /** Says the files' notes now, as `momentSaid` gives them: the offers first, then one note. */
    const tell = (
      heardNow: ReadonlyMap<string, { said: FileHeard; offer: (() => void) | null }>,
    ) => {
      const files = new Map(
        [...heardNow].map(([file, one]) => [
          file,
          {
            ...one,
            said: { ...one.said, mate: once(file, one.said.mate, backs.has(file)) },
          },
        ]),
      );
      const { screenName, personId } = store.getState();
      const mate = new Map(
        [...files].map(([file, { said }]) => [
          file,
          mateSaid(file, said.mate, screenName, personId, mates),
        ]),
      );
      const told = momentSaid(new Map([...files].map(([file, { said }]) => [file, said])), {
        mate: (file) => mate.get(file)?.line ?? null,
        offers: (file, of) => (of === "canvas" ? files.get(file)?.offer != null : backs.has(file)),
      });
      for (const { file, of } of told.offers) {
        const one = files.get(file)!;
        if (of === "canvas") {
          one.offer!();
          shown.set(file, one.said.canvas?.ids ?? []);
        } else {
          const words = mate.get(file)!;
          store
            .getState()
            .offerBack({ ...words.words, line: words.line, change: backs.get(file)!.change });
        }
      }
      // What brings back a thing the Mate told of goes with its telling.
      for (const [file, { said }] of files) if (said.mate.length > 0) backs.delete(file);
      for (const [file, { said }] of files) {
        const line = mate.get(file)?.line;
        const pressed = told.offers.some((one) => one.file === file && one.of === "mate");
        if (said.mate.length > 0 && line !== undefined && !pressed)
          saidPlain.set(file, { said, line });
        else saidPlain.delete(file);
      }
      // A line of something taken stands until its way back comes, for a while at most.
      if (told.note !== null) store.getState().say(told.note, { lasts: TOLD_STANDS_MS });
    };
    const endMoment = () => {
      moment = null;
      const files = new Map(heard);
      heard.clear();
      tell(files);
    };
    const hear = (file: string, now: Partial<FileHeard>, given?: () => void) => {
      const was = heard.get(file);
      const back = backs.get(file);
      const said = heardOf(was?.said ?? null, {
        ...now,
        ...(back === undefined ? {} : { back: { ids: back.ids, backable: back.backable } }),
      });
      const offer = given ?? was?.offer ?? null;
      // A canvas offer on screen of a thing the Mate says was deleted gives way to the Mate's line
      // at once, in the same place.
      const gone = new Set((now.mate ?? []).flatMap(({ id }) => (id === undefined ? [] : [id])));
      const onScreen = store.getState().offers.find((one) => one.change.file === file);
      if (
        was === undefined &&
        onScreen !== undefined &&
        shown.get(file)?.some((id) => gone.has(id)) === true
      ) {
        shown.delete(file);
        store.getState().answerOffer(onScreen.id, false);
        tell(new Map([[file, { said, offer: null }]]));
        return;
      }
      heard.set(file, { said, offer });
      if (was !== undefined && moment !== null) return;
      // A file new to the moment waits its while too, for the canvas's word of it.
      const at = performance.now();
      const began = moment?.began ?? at;
      if (moment !== null) clearTimeout(moment.timer);
      moment = {
        began,
        timer: setTimeout(endMoment, Math.min(CLASH_WINDOW_MS, began + 2 * CLASH_WINDOW_MS - at)),
      };
    };
    let was = store.getState();
    const unsubscribe = store.subscribe((state) => {
      const before = was;
      was = state;
      if (
        state.clashes &&
        state.clashes !== before.clashes &&
        state.clashes.seq !== before.clashes?.seq
      ) {
        const { asides } = state.clashes;
        const list = ofSeat(state.clashes.list, state.personId, mates.own).map((clash) => ({
          ...clash,
          who: clash.who.map(seatOf),
          lost: clash.lost.map(seatOf),
        }));
        // What of the person's went with another's deletion waits a moment for the canvas's own
        // line of it, which can bring it back (`fileSaid`); the rest is said as it comes.
        const apart = wentApart(list, state.personId);
        const { went } = apart;
        const rest = [...Map.groupBy(apart.rest, (clash) => clash.file)].flatMap(
          ([file, clashes]) =>
            once(
              file,
              clashes,
              asides.some((aside) => aside.file === file),
            ),
        );
        for (const file of new Set(went.map((clash) => clash.file)))
          hear(file, { mate: went.filter((clash) => clash.file === file) });
        const { mine, news } = clashWords(rest, state.screenName, state.personId, asides, mates);
        // Whoever is overruled is offered their own back; without what brings it back, it is said.
        for (const { file, ...words } of mine) {
          const change = asides.find((aside) => aside.file === file);
          if (change) state.offerBack({ ...words, change });
          else news.push(words.line);
        }
        if (news.length > 0) state.say(news.join("\n"));
      }
      const offered = state.taken === before.taken ? [] : state.taken;
      for (const { who, met, deleted, broughtBack, backable, ...change } of offered) {
        const { file } = change;
        // Named only by the hands the Mate names; never by who last looked at the page.
        const by = who.length > 0 ? names(who.map(seatOf)) : "Someone";
        // The person themself through another Mate is "you", with that Mate's name.
        const me = who.find((one) => one.kind === "person" && one.id === state.personId);
        const self =
          me === undefined
            ? null
            : { mate: me.mate === undefined ? null : (room?.mateOf(me.mate)?.name ?? null) };
        // A press only where it still brings back what the sentence names, the page lacking it.
        const stands = backable && store.getState().bringsBackNow(change);
        // What another set otherwise or deleted of theirs is the Mate's to tell; the canvas keeps
        // what brings it back. It tells alone only a page taken away whole and a thing they
        // deleted brought back.
        const whole = met.filter((one) => one.of === "all");
        const held = [
          ...met.flatMap((one) => (one.id === undefined ? [] : [one.id])),
          ...deleted.map(({ id }) => id),
        ];
        if (held.length > 0) backs.set(file, { ids: held, backable: stands, change });
        // Known after the Mate's line was said (a slow canvas reads the files after its moment):
        // the line, still shown, takes its press in place.
        const plain = saidPlain.get(file);
        if (plain !== undefined && held.length > 0) {
          const said = { ...plain.said, back: { ids: held, backable: stands } };
          const shown = store.getState().notice?.text.includes(plain.line) === true;
          if (shown && fileSaid(said).some(({ of, press }) => of === "mate" && press)) {
            saidPlain.delete(file);
            tell(new Map([[file, { said, offer: null }]]));
            continue;
          }
        }
        if (whole.length === 0 && broughtBack.length === 0) {
          if (heard.has(file)) hear(file, {});
          continue;
        }
        // Said once with what the Mate tells of the same write.
        const told = store.getState().heardOnce({
          file,
          ...(state.lastChange === null ? {} : { range: state.lastChange }),
          things: [...whole.map(thingOf), ...broughtBack],
          press: stands,
          at: performance.now(),
        });
        if (told.kind === "nothing") continue;
        const words = takenWords(
          { file, met: whole, deleted: [], broughtBack },
          state.screenName,
          by,
          self,
        );
        // A file that is no thing of hers (`design.json`) is never said as one.
        if (words === null) {
          if (heard.has(file)) hear(file, {});
          continue;
        }
        hear(file, { canvas: { line: words.line, ids: [], backable: stands } }, () =>
          store.getState().offerBack({ ...words, change }),
        );
      }
      if (state.files === before.files && state.ownTexts === before.ownTexts) return;
      for (const [file, text] of state.ownTexts) {
        if (before.ownTexts.get(file) === text) continue;
        const prior = before.files.get(file)?.text ?? null;
        own.set(file, {
          text,
          words: wordsAfterOwn(own.get(file), prior, text),
          ids: state.files.get(file)?.ids,
        });
      }
      for (const [file, mine] of own) {
        const now = state.files.get(file)?.text;
        if (now === undefined) {
          if (mine.gone === undefined) own.set(file, { ...mine, gone: true });
          continue;
        }
        if (now === mine.text || now === state.ownTexts.get(file)) continue;
        // Their page taken away, and another made under its name since: what went with their page
        // is its deletion's to tell (Bring it back), never a second line.
        if (mine.gone && mine.ids !== undefined && !state.sameMakeNow(file, mine.ids)) {
          own.delete(file);
          continue;
        }
        const { taken, kept } = wordsTakenOver(
          readScreen(mine.text),
          mine.words,
          readScreen(now),
          state.screenName(file),
        );
        if (kept.size === 0) own.delete(file);
        else own.set(file, { text: now, words: kept, ids: state.files.get(file)?.ids });
        // An earlier state brought back is said as that, once for the whole design.
        if (state.files.get(file)?.back !== undefined) continue;
        if (offered.some((one) => one.file === file)) continue;
        const who = changedBy(state, file, seatOf) ?? lastAt.current.get(file) ?? null;
        const line = wordsTakenLine(who, taken);
        if (!line) continue;
        // Said once with what the Mate tells of the same write, and standing as long.
        const told = store.getState().heardOnce({
          file,
          ...(state.lastChange === null ? {} : { range: state.lastChange }),
          things: taken.map(({ id }) => id),
          press: false,
          at: performance.now(),
        });
        if (told.kind !== "nothing") store.getState().say(line, { lasts: TOLD_STANDS_MS });
      }
    });
    return () => {
      unsubscribe();
      if (moment !== null) clearTimeout(moment.timer);
    };
  }, [room, store]);
}
