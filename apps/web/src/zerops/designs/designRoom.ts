/**
 * Everyone who has a design open, as the canvas meets them: the people, each through their own
 * Mate, joined by HQ, and the Mates drawing there, each as it tells its own hands. One interface, `DesignRoom`, in the
 * canvas's words; what answers it (HQ's structure socket, `useDesignRoom`; the test page's loop) is
 * chosen where the canvas is mounted. Nothing in it is stored or is a record: a room is who is here now, and after a
 * gap the next word sets it right. Files never travel here: each person's own Mate takes the
 * others' changes and the design's stream brings them.
 */
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import type { ToldHand } from "@t3tools/shared/design/toldHands";
import type { DesignBy } from "@t3tools/contracts";
import type { NodeId } from "@t3tools/shared/design/model";
import type { OpStep } from "@t3tools/shared/design/ops";

/** A point on a screen, in the screen's own CSS pixels from its top left. */
export interface RoomPoint {
  /** The screen's file: `home.html`. */
  readonly s: string;
  readonly x: number;
  readonly y: number;
}

/**
 * The pointer as a person says it: its newest point, and the path just before it on the hand's own
 * clock, so the others play their hand as it went. `t`: the newest point's time (ms on the
 * sender's clock); `q`: the path before it, from the newest back, each step as three whole numbers
 * (ms earlier, x and y moved by). A tab that knows neither reads the point alone.
 */
export interface RoomPointer extends RoomPoint {
  readonly t?: number;
  readonly q?: ReadonlyArray<number>;
}

/** The most steps of path a pointer says: a little more than two words of a quick hand. */
export const MOST_PATH_STEPS = 24;

/** A pointer's path on its screen, oldest first, its newest point last; no `t`: the point alone. */
export function pathOf(pointer: RoomPointer): ReadonlyArray<{ t: number; x: number; y: number }> {
  if (pointer.t === undefined) return [];
  const path = [{ t: pointer.t, x: pointer.x, y: pointer.y }];
  const steps = pointer.q ?? [];
  for (let index = 0; index + 2 < steps.length; index += 3) {
    const newer = path.at(-1)!;
    path.push({
      t: newer.t - steps[index]!,
      x: newer.x - steps[index + 1]!,
      y: newer.y - steps[index + 2]!,
    });
  }
  return path.toReversed();
}

/** A pointer said from its path on one screen (whole pixels and ms, oldest first). */
export function pointerSaid(
  s: string,
  path: ReadonlyArray<{ readonly t: number; readonly x: number; readonly y: number }>,
): RoomPointer | null {
  const newest = path.at(-1);
  if (newest === undefined) return null;
  const q: Array<number> = [];
  for (let index = path.length - 1; index > 0 && q.length < MOST_PATH_STEPS * 3; index -= 1) {
    const newer = path[index]!;
    const older = path[index - 1]!;
    q.push(newer.t - older.t, newer.x - older.x, newer.y - older.y);
  }
  return { s, x: newest.x, y: newest.y, t: newest.t, ...(q.length === 0 ? {} : { q }) };
}

/**
 * A box a person draws out with their pointer, from where they pressed (this point) to where
 * the pointer is: `m` choosing what it covers, `d` drawing a frame or a shape, `o` an ellipse.
 */
export interface RoomBox extends RoomPoint {
  readonly k: "m" | "d" | "o";
  /** Let go: the corner it ends at, on the same screen; absent, the pointer is the other corner. */
  readonly e?: readonly [number, number];
}

/** CSS values of one element, as a hand changes them (`padding-left`: `"12px"`; null: unset). */
export type RoomValues = Readonly<Record<string, string | null>>;

/**
 * What a person changes by hand while they do it (a size, a rotation, a radius, a value or a
 * colour dragged, arrows pressed): the values of each element of `n` in `v`, in its order, as
 * they stand at `t` on the hand's clock (the pointer's `t`). `q`: the values just before, from
 * the newest back, each as ms earlier and its values. `e`: dragged, so the values between two
 * are passed through; absent: pressed, one step each. `l`: let go into a change, which the
 * others' pages take over; taken away without it, it was broken off. A picture, never a change.
 */
