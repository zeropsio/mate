/**
 * Boxes in a run's card whose height eases to what they hold (pass 39): the
 * history's scroll as lines join it, the live slot as its rows come and go, a
 * bubble or a card of calls as what it holds grows. What a box holds is laid
 * out at once; the box shows the height it showed before and travels from
 * there to its own (`runTravel`), shrinking or growing alike — one mechanism
 * for both: growing at once while only a shrink eased took the card's bottom
 * edge 112 px down and 45 back (2026-11-10). A change of its target mid-way
 * sets off again from where it stands. Inside the box nothing moves: what grew
 * is uncovered at its foot, and what stands under the box rides its edge,
 * because the layout carries it.
 *
 * Only a change the page's code made grows a box by a travel, and only a box
 * its rooms say `grows`: what grows with no code of the page's — a picture's
 * bytes decoding, a font, the window — takes its height at once, so pixels
 * already laid out are never clipped by an older height.
 *
 * A change is heard as the page's code makes it, before the browser lays the
 * page out (a MutationObserver), so the box takes its old height before any
 * frame — or the conversation's list, which measures its rows — sees the new
 * one. The innermost box that changed eases; one holding it keeps the height
 * that box shows, and follows it as laid out, so two eases never stack.
 *
 * Boxes ease only while `eases()` says so — any run, live or ended; a first
 * paint, a resync or reduced motion take their height at once.
 */
import { useLayoutEffect, useRef, type RefObject } from "react";

import { prefersReducedMotion } from "~/lib/reducedMotion";
import { PERSON_INPUT_MS, SETTLED_PX } from "./runMotion.logic";
import { type Travel, type Travels, createTravels } from "./runTravel";

export interface Rooms {
  /**
   * How much taller the root will stand once it has eased than what it holds
   * will have grown by then: what a scroll at its foot will not need to scroll.
   */
  readonly pending: () => number;
  /**
   * Hears what changed since, now: called in a layout effect, a box takes its
   * old height before the conversation's list measures the rows in the same
   * commit.
   */
  readonly flush: () => void;
  /**
   * `element` — a box under the root, drawn this commit — eases from `height`
   * to its own: a line landing from the live slot grows from the height it
   * showed there.
   */
  readonly easeFrom: (element: HTMLElement, height: number) => void;
  /** Whether a box eases this moment. */
  readonly easing: () => boolean;
  /** Every box takes its own height now; what changes after eases again. */
  readonly settle: () => void;
  /** Stops easing: every box takes its own height. */
  readonly stop: () => void;
}

/** Said on a box while it holds a height of its own: what it holds is read without it. */
const EASING = "data-room-easing";

/**
 * The boxes holding a height this moment, of every set of rooms: a box's own
 * height is read with the ones around it let go (`natural`), found here and
 * never by walking a card a long run fills with thousands of rows.
 */
const holding = new Set<HTMLElement>();

/**
 * The root of every set of rooms, as its box: a box of another set easing
 * inside it or beside it moves it between two of its own readings (`follows`).
 */
const roots = new Set<Box>();

/**
 * Where each run's scroll last stood, as its own code put it or read it
 * (`noteScrollTop`). A change laid out before a box takes its old height —
 * a row leaving the slot frees room the card gives the history at once —
 * makes the browser clamp the scroll down, and it keeps that clamp: once the
 * boxes hold their heights, it is put back (`clamps`).
 */
const scrollTops = new Map<HTMLElement, number>();

/** A run's scroll stands at `scroll.scrollTop` by its own code's doing or the person's. */
export function noteScrollTop(scroll: HTMLElement): void {
  scrollTops.set(scroll, scroll.scrollTop);
}

/** A run's scroll leaves the page: nothing keeps it. */
export function forgetScrollTop(scroll: HTMLElement): void {
  scrollTops.delete(scroll);
  clamps.delete(scroll);
}

/**
 * The scrolls a draw clamped, by the top it clamped each to: heard as the
 * draw's change is, before any box takes its old height back. Only those are
 * put back (`unclamp`): a move of the page's with no input — a find in page,
 * Tab into the card, a screen reader — leaves its scroll above its furthest
 * top, never at it, and stands (the p43 final check: a word arriving in the
 * same task as a find undid it).
 */
const clamps = new Map<HTMLElement, number>();

/**
 * Notes the scrolls in `card` that a draw clamped — standing at their
 * furthest top, below where they last stood — and returns where each stands,
 * so what the boxes clamp as they take their old heights back is noted too
 * (`clampedSince`).
 */
