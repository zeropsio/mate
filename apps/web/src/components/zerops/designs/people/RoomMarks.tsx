/**
 * The others on the canvas, through the design's room (`DesignRoom`): each person's pointer with
 * their name, what they selected (a thin outline in their colour) and the text they type in ("Mira
 * is typing here", on the element, before anyone's words are at stake; "Ana edits this photo"), what they drag and the
 * box they draw out, both riding their pointer as it plays here (`personHand`). It says the
 * person's own the same way: the pointer and its path wherever it moves on the canvas, the
 * selection, the text being typed, what is dragged or drawn out.
 * Never oneself; nothing is kept. The other Mates' hands come as each Mate tells them to the room
 * (`useMatesDrawing`), and are drawn as the canvas's own hands are.
 */
import { runsOf } from "@t3tools/shared/design/edit";
import type { Box, DesignText, NodeId, WordRun } from "@t3tools/shared/design/model";
import type { OpStep } from "@t3tools/shared/design/ops";
import { readScreen } from "@t3tools/shared/design/tree";
import { photoEditing, watchPhotoEditing } from "../pictures/photoOpened";
import { clashWords, names, takenWords } from "./clashLines";
import {
  fileSaid,
  heardOf,
  mateSaid,
  momentSaid,
  ofSeat,
  pageOffered,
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
  type DesignSessionState,
  type DesignSessionStore,
  type HandTone,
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
  pointerSaid,
  type RoomPoint,
  type RoomTone,
  type RoomValues,
  type RoomView,
  TONE_MOST,
} from "~/zerops/designs/designRoom";
import { formatMateFace } from "@t3tools/shared/mateFaces";

import type { MateHandsHere } from "./matesHands";
import { SeatFace } from "./SeatFace";
import { elementOfId, idOfElement } from "../elementIds";

