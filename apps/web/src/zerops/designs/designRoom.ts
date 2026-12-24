/**
 * Everyone who has a design open, as the canvas meets them: the people (each through their own
 * Mate, joined by HQ) and those people's Mates drawing. One interface, `DesignRoom`, in the
 * canvas's words; what answers it (HQ's structure socket, `useDesignRoom`; the test page's loop) is
 * chosen where the canvas is mounted. Nothing in it is stored or is a record: a room is who is here now, and after a
 * gap the next word sets it right. Files never travel here: each person's own Mate takes the
 * others' changes and the design's stream brings them.
 */
import type { NodeId } from "@t3tools/shared/design/model";

/** A point on a screen, in the screen's own CSS pixels from its top left. */
export interface RoomPoint {
  /** The screen's file: `home.html`. */
  readonly s: string;
  readonly x: number;
  readonly y: number;
}

/** What a person looks at: the middle of their canvas's free room, on a screen, and their zoom. */
export interface RoomView extends RoomPoint {
  readonly z: number;
}

/** Elements on one screen: what is selected, or the one whose words are being typed. */
export interface RoomElements {
  readonly s: string;
  readonly n: ReadonlyArray<NodeId>;
  /** The mark of the screen's text the names are of: a name is a place in one text. */
  readonly h?: string;
}

/** Elements a person drags, and how far from where they stand, in their screen's own pixels. */
export interface RoomCarry extends RoomElements {
  readonly x: number;
  readonly y: number;
}

/** The element whose words are being typed, and the words as they stand (`t`, when short). */
export interface RoomTyping extends RoomElements {
  readonly t?: string;
}

/** One of a person's own Mate's hands, as their canvas places it. */
export interface RoomHand {
  readonly id: string;
  readonly name: string;
  /** The tint its face wears, as `MateFace` takes it. */
  readonly face: string;
  readonly by: "mate" | "subagent" | "crewmate";
  readonly of: string | null;
  /** Where it rests, on its screen. */
  readonly at: RoomPoint;
}

/**
 * What a person says of themselves. Each member replaces the one said before; null takes it away;
 * a member left out stays as it was.
 */
export interface RoomHere {
  /** The pointer on the canvas, from the screen nearest it; null off the canvas. */
  readonly p?: RoomPoint | null;
  /** Where they look, so that whoever follows them looks there too. */
  readonly v?: RoomView | null;
  readonly sel?: RoomElements | null;
  readonly typing?: RoomTyping | null;
  /** What they drag while it goes: the others see it travel before the change arrives. */
  readonly drag?: RoomCarry | null;
  readonly hands?: ReadonlyArray<RoomHand> | null;
}

/** Someone else who has the design open. */
export interface RoomPerson {
  /** Who they are, across their tabs: one person in two tabs is one. */
  readonly id: string;
  readonly name: string;
  readonly picture: string | null;
  /** What they said of themselves so far, members merged. */
  readonly here: RoomHere;
}

export interface DesignRoom {
  /** Says what of mine changed; the room sends at most about 20 a second and only what changed. */
  readonly say: (here: RoomHere) => void;
  /** Hears the others (never oneself): the whole room at once, then each change. */
  readonly hear: (listener: (people: ReadonlyArray<RoomPerson>) => void) => () => void;
  /**
   * The picture of a person of the organization by their id, here or not (one who changed the
   * design a moment ago): one face for a person wherever the design shows them.
   */
  readonly pictureOf: (id: string) => string | null;
}

/** Only the members that differ from what was said, null for one taken away. */
export function hereChanges(was: RoomHere, now: RoomHere): RoomHere | null {
  const changes: Record<string, unknown> = {};
  const members = new Set([...Object.keys(was), ...Object.keys(now)]);
  for (const member of members) {
    const before = (was as Record<string, unknown>)[member];
    const after = (now as Record<string, unknown>)[member];
    if (JSON.stringify(before) === JSON.stringify(after)) continue;
    changes[member] = after ?? null;
  }
  return Object.keys(changes).length === 0 ? null : (changes as RoomHere);
}

const MAX_NODES = 24;
/**
 * The most words said as they are typed: a person's whole `here` is at most 2 KiB at HQ. Longer
 * words arrive with the change itself.
 */
export const MAX_TYPED = 480;
const MAX_HANDS = 6;
const HAND_BY = new Set(["mate", "subagent", "crewmate"]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const short = (value: unknown, most: number): string | null =>
  typeof value === "string" && value.length > 0 && value.length <= most ? value : null;
const number = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

function readPoint(value: unknown): RoomPoint | null {
  if (!isRecord(value)) return null;
  const s = short(value.s, 256);
  const x = number(value.x);
  const y = number(value.y);
  return s === null || x === null || y === null ? null : { s, x, y };
}

function readView(value: unknown): RoomView | null {
  const point = readPoint(value);
  const z = isRecord(value) ? number(value.z) : null;
  return point === null || z === null || z <= 0 ? null : { ...point, z };
}

function readElements(value: unknown): RoomElements | null {
  if (!isRecord(value) || !Array.isArray(value.n)) return null;
  const s = short(value.s, 256);
  const n = value.n.slice(0, MAX_NODES).flatMap((node) => short(node, 128) ?? []);
  const h = short(value.h, 16);
  return s === null ? null : h === null ? { s, n } : { s, n, h };
}

function readCarry(value: unknown): RoomCarry | null {
  const elements = readElements(value);
  const x = isRecord(value) ? number(value.x) : null;
  const y = isRecord(value) ? number(value.y) : null;
  return elements === null || x === null || y === null ? null : { ...elements, x, y };
}

function readTyping(value: unknown): RoomTyping | null {
  const elements = readElements(value);
  if (elements === null || !isRecord(value)) return elements;
  return typeof value.t === "string" && value.t.length <= MAX_TYPED
    ? { ...elements, t: value.t }
    : elements;
}

function readHand(value: unknown): RoomHand | null {
  if (!isRecord(value)) return null;
  const id = short(value.id, 200);
  const name = short(value.name, 120);
  const face = short(value.face, 40);
  const at = readPoint(value.at);
  const by =
    typeof value.by === "string" && HAND_BY.has(value.by) ? (value.by as RoomHand["by"]) : null;
  const of = value.of === null ? null : short(value.of, 120);
  if (id === null || name === null || face === null || at === null || by === null) return null;
  return { id, name, face, by, of, at };
}

/**
 * What another person's tab said of them, as HQ relays it unread: each member the canvas knows,
 * read whole or left out, so nothing a peer sends can break the canvas.
 */
export function readHere(value: Readonly<Record<string, unknown>>): RoomHere {
  const here: { -readonly [K in keyof RoomHere]: RoomHere[K] } = {};
  const p = readPoint(value.p);
  if (p) here.p = p;
  const v = readView(value.v);
  if (v) here.v = v;
  const sel = readElements(value.sel);
  if (sel) here.sel = sel;
  const typing = readTyping(value.typing);
  if (typing) here.typing = typing;
  const drag = readCarry(value.drag);
  if (drag) here.drag = drag;
  if (Array.isArray(value.hands)) {
    here.hands = value.hands.slice(0, MAX_HANDS).flatMap((hand) => readHand(hand) ?? []);
  }
  return here;
}