function markClamps(card: Element): ReadonlyArray<readonly [HTMLElement, number]> {
  return scrollsIn(card).map((scroll) => {
    const top = scroll.scrollTop;
    const furthest = scroll.scrollHeight - scroll.clientHeight;
    if (top < scrollTops.get(scroll)! - 0.5 && Math.abs(top - furthest) <= 1)
      clamps.set(scroll, top);
    return [scroll, top] as const;
  });
}

/** Notes the scrolls the boxes' own holding moved down since `stood`: their own clamp, in this one turn. */
function clampedSince(stood: ReadonlyArray<readonly [HTMLElement, number]>): void {
  for (const [scroll, top] of stood) {
    const now = scroll.scrollTop;
    if (now < top - 0.5 && now < scrollTops.get(scroll)! - 0.5) clamps.set(scroll, now);
  }
}

/**
 * Puts back the following scrolls of the card around `element` that a draw
 * clamped down, still where the clamp left them: read from the few scrolls
 * noted, never by walking the card, which a long run fills with thousands of
 * rows.
 */
export function unclamp(element: HTMLElement): void {
  // Drawn outside a page (a test's stand-in), nothing laid it out.
  if (typeof element.closest !== "function") return;
  const card = cardOf(element);
  for (const scroll of scrollsIn(card)) {
    const clamped = clamps.get(scroll);
    if (clamped === undefined) continue;
    clamps.delete(scroll);
    // A move the person just made in the card is theirs to keep; typing in
    // the composer is no move of it.
    if (personActedWithin(PERSON_INPUT_MS, card)) continue;
    if (!scroll.hasAttribute("data-follows") || Math.abs(scroll.scrollTop - clamped) > 0.5)
      continue;
    scroll.scrollTop = scrollTops.get(scroll)!;
  }
}

/**
 * Where a run's scroll stands as last painted: a draw's clamp that its rooms are still to put
 * back (`unclamp`) was never painted, and the top it stood at before stands for it. Read between
 * two commits of one task — the second a landing's — the clamp read as the person's scroll, and
 * the lines glided from 88 px under where they stood (a check landing shorter than its row).
 */
export function scrollTopAsPainted(scroll: HTMLElement): number {
  return clamps.has(scroll) ? (scrollTops.get(scroll) ?? scroll.scrollTop) : scroll.scrollTop;
}

/**
 * How much taller the boxes under `root` will stand once eased than they show: each holds the
 * height it showed while what it holds grew (`EASING`), and its content says the rest.
 */
export function grownUnder(root: HTMLElement): number {
  let grown = 0;
  for (const box of root.querySelectorAll<HTMLElement>(`[${EASING}]`)) {
    // One inside another that holds is counted in that one's content.
    const holder = box.parentElement?.closest(`[${EASING}]`) ?? null;
    if (holder !== null && root.contains(holder)) continue;
    grown += Math.max(0, box.scrollHeight - box.offsetHeight);
  }
  return grown;
}

/** The run's card around `element`, or itself outside one. */
function cardOf(element: HTMLElement): Element {
  return element.closest("[data-run-chat]") ?? element;
}

/** The noted scrolls in `card`; one gone from the page is forgotten. */
function scrollsIn(card: Element): HTMLElement[] {
  const scrolls: HTMLElement[] = [];
  for (const scroll of scrollTops.keys()) {
    if (!scroll.isConnected) {
      scrollTops.delete(scroll);
      clamps.delete(scroll);
    } else if (card.contains(scroll)) scrolls.push(scroll);
  }
  return scrolls;
}

/** Said on the root of a set of rooms: what holds it leaves what changes inside to it. */
const ROOM_ROOT = "data-room-root";

/** Hides what a growing box does not show yet, below its edge only: rings and marks beside it stay. */
const CLIP_BELOW = "inset(-48px -96px -2px -96px)";

/** Rooms that never ease: drawn outside a page (a test's renderer). */
const STILL: Rooms = {
  pending: () => 0,
  easeFrom: () => undefined,
  flush: () => undefined,
  easing: () => false,
  settle: () => undefined,
  stop: () => undefined,
};