export interface RoomLook extends RoomElements {
  /** The elements' ids, in `n`'s order, where the text has them: named by them on any text. */
  readonly i?: ReadonlyArray<string>;
  readonly t: number;
  readonly v: ReadonlyArray<RoomValues>;
  readonly q?: ReadonlyArray<readonly [number, ReadonlyArray<RoomValues>]>;
  readonly e?: 1;
  readonly l?: 1;
}

/** The most a look says: elements, values of one, and the values before. */
export const LOOK_MOST = { nodes: 8, values: 8, before: 3, value: 64 } as const;

/**
 * Things a person's change just made (`m`, drawn, duplicated, pasted, a text written) on screen
 * `s`, at `t` on the hand's clock: each by its id (`i`), its box on the screen (`b`: x, y, width,
 * height) and, where it fits, the values that show it (`v`: its fill, radius, border, words' look)
 * and its words (`w`). The others show it so until their page holds that id: a picture of it,
 * never a change.
 */
export interface RoomMade {
  readonly s: string;
  readonly t: number;
  readonly m: ReadonlyArray<{
    readonly i: string;
    readonly b: readonly [number, number, number, number];
    readonly v?: RoomValues;
    readonly w?: string;
    /** Its `left` and `top` as they stood, so a later look's `left` moves it by the difference. */
    readonly p?: readonly [number, number];
  }>;
}

/** Things a person's change just took away (ids, `i`): gone at the others until their page has them gone. */
export interface RoomGone {
  readonly s: string;
  readonly t: number;
  readonly i: ReadonlyArray<string>;
}

/** The most steps one word of steps carries, and its most bytes: HQ's bound for a frame. */
export const STEPS_MOST = { steps: 64, bytes: 49_152 } as const;

/** Steps said within `STEPS_MOST`, in their order: one past the bound alone is never sent. */
export function stepsSaid(steps: ReadonlyArray<OpStep>): ReadonlyArray<ReadonlyArray<OpStep>> {
  const words: Array<Array<OpStep>> = [];
  let bytes = 0;
  for (const step of steps) {
    const size = JSON.stringify(step).length + 1;
    if (size + 2 > STEPS_MOST.bytes) continue;
    const word = words.at(-1);
    if (word && word.length < STEPS_MOST.steps && bytes + size + 2 <= STEPS_MOST.bytes) {
      word.push(step);
      bytes += size;
    } else {
      words.push([step]);
      bytes = size;
    }
  }
  return words;
}

/** The most a made thing says: things, words, and bytes of the whole member. */
export const MADE_MOST = { things: 8, words: 120, bytes: 600 } as const;

/** Things made said within `MADE_MOST.bytes`: the values, then the words, then things left out. */
export function madeSaid(made: RoomMade): RoomMade | null {
  const fits = (one: RoomMade) => JSON.stringify(one).length <= MADE_MOST.bytes;
  let m = made.m.slice(0, MADE_MOST.things);
  if (fits({ ...made, m })) return { ...made, m };
  m = m.map(({ i, b, w, p }) => ({
    i,
    b,
    ...(w === undefined ? {} : { w }),
    ...(p === undefined ? {} : { p }),
  }));
  if (fits({ ...made, m })) return { ...made, m };
  m = m.map(({ i, b }) => ({ i, b }));
  while (m.length > 0 && !fits({ ...made, m })) m = m.slice(0, -1);
  return m.length === 0 ? null : { ...made, m };
}

/** The most bytes a look says: the person's whole `here` is at most 2 KiB at HQ. */
const LOOK_BYTES = 600;

/**
 * A look said from the values the hand set, oldest first, the newest last (whole ms): only values
 * short enough to say; the values before left out, oldest first, past `LOOK_BYTES`.
 */