/** The least time between two of the person's own words to the room: about 20 a second. */
const SAY_EVERY_MS = 50;
/** What a hand holds while it goes, said no more once it let go into a step. */
const HELD = ["drag", "pull", "size", "box"] as const;
/** The path a pointer says: a little more than two words, so one folded or lost loses none. */
const PATH_MS = 120;
/** The least time between two points of the path said: about one a frame. */
const PATH_STEP_MS = 15;
/** The least time between two values of a drag said: the others pass through those between. */
const LOOK_STEP_MS = 40;
/** How long a tone let go into a change is said as such before it is taken away. */
const TONE_KEPT_SAID_MS = 2000;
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
/** How long what a hand let go stands once its step is heard: the page holding it is drawn next. */
const HEARD_LANDS_MS = 250;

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
  // not named here yet (a thing whose step has not come) is kept without elements.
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
  // kept by its id alone (`""`), shown on nothing.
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
  Boolean(person.here.sel ?? person.here.typing ?? person.here.drag ?? person.here.look);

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
  const tell = useMemo(() => (room === undefined ? null : tellerOf(room)), [room]);
  useEffect(() => (tell ? () => tell.stop() : undefined), [tell]);
  // The person's steps go to the others as they are made; theirs are drawn here (`hearSteps`).
  useEffect(() => (tell ? store.getState().tellSteps(tell.steps) : undefined), [tell, store]);
  useEffect(
    () => room?.hearSteps?.((steps, seat) => store.getState().hearSteps(steps, seat)),
    [room, store],
  );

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

  // The photo whose editor this tab has open: one hand at a time, said by name and face.
  useEffect(() => {
    if (!tell) return;
    const say = () => tell.want({ photo: photoEditing(store) });
    say();
    return watchPhotoEditing(say);
  }, [tell, store]);

  // What is selected and what is typed in, the words as they are typed.
  useEffect(() => {
    if (!tell) return;
    let words: string | null = null;
    let typingId: number | null = null;
    let stopTyping: (() => void) | null = null;
    /**
     * The words typed, with what the typing changed of the page's: within the room's bound. The
     * page's words are the others' too: its saves reach them over the room as they are made.
     */
    const typedSaid = (screen: string, node: NodeId) => {
      const laid = pageWordsOf(store, screen, node);
      const t = words;
      if (t === null || t.length > MAX_TYPED) return {};
      const f = laid === null ? null : laidSaid(laid, t);
      return f === null || t.length + f[2].length > MAX_TYPED ? { t } : { t, f };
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
      if (was === null) tell.pressed();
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
      if (was === null) tell.pressed();
      was = state.drag;
      const drag = state.drag;
      const from = drag?.kind === "marquee" || drag?.kind === "draw" ? drag.from : null;
      const corner = from === null ? null : onScreen(store, from.x, from.y);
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

  // What the hand drags, value by value as it goes (a size, a radius, a colour), with the values
  // just before: a picture for the others, never a change.
  useEffect(() => {
    if (!tell) return;
    let was = store.getState().handLook;
    let said: Array<{ t: number; values: ReadonlyArray<RoomValues> }> = [];
    let gesture = "";
    return store.subscribe((state) => {
      const look = state.handLook;
      if (look === was) return;
      was = look;
      // A press is a step of its own: the others draw it from that (`saySteps`).
      if (!look || look.ended === "dropped" || !look.eased) {
        said = [];
        gesture = "";
        tell.want({ look: null });
        return;
      }
      const key = `${look.screen}\n${look.nodes.join(" ")}`;
      if (key !== gesture) said = [];
      gesture = key;
      if (look.ended === null) {
        const point = { t: Math.round(look.at), values: look.values };
        // A drag's values one a frame or so.
        const before = said.at(-2);
        if (before !== undefined && point.t - before.t < LOOK_STEP_MS)
          said[said.length - 1] = point;
        else said.push(point);
        said = said.filter((one) => one.t >= point.t - PATH_MS);
      }
      tell.want({
        look: lookSaid(
          look.screen,
          look.nodes,
          said,
          look.ended === "kept",
          markOf(store, look.screen),
          look.nodes.map((node) => idOfNode(store, look.screen, node)),
        ),
      });
    });
  }, [tell, store]);

  // The theme's value the hand drags, as it goes (a hue, a shade, a number): the others' pages
  // show it, never a change. Let go into a change, it is said so a moment, for their pages to hold
  // it until that change is drawn; broken off, it goes at once.
  useEffect(() => {
    if (!tell) return;
    let was = store.getState().handTone;
    let quiet: ReturnType<typeof setTimeout> | undefined;
    const off = store.subscribe((state) => {
      const tone = state.handTone;
      if (tone === was) return;
      was = tone;
      clearTimeout(quiet);
      const said = tone === null || tone.ended === "dropped" ? null : toneSaid(tone);
      tell.want({ tone: said });
      if (said?.l === 1) quiet = setTimeout(() => tell.want({ tone: null }), TONE_KEPT_SAID_MS);
    });
    return () => {
      clearTimeout(quiet);
      off();
    };
  }, [tell, store]);
}

/** The theme's value this person drags, as the room says it; none past its bound. */
const toneSaid = (tone: HandTone): RoomTone | null =>
  tone.name.length > TONE_MOST ||
  tone.value.length > TONE_MOST ||
  (tone.theme?.length ?? 0) > TONE_MOST
    ? null
    : {
        n: tone.name,
        v: tone.value,
        t: Math.round(performance.now()),
        ...(tone.theme === null ? {} : { th: tone.theme }),
        ...(tone.ended === "kept" ? { l: 1 as const } : {}),
      };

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
  /** A step went since the hand last took hold (`pressed`). */
  let letGo = false;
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
    const changes = hereChanges(said, wanted);
    if (!changes) return;
    said = wanted;
    last = performance.now();
    room.say(changes);
  };
  return {
    want: (here: RoomHere) => {
      // Let go into a step, the hand holds nothing until it presses again: never a hold said
      // again on the page that holds it already.
      const said = letGo
        ? Object.fromEntries(
            Object.entries(here).filter(
              ([member, value]) =>
                value === null || !(HELD as ReadonlyArray<string>).includes(member),
            ),
          )
        : here;
      wanted = { ...wanted, ...said };
      soon();
    },
    steps: (made: ReadonlyArray<OpStep>) => {
      for (const step of made) steps.set(`${step.seat}:${String(step.clock)}`, step);
      // What the hand held is in the step: its hold goes with it, in the same word.
      letGo = true;
      wanted = { ...wanted, drag: null, pull: null, size: null, box: null };
      soon();
    },
    /** The hand takes hold again: what it holds is said. */
    pressed: () => {
      letGo = false;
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

/** A gap this long between two values a hand said is the hand holding still. */
const LOOK_STILL_MS = 100;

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
 * hold of it. As their step comes (`heardFrom`) it stands where it was let go until the page that
 * holds the move is drawn; let go with no step heard, it goes home with the hand.
 */
function useCarried(
  person: RoomPerson,
  held: RefObject<HTMLDivElement | null>,
  setCarried: (carried: Carried | null) => void,
  /** Where the outline's elements are measured: it stands off till the moved page is measured. */
  measured: string,
) {
  const store = useDesignSessionStore();
  const hand = use(HandsContext)(person.id);
  const drag = person.here.drag ?? null;
  /** Their step came for what they carried: a drag said again on the page holding it carries nothing. */
  const settled = useRef(false);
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
  } | null>(null);
  const show = (x: number, y: number) => standOff(held, x, y);
  const say = (one: NonNullable<typeof carry.current>, x: number, y: number, landing?: number) =>
    postTo(store, one.s, {
      kind: "carried",
      who: person.id,
      moves: Object.fromEntries(one.n.map((node) => [node, [x, y] as const])),
      ...(landing === undefined ? {} : { landing }),
    });
  const unride = (one: NonNullable<typeof carry.current>) => {
    one.riding?.();
    one.riding = null;
  };
  const end = () => {
    const one = carry.current;
    if (!one) return;
    unride(one);
    postTo(store, one.s, { kind: "carried", who: person.id, moves: {} });
    show(0, 0);
    carry.current = null;
    setCarried(null);
  };
  const screen = drag?.s ?? null;
  const names = drag?.n.join(" ") ?? "";
  const x = drag?.x ?? 0;
  const y = drag?.y ?? 0;
  useEffect(() => {
    let one = carry.current;
    if (!drag) settled.current = false;
    else if (settled.current) return;
    if (!drag) {
      if (!one || one.dropAt !== null) return;
      // Let go with no step of theirs heard (their step goes out before the let-go, on the same
      // way): it put nothing down (Escape), and goes home.
      const clock = hand.clock();
      if (!one.riding || !clock || clock.play >= clock.newest) end();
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
      };
      carry.current = one;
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
        end();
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
  /** Their step heard: the frame keeps it where it was let go until it draws the page holding it. */
  const land = () => {
    const one = carry.current;
    if (!one) return;
    unride(one);
    say(one, one.target.x, one.target.y, HEARD_LANDS_MS);
    carry.current = null;
    setCarried(null);
  };
  // A step that leaves the page as it was (a drop and its undo heard together) draws no page to
  // wait for: it goes home at once.
  useHeardFrom(person, (state, before) => {
    const s = carry.current?.s;
    if (s === undefined) return;
    settled.current = true;
    if (state.files.get(s)?.text === before.files.get(s)?.text) end();
    else land();
  });
  // The outline stands off with it until the page holding the move is measured.
  useLayoutEffect(() => {
    if (!carry.current) show(0, 0);
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- only a new measure ends it
  }, [measured]);
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- once, as the person goes
  useEffect(() => () => end(), []);
}

/** Calls `then` as a step of this person's is heard: what their hand held is in the page now. */
function useHeardFrom(
  person: RoomPerson,
  then: (state: DesignSessionState, before: DesignSessionState) => void,
) {
  const store = useDesignSessionStore();
  const now = useRef(then);
  useLayoutEffect(() => {
    now.current = then;
  });
  useEffect(
    () =>
      store.subscribe((state, before) => {
        if (state.heardFrom !== before.heardFrom && state.heardFrom?.seat === person.id)
          now.current(state, before);
      }),
    [store, person.id],
  );
}

/**
 * A hold of pages by another person's hand, played on this canvas as their hand goes: it rides
 * the played pointer from where it took them, as a carried thing does (`held` gives what is shown
 * for an offset, in the canvas's pixels). It ends as their step comes (`heardFrom`), or as the hand
 * lets go and has played there with none heard (their step comes before the let-go: none, nothing
 * was put down); then the pages stand as this canvas has them.
 */
function useRidden(
  person: RoomPerson,
  /** Which hold of theirs: one each, at once. */
  which: string,
  said: { readonly pages: ReadonlyArray<string>; readonly x: number; readonly y: number } | null,
  held: (pages: ReadonlyArray<string>, by: { x: number; y: number }) => PageHeld,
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
  } | null>(null);
  /** Their step came for what they held: a hold said again on the page holding it moves nothing. */
  const settled = useRef(false);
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
    ride.current = null;
    shows(one.pages, null);
  };
  const pages = said?.pages.join("\u0000") ?? "";
  const x = said?.x ?? 0;
  const y = said?.y ?? 0;
  useEffect(() => {
    let one = ride.current;
    if (!said) settled.current = false;
    else if (settled.current) return;
    if (!said) {
      if (!one || one.dropAt !== null) return;
      const clock = hand.clock();
      if (!one.riding || !clock || clock.play >= clock.newest) end();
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
      };
      ride.current = one;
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
        end();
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
  useHeardFrom(person, () => {
    if (ride.current) settled.current = true;
    end();
  });
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- once, as the person goes
  useEffect(() => () => end(), []);
}

/**
 * Pages a person pulls by their names, travelling on this canvas as their hand goes, with all that
 * stands on them (`heldPageBox`).
 */
function usePulled(person: RoomPerson) {
  const pull = person.here.pull ?? null;
  useRidden(person, "pull", pull && { pages: pull.p, x: pull.x, y: pull.y }, (_, by) => by);
}

/**
 * A page a person holds by its bottom edge, as tall on this canvas as their hand makes it.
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
  );
}

/**
 * What a person changes by hand, shown on this canvas's page while they do it (`RoomLook`): the
 * values they said, played on their hand's clock as their pointer is (a drag's passing through
 * those between, each press at its moment), never written. Let go into a change, they play to
 * their end and go: the page holds the change by then (their steps come before). Broken off,
 * they go back calmly. Nothing where this person's own hand is, nor on a page that is a picture now.
 */
function useLooked(
  person: RoomPerson,
  /** Their outline and name, drawn from the same values at every frame: frame and thing are one. */
  follow: (values: ReadonlyMap<NodeId, RoomValues>) => void,
) {
  const store = useDesignSessionStore();
  const look = person.here.look ?? null;
  // The outline as this render measured it: the frame loop runs across renders.
  const following = useRef(follow);
  useLayoutEffect(() => {
    following.current = follow;
  });
  type Shown = {
    /** Each gesture its own: one let go plays to its end while the next goes. */
    who: string;
    s: string;
    /** Its elements by id where said, else as named. */
    key: string;
    n: ReadonlyArray<NodeId>;
    i: ReadonlyArray<string> | undefined;
    said: Array<ReadonlyArray<RoomValues>>;
    newest: number;
    /** Its values: played as the pointer is. */
    playback: HandPlayback | null;
    kept: boolean;
    /** A step of theirs was heard since it began: the page holding its values is drawn next. */
    heard: boolean;
    frame: number;
    /** What it shows on this page now, by element. */
    looks: Record<NodeId, RoomValues>;
  };
  const shown = useRef<Shown | null>(null);
  const all = useRef(new Set<Shown>());
  const gestures = useRef(0);
  useHeardFrom(person, () => {
    for (const one of all.current) one.heard = true;
  });
  /** The newest value heard, on the hand's clock: a look said again (named anew) plays nothing again. */
  const heard = useRef(-Infinity);
  const tell = (one: Shown, message: Omit<Extract<ToFrame, { kind: "carried" }>, "kind" | "who">) =>
    store
      .getState()
      .frame(one.s)
      ?.post({ kind: "carried", who: one.who, ...message });
  /**
   * Ended: broken off, back calmly (`ease`); let go with their step heard, kept until the frame
   * draws the page holding it; let go with none (their step comes first: nothing was set), gone.
   */
  const stop = (one: Shown, ease: boolean) => {
    cancelAnimationFrame(one.frame);
    const lands = one.kept && one.heard && !ease;
    if (lands) show(one, one.said.length - 1);
    tell(
      one,
      lands
        ? { moves: {}, looks: one.looks, landing: HEARD_LANDS_MS }
        : { moves: {}, ...(ease ? { ease: true } : {}) },
    );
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
   * The values at a place among those said, on the elements as this page names them now; none on
   * what this person's own hand is on.
   */
  const show = (one: Shown, at: number) => {
    const own = store.getState().handLook;
    const mine = new Set(own?.screen === one.s ? own.nodes : []);
    const values = valuesAt(one.said, at);
    const n = one.i ? one.i.map((id) => nodeOfId(store, one.s, id) ?? "") : one.n;
    const looks: Record<NodeId, RoomValues> = {};
    for (const [index, node] of n.entries())
      if (node !== "" && !mine.has(node)) looks[node] = values[index]!;
    tell(one, { moves: {}, looks });
    one.looks = looks;
    followAll();
  };
  useEffect(() => {
    let one = shown.current;
    if (!look) {
      // Let go into a change: it plays to its end and goes. Broken off: back, calmly.
      if (one && !one.kept) stop(one, true);
      return;
    }
    const key = `${look.s}\n${(look.i ?? look.n).join(" ")}`;
    if (look.t <= heard.current) {
      if (one?.key !== key) return;
      one.n = look.n;
      // Let go with its last values: played out already, it lands now; else at the end of its play.
      if (look.l === 1 && !one.kept) {
        one.kept = true;
        if (!one.frame) stop(one, false);
      }
      return;
    }
    heard.current = look.t;
    if (one && one.key !== key) {
      stop(one, !one.kept);
      one = null;
    }
    if (!one) {
      gestures.current += 1;
      one = {
        who: `${person.id}\u0000look\u0000${String(gestures.current)}`,
        s: look.s,
        key,
        n: look.n,
        i: look.i,
        said: [],
        newest: -Infinity,
        playback: null,
        kept: false,
        heard: false,
        frame: 0,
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
      current.newest = point.t;
      return [{ t: point.t, x: current.said.length - 1, y: 0 }];
    });
    current.kept = look.l === 1;
    const heardPath = hearPath(current.playback, path, now, LOOK_STILL_MS);
    current.playback = heardPath;
    if (!heardPath) return;
    // Less motion, or a page that is a picture now: the newest values at once, no frames.
    if (prefersReducedMotion() || store.getState().frame(current.s) === undefined) {
      playNewest(heardPath);
      if (current.kept) stop(current, false);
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
        stop(current, false);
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
      for (const one of all.current) stop(one, true);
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
 * so their letters stand at once and each frame is told one line once; an element gone takes them
 * along. Only here is it decided what of the room's typing stands: a frame lays the line it is told.
 */
/**
 * The theme's values others drag, on every page here that uses them (`hearTone`), each person's
 * apart, two at once both; taken away as they go, or held until the change they were let go into
 * is drawn. Read again as the files change: a page that comes to use the variable shows it too.
 */
function useHeardTones(people: ReadonlyArray<RoomPerson>) {
  const store = useDesignSessionStore();
  const files = useDesignSession((s) => s.files);
  const heard = useRef(new Map<string, string>());
  const tones = people.flatMap((person) =>
    person.here.tone ? [[person.id, person.here.tone] as const] : [],
  );
  const key = JSON.stringify(tones);
  useEffect(() => {
    const now = new Map<string, string>();
    for (const [who, tone] of JSON.parse(key) as Array<[string, RoomTone]>) {
      now.set(who, JSON.stringify(tone));
      store.getState().hearTone(who, {
        name: tone.n,
        theme: tone.th ?? null,
        value: tone.v,
        kept: tone.l === 1,
      });
    }
    for (const who of heard.current.keys()) if (!now.has(who)) store.getState().hearTone(who, null);
    heard.current = now;
  }, [key, files, store]);
  useEffect(
    () => () => {
      for (const who of heard.current.keys()) store.getState().hearTone(who, null);
    },
    [store],
  );
}

function useHeardLines(people: ReadonlyArray<RoomPerson>) {
  const store = useDesignSessionStore();
  // What is saved here meanwhile (somebody's words their field has not taken in yet) stands in the
  // line too: every line is laid again on the page as it is now.
  const files = useDesignSession((s) => s.files);
  // A frame that drew a new page let go of every line heard on it (its elements are named anew):
  // each is told again once it has.
  const drawn = useDesignSession((s) => s.drawn);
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
  useEffect(() => {
    const now = new Map<string, HeardTyping>();
    for (const person of people) {
      const typing = person.here.typing;
      if (!typing || typing.t === undefined) continue;
      const node = typing.n[0];
      // A thing of theirs this page does not hold yet is kept by its id: their words stand in it
      // as it comes.
      const id = node === undefined ? (typing.i?.[0] ?? null) : idOfNode(store, typing.s, node);
      if (node === undefined && id === null) continue;
      now.set(person.id, {
        s: typing.s,
        node: node ?? "",
        id,
        laid: laidOf(typing) ?? null,
        typed: typing.t,
      });
    }
    /** Each element's typists. */
    const lines = new Map<string, { s: string; node: NodeId; typing: Typist[] }>();
    for (const [who, one] of now) {
      const node = one.id === null ? one.node : nodeOfId(store, one.s, one.id);
      // Its element gone (or not here yet): the words go with it, never left standing on another.
      if (node === null) continue;
      const key = `${one.s}\u0000${one.id ?? node}`;
      const line = lines.get(key) ?? { s: one.s, node, typing: [] };
      line.typing.push({ who, laid: one.laid, typed: one.typed });
      lines.set(key, line);
    }
    for (const [key, line] of lines) {
      const words = lineNow(pageWordsOf(store, line.s, line.node) ?? "", line.typing);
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
    // Also when a page changed (`files`) or a frame drew one (`drawn`): every line is laid again.
  }, [people, files, drawn, store]);
  useEffect(
    () => () => {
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
  useEffect(() => {
    if (s === undefined || x === undefined || y === undefined) return;
    const corner = worldOf(store, { s, x, y });
    const draw = (at: { x: number; y: number } | null) => {
      const element = shape.current;
      if (!element) return;
      element.style.visibility = corner && at ? "visible" : "hidden";
      if (corner && at) Object.assign(element.style, worldBox(boxBetween(corner, at)));
    };
    draw(hand.at());
    return hand.listen(draw);
  }, [hand, s, x, y, store]);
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
 * choice; the text they type, named on it. Their name stands on what they chose only while their
 * pointer, which carries it, is out of sight (`named`).
 */
const PersonElements = memo(function PersonElements({
  person,
  lane,
  named: nameShown,
}: {
  readonly person: RoomPerson;
  readonly lane: number;
  readonly named: boolean;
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
      ) : selPlace && first && person.here.photo ? (
        // Their photo editor is open on the picture they chose: said always, as typing is.
        <HeldBy
          at={{ x: selPlace.x + first.x, y: selPlace.y + first.y }}
          lane={lane}
          person={person}
          ref={named}
          words={`${person.name} edits this photo`}
        />
      ) : selPlace && first && nameShown ? (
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
  useHeardTones(people);
  const hands = useHands(people);
  // A step heard over the room stands while the seat that made it is here.
  const store = useDesignSessionStore();
  useEffect(() => store.getState().seatsHere(new Set(people.map(({ id }) => id))), [people, store]);
  // Said once: on their pointer where it is in sight, else on what they hold.
  const named = new Set(
    people
      .filter(
        ({ id, here }) =>
          here.typing != null || here.p == null || spots.get(personPlate(id))?.away === true,
      )
      .map(({ id }) => id),
  );
  const held = heldLanes(people.filter(({ id }) => named.has(id)));
  return (
    <HandsContext value={hands}>
      {people.map((person) => (
        <PersonElements
          key={`elements-${person.id}`}
          lane={held.get(person.id) ?? 0}
          named={named.has(person.id)}
          person={person}
        />
      ))}
      {people.map((person) => (
        <PersonBox key={`box-${person.id}`} person={person} />
      ))}
      {people.map((person) => (
        <PersonPointer
          key={`pointer-${person.id}`}
          onPlateSize={onPlateSize}
          person={person}
          spot={spots.get(personPlate(person.id))}
        />
      ))}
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
     * The person's words per file, with the make of the page they were typed into as its Mate told
     * it, and whether that page was seen taken away since.
     */
    const own = new Map<
      string,
      {
        text: string;
        words: OwnWords;
        made: DesignText["made"];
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
        offered: pageOffered(store.getState().offers, store.getState().files),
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
          made: state.files.get(file)?.made,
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
        if (mine.gone && mine.made !== undefined && !state.sameMakeNow(file, mine.made)) {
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
        else own.set(file, { text: now, words: kept, made: state.files.get(file)?.made });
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