interface Box {
  readonly element: HTMLElement;
  readonly clips: boolean;
  readonly content: Set<Element>;
  /** Whether a change the page's code made grows it by a travel, as one shrinks it. */
  readonly grows: boolean;
  /** The height it shows while it eases; null: its own. */
  shown: number | null;
  /** Where the ease in flight set off from, and the travel it goes by. */
  from: number;
  travel: Travel | null;
  target: number;
  /** Its height as last laid out at rest: where an ease starts. */
  rested: number;
  /**
   * Changed while nobody could see it (`away`), unread: what it showed then
   * is unknown, so the next change heard in sight takes its height at once.
   */
  stale: boolean;
}

/** Eases one box from the height `from` to its own, once: at rest it hears nothing more. Returns its undo. */
export function easeRoomFrom(room: HTMLElement, from: number): () => void {
  let stopAtRest: (() => void) | null = null;
  const eased = easeRooms({
    root: room,
    selector: ":not(*)",
    eases: () => true,
    rootClips: true,
    grows: () => true,
    afterStep: () => stopAtRest?.(),
  });
  stopAtRest = () => {
    if (!eased.easing()) eased.stop();
  };
  eased.easeFrom(room, from);
  stopAtRest();
  return () => eased.stop();
}

export function easeRooms({
  root,
  selector,
  eases,
  rootClips = false,
  attributes = [],
  grows = () => false,
  travels = createTravels(),
  afterStep,
}: {
  /** A box itself, and what holds the others. */
  readonly root: HTMLElement;
  /** The boxes under it that ease too, each from when it is first drawn. */
  readonly selector: string;
  readonly eases: () => boolean;
  /** Whether the root hides what it does not show yet; a scroll scrolls it instead. */
  readonly rootClips?: boolean;
  /** Attributes of what it holds that change its height, besides a class, `hidden` and `open`. */
  readonly attributes?: ReadonlyArray<string>;
  /**
   * The boxes that grow by a travel as they shrink by one: where what grew is
   * to be uncovered at the box's foot. Elsewhere growth takes its room at once.
   */
  readonly grows?: (element: HTMLElement) => boolean;
  /** The travels of its card (`runTravel`): the boxes of every set a draw changes go by one. */
  readonly travels?: Travels;
  /**
   * Called in each frame once its boxes show their heights, before anything
   * else reads the page: a scroll keeps to its foot in the frame its room
   * changed, never the next.
   */
  readonly afterStep?: () => void;
}): Rooms {
  if (
    typeof ResizeObserver === "undefined" ||
    typeof MutationObserver === "undefined" ||
    typeof requestAnimationFrame !== "function" ||
    typeof HTMLElement === "undefined" ||
    !(root instanceof HTMLElement)
  ) {
    return STILL;
  }
  const boxes = new Map<Node, Box>();
  const contentBoxes = new Map<Element, Set<Box>>();
  let frame = 0;
  const heightOf = (element: HTMLElement) => element.getBoundingClientRect().height;
  const show = (box: Box, height: number | null) => {
    box.shown = height;
    box.element.style.height = height === null ? "" : `${height}px`;
    if (box.clips) box.element.style.clipPath = height === null ? "" : CLIP_BELOW;
    box.element.toggleAttribute(EASING, height !== null);
    if (height === null) {
      holding.delete(box.element);
      box.travel = null;
    } else holding.add(box.element);
  };
  /**
   * The box's height as laid out with what it holds, the boxes inside it as
   * they show — and every other box of its card that holds a height, of any
   * set, let go for the reading: the ones holding it never squeeze it, and
   * the ones beside it stand as they will once they have eased, so the
   * history reads the room the slot is giving it before either has moved.
   */
  const natural = (box: Box) => {
    const card = cardOf(box.element);
    // Read before any height is let go: the reading lays the card out
    // without them for a moment, and the browser clamps its scrolls to that.
    const tops = scrollsIn(card).map((scroll) => [scroll, scroll.scrollTop] as const);
    const held: Array<readonly [HTMLElement, string]> = [];
    for (const holder of holding) {
      if (holder === box.element || box.element.contains(holder)) continue;
      if (!holder.isConnected) holding.delete(holder);
      else if (card.contains(holder)) {
        held.push([holder, holder.style.height]);
        holder.style.height = "";
      }
    }
    const own = box.element.style.height;
    box.element.style.height = "";
    const height = heightOf(box.element);
    box.element.style.height = own;
    for (const [holder, height] of held) holder.style.height = height;
    // Each scroll is put back where it stood: the clamp was this reading's
    // own layout, never the person's move (the p43 verification: a keydown
    // in the composer left the clamp, read next as a move of theirs, and the
    // history stopped following). Not while the person moves it — a write
    // cuts a smooth scroll of theirs short (PageUp, a wheel's tick), and the
    // clamp is then read with their move.
    for (const [scroll, top] of tops) {
      if (scroll.scrollTop !== top && !personActedWithin(PERSON_INPUT_MS, card)) {
        scroll.scrollTop = top;
      }
    }
    return height;
  };
  const release = (box: Box) => {
    show(box, null);
    box.rested = heightOf(box.element);
  };
  /**
   * Nobody sees the card: a tab out of sight, or a conversation's list kept
   * out of sight (`KeptTimelines`), which may not even be laid out. Its boxes
   * read nothing — a reading there lays out a list nobody shows — and let go
   * of any height they held.
   */
  const away = () => outOfSight() || root.closest("[data-kept-timeline]") !== null;
  const letGo = (box: Box) => {
    if (box.shown !== null) show(box, null);
    box.stale = true;
  };
  const step = (now: number) => {
    frame = 0;
    if (away()) {
      for (const box of boxes.values()) if (box.shown !== null) letGo(box);
      return;
    }
    let easing = false;
    const stepped: Box[] = [];
    for (const box of boxes.values()) {
      if (box.shown === null || box.travel === null) continue;
      stepped.push(box);
      if (!eases() || prefersReducedMotion()) {
        release(box);
        continue;
      }
      // What it holds may have moved on since (a box inside it easing, a
      // height animated in it): it travels to that, by the same share.
      box.target = natural(box);
      const share = box.travel.progress(now);
      const next = box.from + (box.target - box.from) * share;
      if (share >= 1 || Math.abs(box.target - next) < SETTLED_PX) {
        release(box);
      } else {
        show(box, next);
        easing = true;
      }
    }
    if (easing) frame = requestAnimationFrame(step);
    if (stepped.length > 0) follows(stepped);
    afterStep?.();
  };
  /**
   * The boxes at rest that the ones just shown moved — the ones holding them,
   * and the roots of the card's other sets, squeezed or carried beside them —
   * stand as laid out now: a change heard before the frame is over (a draw
   * made in it) is told against this, never read as theirs. A card growing
   * by its history's travel held the height of the frame before, and its
   * slot stood 19 px past its edge.
   */
  const follows = (stepped: ReadonlyArray<Box>) => {
    for (const box of stepped) {
      for (let node = box.element.parentNode; node !== null; node = node.parentNode) {
        const holder = boxes.get(node);
        if (holder !== undefined && holder.shown === null) {
          holder.rested = heightOf(holder.element);
        }
        if (node === root) break;
      }
    }
    const card = cardOf(root);
    for (const other of roots) {
      if (other.shown === null && other.element !== root && card.contains(other.element)) {
        other.rested = heightOf(other.element);
      }
    }
  };
  /**
   * What `box` holds changed — by the page's code (`coded`), or with none of
   * it, its size alone: it travels from what it showed to its new height.
   */
  const heard = (box: Box, coded: boolean) => {
    if (box.stale || Number.isNaN(box.rested)) {
      // What it showed while nobody saw it, or before it was first laid out, is not known: it is
      // simply there.
      box.stale = false;
      if (box.shown !== null) release(box);
      else box.rested = natural(box);
      return;
    }
    const height = natural(box);
    if (box.shown !== null && !coded) {
      // Easing shut, and what it holds outgrew the height it shows with no
      // code of the page's (a picture decoding): it takes its room now.
      if (height > box.shown && box.target < box.from) release(box);
      // Else what it holds moving on (a box inside it easing, a height
      // animated in it) is read in its next frame, and it goes on by the
      // travel it set off with.
      return;
    }
    const from = box.shown ?? box.rested;
    // Growth nothing of the page's code made, or of a box that is not to be
    // uncovered, takes its room now: holding an older height clips what is
    // already laid out.
    const atOnce = height > from && !(coded && box.grows && !animatesInside(box.element));
    if (atOnce || !eases() || prefersReducedMotion() || outOfSight()) {
      if (box.shown !== null) release(box);
      else box.rested = height;
      return;
    }
    if (box.shown !== null) {
      // The same way it is going already.
      if (Math.abs(height - box.target) < SETTLED_PX) return;
      // Its new height is the one it stands at: it is there.
      if (Math.abs(height - from) < 1) {
        release(box);
        return;
      }
    } else if (Math.abs(height - from) < 1) {
      box.rested = height;
      return;
    }
    box.from = from;
    box.target = height;
    const travel = travels.current();
    travel.reach(height - from);
    // It sets off from the height it showed before what it holds changed.
    show(box, from);
    box.travel = travel;
    if (frame === 0) frame = requestAnimationFrame(step);
  };
  // Observe what each box holds, whose natural size still changes while the box holds a height.
  const sizes = new ResizeObserver((entries) => {
    const touched = new Set<Box>();
    for (const entry of entries) {
      for (const box of contentBoxes.get(entry.target) ?? []) touched.add(box);
      const box = boxes.get(entry.target);
      if (box !== undefined && box.shown === null) box.rested = heightOf(box.element);
    }
    if (away()) {
      for (const box of touched) letGo(box);
      return;
    }
    for (const box of [...touched].sort((a, b) => depthOf(b.element) - depthOf(a.element)))
      heard(box, false);
  });
  const watchContent = (box: Box) => {
    for (const content of box.content) {
      if (content.parentElement === box.element) continue;
      const owners = contentBoxes.get(content)!;
      owners.delete(box);
      if (owners.size === 0) {
        contentBoxes.delete(content);
        if (!boxes.has(content)) sizes.unobserve(content);
      }
      box.content.delete(content);
    }
    for (const content of box.element.children) {
      if (box.content.has(content)) continue;
      box.content.add(content);
      const owners = contentBoxes.get(content) ?? new Set<Box>();
      owners.add(box);
      contentBoxes.set(content, owners);
      sizes.observe(content);
    }
  };
  const add = (element: HTMLElement, clips: boolean) => {
    if (boxes.has(element)) return;
    const box: Box = {
      element,
      clips,
      content: new Set(),
      grows: grows(element),
      shown: null,
      from: 0,
      travel: null,
      target: 0,
      // Its height is read once laid out (`sizes`' first word of it), never here: a read here
      // lays out the page in the middle of the draw that added it, once for every box.
      rested: Number.NaN,
      stale: false,
    };
    boxes.set(element, box);
    sizes.observe(element);
    watchContent(box);
  };
  add(root, rootClips);
  for (const element of root.querySelectorAll<HTMLElement>(selector)) add(element, true);
  const hear = (records: ReadonlyArray<MutationRecord>) => {
    const touched = new Set<Box>();
    for (const record of records) {
      // What changed inside another set of rooms is theirs: it shows here as
      // their box easing, laid out. That set's own root shown or hidden is this
      // one's: it opens or gives back room here (a card's slot showing its first
      // line under the head grew the card 42 px in a frame).
      const at = record.target instanceof Element ? record.target : record.target.parentElement;
      const owner = at?.closest(`[${ROOM_ROOT}]`) ?? null;
      const ownRoot = record.type === "attributes" && record.target === owner;
      if (owner !== null && owner !== root && root.contains(owner) && !ownRoot) continue;
      for (const node of record.addedNodes) {
        if (!(node instanceof HTMLElement)) continue;
        if (node.matches(selector)) add(node, true);
        for (const element of node.querySelectorAll<HTMLElement>(selector)) add(element, true);
      }
      // Every box holding what changed, up to the root.
      for (let node: Node | null = record.target; node !== null; node = node.parentNode) {
        const box = boxes.get(node);
        if (box !== undefined) touched.add(box);
        if (node === root) break;
      }
    }
    for (const [element, box] of boxes) {
      watchContent(box);
      if (box.element.isConnected) continue;
      for (const content of box.content) {
        const owners = contentBoxes.get(content)!;
        owners.delete(box);
        if (owners.size === 0) {
          contentBoxes.delete(content);
          sizes.unobserve(content);
        }
      }
      sizes.unobserve(box.element);
      boxes.delete(element);
      touched.delete(box);
    }
    if (touched.size > 0 && away()) {
      for (const box of touched) letGo(box);
      return;
    }
    // The innermost first: one holding it then hears it at the height it shows.
    const order = [...touched].sort((a, b) => depthOf(b.element) - depthOf(a.element));
    // What the draw clamped, read before any box takes its old height back,
    // and what the boxes clamp taking it back while another set's do not yet
    // hold theirs (the history's lines held before the slot's room).
    const stood = order.length > 0 ? markClamps(cardOf(root)) : [];
    for (const box of order) heard(box, true);
    clampedSince(stood);
    // Once every set has heard it (the observers' turn ends first).
    if (order.length > 0) queueMicrotask(() => unclamp(root));
  };
  const changes = new MutationObserver(hear);
  changes.observe(root, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["class", "hidden", "open", ...attributes],
  });
  root.setAttribute(ROOM_ROOT, "");
  const rootBox = boxes.get(root)!;
  roots.add(rootBox);
  return {
    pending: () => {
      let pending = rootBox.shown === null ? 0 : rootBox.target - rootBox.shown;
      for (const box of boxes.values()) {
        if (box !== rootBox && box.shown !== null) pending -= box.target - box.shown;
      }
      return pending;
    },
    easeFrom: (element, height) => {
      const records = changes.takeRecords();
      if (records.length > 0) hear(records);
      if (!root.contains(element)) return;
      if (away()) {
        for (const box of boxes.values()) letGo(box);
        return;
      }
      if (!boxes.has(element)) add(element, true);
      const box = boxes.get(element)!;
      if (box.shown !== null) return;
      box.rested = height;
      heard(box, true);
    },
    easing: () => frame !== 0,
    flush: () => {
      const records = changes.takeRecords();
      if (records.length > 0) hear(records);
    },
    settle: () => {
      for (const box of boxes.values()) if (box.shown !== null) release(box);
    },
    stop: () => {
      root.removeAttribute(ROOM_ROOT);
      roots.delete(rootBox);
      changes.disconnect();
      sizes.disconnect();
      cancelAnimationFrame(frame);
      frame = 0;
      for (const box of boxes.values()) if (box.shown !== null) show(box, null);
      boxes.clear();
      contentBoxes.clear();
    },
  };
}