export function lookSaid(
  s: string,
  n: ReadonlyArray<NodeId>,
  said: ReadonlyArray<{ readonly t: number; readonly values: ReadonlyArray<RoomValues> }>,
  eased: boolean,
  kept: boolean,
  mark: { readonly h?: string },
  ids: ReadonlyArray<string | null>,
): RoomLook | null {
  const newest = said.at(-1);
  if (newest === undefined || n.length === 0) return null;
  const nodes = n.slice(0, LOOK_MOST.nodes);
  const short = (values: ReadonlyArray<RoomValues>) =>
    nodes.map((_, index) =>
      Object.fromEntries(
        Object.entries(values[index] ?? {})
          .filter(([, value]) => value === null || value.length <= LOOK_MOST.value)
          .slice(0, LOOK_MOST.values),
      ),
    );
  const q = said
    .slice(0, -1)
    .slice(-LOOK_MOST.before)
    .toReversed()
    .map((one) => [newest.t - one.t, short(one.values)] as const);
  const look = (before: typeof q): RoomLook => ({
    s,
    n: nodes,
    ...mark,
    ...(ids.length >= nodes.length && ids.slice(0, nodes.length).every((id) => id !== null)
      ? { i: ids.slice(0, nodes.length) as ReadonlyArray<string> }
      : {}),
    t: newest.t,
    v: short(newest.values),
    ...(before.length === 0 ? {} : { q: before }),
    ...(eased ? { e: 1 as const } : {}),
    ...(kept ? { l: 1 as const } : {}),
  });
  let before = q;
  while (before.length > 0 && JSON.stringify(look(before)).length > LOOK_BYTES)
    before = before.slice(0, -1);
  const whole = look(before);
  return JSON.stringify(whole).length > LOOK_BYTES ? null : whole;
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

/**
 * What a person has chosen: its elements' ids too (`i`, in `n`'s order) where there are few, so
 * another page names them before it holds the text they were named in.
 */
export interface RoomChoice extends RoomElements {
  readonly i?: ReadonlyArray<string>;
}

/** The most elements of a choice said by their ids too. */
export const CHOICE_IDS_MOST = 4;

/** Pages a person pulls on the canvas by their names (`p`), and how far, in the canvas's pixels. */
export interface RoomPull {
  readonly p: ReadonlyArray<string>;
  readonly x: number;
  readonly y: number;
}

/** A page a person holds by its bottom edge (`s`), and how tall they make it, in its own pixels. */
export interface RoomSize {
  readonly s: string;
  readonly h: number;
}

/** The most pages a pull names: the rest travel when it is let go. */
export const PULL_PAGES_MOST = 12;

/** Elements a person drags, and how far from where they stand, in their screen's own pixels. */
export interface RoomCarry extends RoomElements {
  readonly x: number;
  readonly y: number;
}

/**
 * The element whose words are being typed, by its id too (`i`, as a choice says it: a thing just
 * made is named before the other page holds it), and the words as they stand (`t`, when short).
 * `f`: the words the typer's field was laid from, said as what the typing changed of them: they
 * are `t`'s first `f[0]` letters, then `f[2]`, then `t`'s last `f[1]` (absent: not said).
 */
export interface RoomTyping extends RoomChoice {
  readonly t?: string;
  readonly f?: readonly [number, number, string];
  /**
   * The words the page held for the element since the field opened, oldest first, each said as `f`
   * is, where its saves (or others' changes taken in) changed them: `f` is the newest.
   */
  readonly k?: ReadonlyArray<readonly [number, number, string]>;
}

/** The words a field was laid from, said as `RoomTyping.f` beside what it holds now. */
export function laidSaid(laid: string, now: string): readonly [number, number, string] {
  let start = 0;
  while (start < laid.length && start < now.length && laid[start] === now[start]) start += 1;
  let end = 0;
  while (
    end < laid.length - start &&
    end < now.length - start &&
    laid[laid.length - 1 - end] === now[now.length - 1 - end]
  )
    end += 1;
  return [start, end, laid.slice(start, laid.length - end)];
}

/** The words a typer's field was laid from, as `RoomTyping.f` says them; undefined: not said. */
export const laidOf = (typing: RoomTyping): string | undefined => wordsOf(typing.t, typing.f);

/** The page's words since a typer's field opened, as `RoomTyping.k` says them, oldest first. */
export const savedOf = (typing: RoomTyping): ReadonlyArray<string> | undefined =>
  typing.k?.flatMap((one) => wordsOf(typing.t, one) ?? []);

const wordsOf = (t: string | undefined, said: RoomTyping["f"]): string | undefined =>
  t === undefined || said === undefined
    ? undefined
    : `${t.slice(0, said[0])}${said[2]}${t.slice(t.length - said[1])}`;

/**
 * What a person says of themselves. Each member replaces the one said before; null takes it away;
 * a member left out stays as it was.
 */
export interface RoomHere {
  /** The pointer on the canvas, from the screen nearest it; null off the canvas. */
  readonly p?: RoomPointer | null;
  /** Where they look, so that whoever follows them looks there too. */
  readonly v?: RoomView | null;
  readonly sel?: RoomChoice | null;
  readonly typing?: RoomTyping | null;
  /** What they drag while it goes: the others see it travel before the change arrives. */
  readonly drag?: RoomCarry | null;
  /** The pages they pull while it goes: the others see them travel before the places arrive. */
  readonly pull?: RoomPull | null;
  /** The page they hold by its bottom edge while it goes: the others see it grow before it is saved. */
  readonly size?: RoomSize | null;
  /** The box they draw out while they draw it. */
  readonly box?: RoomBox | null;
  /** What they change by hand while they do it. */
  readonly look?: RoomLook | null;
  /** What their last change made, until the others' pages hold it. */
  readonly made?: RoomMade | null;
  /** What their last change took away. */
  readonly gone?: RoomGone | null;
}

/** The Mate a seat is at, as its face shows it. */
export interface RoomMate {
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape?: MateShapeId | undefined;
}

/**
 * Someone else at the design: a seat, a person at one Mate. Their tabs at one Mate are one seat;
 * the same person at two Mates is two, one's own other seat among them.
 */
export interface RoomPerson {
  /** The seat: the same in every tab of the person at that Mate. */
  readonly id: string;
  /** The person, across their seats: one face, one colour. */
  readonly personId: string;
  /** Their own name ("Ana"), one's own too: what their face and colour stand on. */
  readonly called: string;
  /** How every surface says them (`seatNames`). */
  readonly name: string;
  /** The same without their Mate's name ("Ana", "You"), where the Mate is named beside it anyway. */
  readonly short: string;
  readonly picture: string | null;
  /** Their Mate, only where the person sits at two Mates of the design: its face at their face's corner. */
  readonly mate: RoomMate | null;
  /** What they said of themselves so far, members merged. */
  readonly here: RoomHere;
}

/** A seat as the room tells it, before it is named. */
export interface RoomSeat {
  readonly id: string;
  readonly personId: string;
  /** The person's name. */
  readonly called: string;
  readonly picture: string | null;
  /** The Mate's project; null for a person who looks without one. */
  readonly mateId: string | null;
  readonly here: RoomHere;
}

/**
 * The seats named as people read them: "Ana" alone; only where the same person sits at two Mates
 * of this design the Mate's name follows ("Ana · Juno", "Ana · Mira"), and one's own other seat is
 * "You · Mira". The reader's own seat counts, never shows.
 */
export function seatNames(
  seats: ReadonlyArray<RoomSeat>,
  reader: { readonly personId: string | null; readonly mateId: string | null },
  mates: (mateId: string) => RoomMate | null,
): ReadonlyArray<RoomPerson> {
  // Each person's Mates here, the reader's own seat among them.
  const at = new Map<string, Set<string | null>>();
  const sits = (personId: string, mateId: string | null) =>
    at.set(personId, (at.get(personId) ?? new Set()).add(mateId));
  if (reader.personId !== null) sits(reader.personId, reader.mateId);
  for (const seat of seats) sits(seat.personId, seat.mateId);
  return seats.flatMap((seat) => {
    const own = seat.personId === reader.personId;
    if (own && seat.mateId === reader.mateId) return [];
    const said = own ? "You" : seat.called;
    const mate =
      (at.get(seat.personId)?.size ?? 0) > 1 && seat.mateId !== null ? mates(seat.mateId) : null;
    return [
      {
        id: seat.id,
        personId: seat.personId,
        called: seat.called,
        name: mate === null ? said : `${said} · ${mate.name}`,
        short: said,
        picture: seat.picture,
        mate,
        here: seat.here,
      },
    ];
  });
}

/**
 * Hands named as every surface names a seat (`seatNames` above): a person by their name, with their
 * Mate's where the same person drew through two Mates here ("Ana · Juno"), the reader at another
 * Mate as "You · Mira"; a Mate by its own.
 */
export function drawnNames(
  by: ReadonlyArray<DesignBy>,
  reader: { readonly viewer: string | null; readonly here: string | null },
  called: (one: DesignBy) => string,
  mateName: (mate: string) => string | null,
): ReadonlyArray<DesignBy> {
  const matesOf = new Map<string, Set<string>>();
  for (const one of by)
    if (one.kind === "person" && one.mate !== undefined)
      matesOf.set(one.id, (matesOf.get(one.id) ?? new Set()).add(one.mate));
  return by.map((one) => {
    const name = called(one);
    if (one.kind !== "person" || one.mate === undefined) return { ...one, name };
    const own = one.id === reader.viewer;
    const elsewhere = own && reader.here !== null && one.mate !== reader.here;
    const two = (matesOf.get(one.id)?.size ?? 0) > 1;
    const mate = elsewhere || two ? mateName(one.mate) : null;
    const said = elsewhere ? "You" : name;
    return { ...one, name: mate === null ? said : `${said} · ${mate}` };
  });
}

/** A Mate drawing in the design, by its project, with its hands as it told them last. */
export interface RoomMateHands {
  readonly mate: string;
  readonly hands: ReadonlyArray<ToldHand>;
}

export interface DesignRoom {
  /** Says what of mine changed; the room sends at most about 20 a second and only what changed. */
  readonly say: (here: RoomHere) => void;
  /**
   * Sends this canvas's steps to the other seats whole, before anything said after them: they draw
   * them until their Mate's text holds them. Absent where the room carries no steps.
   */
  readonly saySteps?: (steps: ReadonlyArray<OpStep>) => void;
  /** Hears the other seats' steps, in the order each sent them. */
  readonly hearSteps?: (listener: (steps: ReadonlyArray<OpStep>) => void) => () => void;
  /** Hears the other seats (never one's own): the whole room at once, then each change. */
  readonly hear: (listener: (seats: ReadonlyArray<RoomSeat>) => void) => () => void;
  /**
   * Hears the Mates drawing there, each with its hands, its own Mate's too: all of them at once,
   * then each time one's change. Absent where the room tells no Mate's hands.
   */
  readonly hearHands?: (listener: (mates: ReadonlyArray<RoomMateHands>) => void) => () => void;
  /** Whose canvas it is, by person and Mate: their own seat counts as the others are named. */
  readonly reader: () => { readonly personId: string | null; readonly mateId: string | null };
  /** A Mate's name and face by its project, null where it is not known. */
  readonly mateOf: (mateId: string) => RoomMate | null;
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
 * The most words said as they are typed (`t` with what `f` says, together): a person's whole
 * `here` is at most 2 KiB at HQ. Longer words arrive with the change itself.
 */
export const MAX_TYPED = 480;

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

function readPointer(value: unknown): RoomPointer | null {
  const point = readPoint(value);
  if (point === null || !isRecord(value)) return point;
  const t = number(value.t);
  if (t === null) return point;
  // The path read whole or left out: whole steps, forward in time, a short one.
  const q = value.q;
  const path =
    Array.isArray(q) &&
    q.length % 3 === 0 &&
    q.length <= MOST_PATH_STEPS * 3 &&
    q.every((step, index) => Number.isInteger(step) && (index % 3 !== 0 || step >= 0))
      ? (q as ReadonlyArray<number>)
      : null;
  return path === null || path.length === 0 ? { ...point, t } : { ...point, t, q: path };
}

function readBox(value: unknown): RoomBox | null {
  const point = readPoint(value);
  const k = isRecord(value) ? value.k : null;
  if (point === null || (k !== "m" && k !== "d" && k !== "o")) return null;
  const e = isRecord(value) && Array.isArray(value.e) ? value.e.map(number) : null;
  return e?.length === 2 && e.every((n) => n !== null)
    ? { ...point, k, e: [e[0]!, e[1]!] }
    : { ...point, k };
}

function readValues(value: unknown): RoomValues | null {
  if (!isRecord(value)) return null;
  const entries = Object.entries(value);
  return entries.length <= LOOK_MOST.values &&
    entries.every(
      ([name, one]) =>
        /^[a-z-]{1,40}$/u.test(name) &&
        (one === null || (typeof one === "string" && one.length <= LOOK_MOST.value)),
    )
    ? (value as RoomValues)
    : null;
}

function readAllValues(value: unknown, count: number): ReadonlyArray<RoomValues> | null {
  if (!Array.isArray(value) || value.length !== count) return null;
  const all = value.map(readValues);
  return all.every((one) => one !== null) ? (all as ReadonlyArray<RoomValues>) : null;
}

function readLook(value: unknown): RoomLook | null {
  const elements = readElements(value);
  if (elements === null || !isRecord(value) || elements.n.length > LOOK_MOST.nodes) return null;
  const t = number(value.t);
  const v = readAllValues(value.v, elements.n.length);
  if (t === null || v === null) return null;
  const ids =
    Array.isArray(value.i) && value.i.length === elements.n.length
      ? value.i.map((id) => short(id, 128))
      : null;
  const q = Array.isArray(value.q)
    ? value.q
        .slice(0, LOOK_MOST.before)
        .flatMap((one): Array<readonly [number, ReadonlyArray<RoomValues>]> => {
          if (!Array.isArray(one) || one.length !== 2) return [];
          const earlier = number(one[0]);
          const values = readAllValues(one[1], elements.n.length);
          return earlier === null || earlier < 0 || values === null ? [] : [[earlier, values]];
        })
    : [];
  return {
    ...elements,
    ...(ids?.every((id) => id !== null) ? { i: ids as ReadonlyArray<string> } : {}),
    t,
    v,
    ...(q.length === 0 ? {} : { q }),
    ...(value.e === 1 ? { e: 1 as const } : {}),
    ...(value.l === 1 ? { l: 1 as const } : {}),
  };
}

function readMade(value: unknown): RoomMade | null {
  if (!isRecord(value) || !Array.isArray(value.m)) return null;
  const s = short(value.s, 256);
  const t = number(value.t);
  if (s === null || t === null) return null;
  const m = value.m.slice(0, MADE_MOST.things).flatMap((one): RoomMade["m"] => {
    if (!isRecord(one) || !Array.isArray(one.b) || one.b.length !== 4) return [];
    const i = short(one.i, 128);
    const b = one.b.map(number);
    if (i === null || b.some((n) => n === null)) return [];
    const v = one.v === undefined ? null : readValues(one.v);
    const w = short(one.w, MADE_MOST.words);
    const p = Array.isArray(one.p) && one.p.length === 2 ? one.p.map(number) : null;
    return [
      {
        i,
        b: b as unknown as readonly [number, number, number, number],
        ...(v === null ? {} : { v }),
        ...(w === null ? {} : { w }),
        ...(p === null || p.some((n) => n === null)
          ? {}
          : { p: p as unknown as readonly [number, number] }),
      },
    ];
  });
  return m.length === 0 ? null : { s, t, m };
}

function readGone(value: unknown): RoomGone | null {
  if (!isRecord(value) || !Array.isArray(value.i)) return null;
  const s = short(value.s, 256);
  const t = number(value.t);
  const i = value.i.slice(0, 24).flatMap((id) => short(id, 128) ?? []);
  return s === null || t === null || i.length === 0 ? null : { s, t, i };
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

function readChoice(value: unknown): RoomChoice | null {
  const elements = readElements(value);
  if (elements === null || !isRecord(value) || !Array.isArray(value.i)) return elements;
  const i = value.i.map((id) => short(id, 128));
  return i.length === elements.n.length &&
    i.length <= CHOICE_IDS_MOST &&
    i.every((id) => id !== null)
    ? { ...elements, i: i as ReadonlyArray<string> }
    : elements;
}

function readSize(value: unknown): RoomSize | null {
  if (!isRecord(value)) return null;
  const s = short(value.s, 256);
  const h = number(value.h);
  return s === null || h === null || h <= 0 ? null : { s, h };
}

function readPull(value: unknown): RoomPull | null {
  if (!isRecord(value) || !Array.isArray(value.p)) return null;
  const p = value.p.slice(0, PULL_PAGES_MOST).flatMap((page) => short(page, 256) ?? []);
  const x = number(value.x);
  const y = number(value.y);
  return p.length === 0 || x === null || y === null ? null : { p, x, y };
}

function readCarry(value: unknown): RoomCarry | null {
  const elements = readElements(value);
  const x = isRecord(value) ? number(value.x) : null;
  const y = isRecord(value) ? number(value.y) : null;
  return elements === null || x === null || y === null ? null : { ...elements, x, y };
}

function readTyping(value: unknown): RoomTyping | null {
  const elements = readChoice(value);
  if (elements === null || !isRecord(value)) return elements;
  if (typeof value.t !== "string" || value.t.length > MAX_TYPED) return elements;
  const t = value.t;
  // What the typing changed, read whole or left out: its two places within `t`, its words short.
  const said = (one: unknown, room: number) =>
    Array.isArray(one) &&
    one.length === 3 &&
    Number.isInteger(one[0]) &&
    Number.isInteger(one[1]) &&
    one[0] >= 0 &&
    one[1] >= 0 &&
    one[0] + one[1] <= t.length &&
    typeof one[2] === "string" &&
    room + one[2].length <= MAX_TYPED
      ? ([one[0], one[1], one[2]] as const)
      : null;
  const f = said(value.f, t.length);
  if (f === null) return { ...elements, t };
  // The words since the field opened, read whole or left out, within the same bound.
  let room = t.length + f[2].length;
  const k = Array.isArray(value.k)
    ? value.k.map((one) => {
        const read = said(one, room);
        if (read !== null) room += read[2].length;
        return read;
      })
    : [];
  return k.length > 0 && k.every((one) => one !== null)
    ? { ...elements, t, f, k: k as ReadonlyArray<readonly [number, number, string]> }
    : { ...elements, t, f };
}

/**
 * What another person's tab said of them, as HQ relays it unread: each member the canvas knows,
 * read whole or left out, so nothing a peer sends can break the canvas.
 */
export function readHere(value: Readonly<Record<string, unknown>>): RoomHere {
  const here: { -readonly [K in keyof RoomHere]: RoomHere[K] } = {};
  const p = readPointer(value.p);
  if (p) here.p = p;
  const v = readView(value.v);
  if (v) here.v = v;
  const sel = readChoice(value.sel);
  if (sel) here.sel = sel;
  const typing = readTyping(value.typing);
  if (typing) here.typing = typing;
  const drag = readCarry(value.drag);
  if (drag) here.drag = drag;
  const pull = readPull(value.pull);
  if (pull) here.pull = pull;
  const size = readSize(value.size);
  if (size) here.size = size;
  const box = readBox(value.box);
  if (box) here.box = box;
  const look = readLook(value.look);
  if (look) here.look = look;
  const made = readMade(value.made);
  if (made) here.made = made;
  const gone = readGone(value.gone);
  if (gone) here.gone = gone;
  return here;
}