/**
 * Whether a height the page animates inside `element` plays this moment (a
 * burst of words gliding their box open): the box follows it as laid out,
 * frame by frame — a travel of its own on top would hide the newest words
 * under an older height until it caught up.
 */
function animatesInside(element: HTMLElement): boolean {
  if (typeof element.getAnimations !== "function") return false;
  return element.getAnimations({ subtree: true }).some((animation) => {
    const effect = animation.effect;
    if (animation.playState !== "running" || !(effect instanceof KeyframeEffect)) return false;
    return (
      effect.target !== element && effect.getKeyframes().some((keyframe) => "height" in keyframe)
    );
  });
}

function depthOf(element: Element): number {
  let depth = 0;
  for (let node = element.parentElement; node !== null; node = node.parentElement) depth += 1;
  return depth;
}

/** Where the person last gave the page an input that can scroll. */
let lastInputTarget: EventTarget | null = null;

/** When the person last gave the page an input that can scroll; heard from the first room on. */
let lastInputAt = Number.NEGATIVE_INFINITY;
let inputHeard = false;

function personActedWithin(ms: number, card: Element): boolean {
  if (!inputHeard && typeof document !== "undefined") {
    inputHeard = true;
    const heard = (event: Event) => {
      lastInputAt = performance.now();
      lastInputTarget = event.target;
    };
    for (const type of ["wheel", "touchmove", "keydown", "pointerdown"]) {
      document.addEventListener(type, heard, { capture: true, passive: true });
    }
  }
  return (
    performance.now() - lastInputAt <= ms &&
    lastInputTarget instanceof Node &&
    card.contains(lastInputTarget)
  );
}

/** A tab out of sight: nobody watches a box ease. */
function outOfSight(): boolean {
  return typeof document !== "undefined" && document.visibilityState === "hidden";
}

/**
 * A box of its own — a card outside a run's chat, as what runs in the
 * background comes and goes — whose height eases (`easeRooms`) from its
 * first draw on, while `eases`. Returns the ref to put on it.
 */
export function useEasedRoom<T extends HTMLElement>(eases: boolean): RefObject<T | null> {
  const ref = useRef<T | null>(null);
  const easesRef = useRef(eases);
  const roomsRef = useRef<Rooms | null>(null);
  useLayoutEffect(() => {
    easesRef.current = eases;
  }, [eases]);
  useLayoutEffect(() => {
    const root = ref.current;
    if (root === null) return;
    const rooms = easeRooms({
      root,
      selector: ":not(*)",
      eases: () => easesRef.current,
      rootClips: true,
    });
    roomsRef.current = rooms;
    return () => {
      rooms.stop();
      roomsRef.current = null;
    };
  }, []);
  // Every commit, before the list's row measures it in its own.
  useLayoutEffect(() => roomsRef.current?.flush());
  return ref;
}
