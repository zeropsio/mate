/**
 * Two people's changes of one line of words, laid together: what each typed stands, what each
 * took out goes, and where both changed the same words the later change's stand for those words
 * only. Changes are found word by word: a change of any letter of a word is a change of that
 * whole word, so half a word is never joined to half another.
 *
 * Used by the fold (a `runs` op laid on the words as they are now) and by an open text field (the
 * page's words changing under it): the same rule, so what a field shows is what its save folds to.
 */
import type { WordRun } from "./model.ts";

/** A line as one sequence: letters, a break, a thing among the words, an inline element's edges. */
type Key = string;
const MARK = "\u0001";
const BREAK = `${MARK}br`;
const openOf = (node: string) => `${MARK}o${node}`;
const closeOf = (node: string) => `${MARK}c${node}`;
const thingOf = (node: string) => `${MARK}k${node}`;

interface Line {
  readonly keys: ReadonlyArray<Key>;
  /** Each inline element and thing by its key, as its runs name it. */
  readonly runs: ReadonlyMap<Key, Extract<WordRun, { node: string }>>;
}

function lineOf(runs: ReadonlyArray<WordRun>): Line {
  const keys: Array<Key> = [];
  const named = new Map<Key, Extract<WordRun, { node: string }>>();
  const walk = (list: ReadonlyArray<WordRun>) => {
    for (const run of list) {
      // A word is one: a change of any of its letters is a change of the word.
      if (typeof run === "string") keys.push(...(run.match(/\s|\S+/gu) ?? []));
      else if ("break" in run) keys.push(BREAK);
      else if (run.kept === true) {
        keys.push(thingOf(run.node));
        named.set(thingOf(run.node), run);
      } else {
        keys.push(openOf(run.node));
        named.set(openOf(run.node), run);
        walk(run.runs);
        keys.push(closeOf(run.node));
      }
    }
  };
  walk(runs);
  return { keys, runs: named };
}

/** The runs a sequence says; an edge without its other edge stands for nothing. */
function runsOfLine(keys: ReadonlyArray<Key>, named: (key: Key) => WordRun | undefined) {
  const open = new Set<string>();
  const closes = new Set<string>();
  {
    const seen = new Set<string>();
    for (const key of keys) {
      if (key.startsWith(`${MARK}o`) && !seen.has(key.slice(2))) {
        seen.add(key.slice(2));
        open.add(key.slice(2));
      }
      if (key.startsWith(`${MARK}c`) && open.has(key.slice(2))) closes.add(key.slice(2));
    }
  }
  const root: Array<WordRun> = [];
  const stack: Array<{ node: string; runs: Array<WordRun>; from: WordRun | undefined }> = [];
  const into = () => stack.at(-1)?.runs ?? root;
  const used = new Set<string>();
  const put = (run: WordRun) => {
    const list = into();
    const last = list.at(-1);
    if (typeof run === "string" && typeof last === "string") list[list.length - 1] = last + run;
    else list.push(run);
  };
  const close = () => {
    const done = stack.pop()!;
    const from = done.from;
    const run: WordRun =
      from !== undefined && typeof from !== "string" && "node" in from
        ? { ...from, runs: done.runs }
        : { node: done.node, runs: done.runs };
    put(run);
  };
  for (const key of keys) {
    if (!key.startsWith(MARK)) put(key);
    else if (key === BREAK) put({ break: true });
    else {
      const node = key.slice(2);
      const kind = key[1];
      if (kind === "k") {
        if (used.has(node)) continue;
        used.add(node);
        const run = named(key);
        if (run !== undefined) put(run);
      } else if (kind === "o") {
        if (used.has(node) || !closes.has(node)) continue;
        used.add(node);
        stack.push({ node, runs: [], from: named(key) });
      } else if (stack.some((one) => one.node === node)) {
        while (stack.at(-1)!.node !== node) close();
        close();
      }
    }
  }
  while (stack.length > 0) close();
  return root;
}

/** The letters a sequence says itself, its blanks as one: what its elements hold is theirs. */
const said = (keys: ReadonlyArray<Key>) => {
  let depth = 0;
  let out = "";
  for (const key of keys) {
    if (key.startsWith(`${MARK}o`)) depth += 1;
    else if (key.startsWith(`${MARK}c`)) depth = Math.max(0, depth - 1);
    else if (depth === 0) out += key === BREAK ? " " : key.startsWith(MARK) ? "" : key;
  }
  return out.replace(/\s+/gu, " ").trim();
};

const isWord = (key: Key | undefined) =>
  key !== undefined && !key.startsWith(MARK) && /\S/u.test(key);
const isBlank = (key: Key | undefined) =>
  key !== undefined && (key === BREAK || (!key.startsWith(MARK) && /\s/u.test(key)));

/** A change of `a` into `b`: `a[x, y)` stands as `b[u, v)`. */
interface Hunk {
  x: number;
  y: number;
  u: number;
  v: number;
}

/** The longest a line is diffed word by word; past it, what differs is one change. */
const MOST = 1_000_000;

function hunksOf(a: ReadonlyArray<Key>, b: ReadonlyArray<Key>): Array<Hunk> {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let end = 0;
  while (
    end < a.length - start &&
    end < b.length - start &&
    a[a.length - 1 - end] === b[b.length - 1 - end]
  )
    end += 1;
  const n = a.length - start - end;
  const m = b.length - start - end;
  if (n === 0 && m === 0) return [];
  if (n === 0 || m === 0 || n * m > MOST)
    return [{ x: start, y: start + n, u: start, v: start + m }];
  // The longest common sequence of the middle, from the end, so it is walked from the start.
  const width = m + 1;
  const table = new Uint32Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i -= 1)
    for (let j = m - 1; j >= 0; j -= 1)
      table[i * width + j] =
        a[start + i] === b[start + j]
          ? table[(i + 1) * width + j + 1]! + 1
          : Math.max(table[(i + 1) * width + j]!, table[i * width + j + 1]!);
  const hunks: Array<Hunk> = [];
  let i = 0;
  let j = 0;
  let open: Hunk | null = null;
  const flush = () => {
    if (open !== null) hunks.push(open);
    open = null;
  };
  while (i < n || j < m) {
    if (i < n && j < m && a[start + i] === b[start + j]) {
      flush();
      i += 1;
      j += 1;
      continue;
    }
    open ??= { x: start + i, y: start + i, u: start + j, v: start + j };
    if (j < m && (i === n || table[i * width + j + 1]! >= table[(i + 1) * width + j]!)) {
      j += 1;
      open.v = start + j;
    } else {
      i += 1;
      open.y = start + i;
    }
  }
  flush();
  return hunks;
}

/**
 * Each change set where a person would see it: one that only puts in or takes out begins with its
 * blank where it can (" AAA" after a word, never "AAA " before the next).
 */
function onEdges(a: ReadonlyArray<Key>, b: ReadonlyArray<Key>, hunks: Array<Hunk>): Array<Hunk> {
  const out: Array<Hunk> = [];
  hunks.forEach((hunk, at) => {
    const low = out.at(-1)?.y ?? 0;
    const high = hunks[at + 1]?.x ?? a.length;
    let { x, y, u, v } = hunk;
    // A change that only puts in (or only takes out) can slide along what repeats around it.
    const seq = x === y ? b : a;
    const [s, e] = x === y ? [u, v] : [x, y];
    // Blanks alone stay where they were typed: slid, a blank typed after a word's own lands before it.
    if ((x === y || u === v) && seq.slice(s, e).some(isWord)) {
      let by = 0;
      while (x + by > low && s + by > 0 && seq[s + by - 1] === seq[e + by - 1]) by -= 1;
      while (!isBlank(seq[s + by]) && y + by < high && seq[s + by] === seq[e + by]) by += 1;
      x += by;
      y += by;
      u += by;
      v += by;
    }
    const last = out.at(-1);
    if (last !== undefined && x < last.y) {
      last.y = Math.max(last.y, y);
      last.v = Math.max(last.v, v);
    } else out.push({ x, y, u, v });
  });
  return out;
}

/** Whether one word is a change of the other (a letter added, its case): most letters shared. */
function akin(a: string, b: string): boolean {
  const [p, q] = [Array.from(a.toLowerCase()), Array.from(b.toLowerCase())];
  const row = Array.from({ length: q.length + 1 }, () => 0);
  for (const one of p) {
    let corner = 0;
    for (let j = 1; j <= q.length; j += 1) {
      const up = row[j]!;
      row[j] = one === q[j - 1] ? corner + 1 : Math.max(row[j]!, row[j - 1]!);
      corner = up;
    }
  }
  return row[q.length]! * 5 >= Math.max(p.length, q.length) * 3;
}

/** Whether two lines are the same runs: the same words, breaks and elements, in the same places. */
function sameRuns(a: ReadonlyArray<WordRun>, b: ReadonlyArray<WordRun>): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  return a.every((one, at) => {
    const other = b[at]!;
    if (typeof one === "string" || typeof other === "string") return one === other;
    if ("break" in one || "break" in other) return "break" in one && "break" in other;
    return one.node === other.node && one.kept === other.kept && sameRuns(one.runs, other.runs);
  });
}

export interface LaidWords {
  readonly runs: ReadonlyArray<WordRun>;
  /** Where a caret that stood in `mine` stands now, in letters (UTF-16, a break one); null: none given. */
  readonly caret: number | null;
  /** Whether both changed the same words somewhere (mine stand there). */
  readonly met: boolean;
}

/**
 * `mine` and `theirs`, each a change of `before`, laid together. `theirs` is the earlier one in the
 * order: two puttings-in at one place stand theirs first, and where both changed the same words,
 * mine stand. `caret`: a place in `mine`, in letters.
 */
export function layWords(
  before: ReadonlyArray<WordRun>,
  mine: ReadonlyArray<WordRun>,
  theirs: ReadonlyArray<WordRun>,
  caret: number | null = null,
  /**
   * The word a word of theirs is a change of, through every change of it (a word typed over or typed
   * on); without it (an open field), a word theirs typed that shares too few letters with the word
   * stands beside mine.
   */
  rootOf?: (word: string) => string,
): LaidWords {
  // Only one side changed: that side, as it is. Runs alike are keys alike, so theirs is asked first
  // without reading the line.
  if (caret === null && sameRuns(before, theirs)) return { runs: mine, caret: null, met: false };
  const a = lineOf(before);
  const m = lineOf(mine);
  const t = lineOf(theirs);
  const same = (p: Line, q: Line) => p.keys.join("\0") === q.keys.join("\0");
  if (caret === null && same(a, t)) return { runs: mine, caret: null, met: false };
  if (caret === null && same(a, m)) return { runs: theirs, caret: null, met: false };
  const mineHunks = onEdges(a.keys, m.keys, hunksOf(a.keys, m.keys));
  const theirHunks = onEdges(a.keys, t.keys, hunksOf(a.keys, t.keys));
  const all = [
    ...theirHunks.map((hunk) => ({ hunk, side: t, mine: false })),
    ...mineHunks.map((hunk) => ({ hunk, side: m, mine: true })),
  ].toSorted(
    (p, q) =>
      p.hunk.x - q.hunk.x ||
      // At one place what only puts in comes before what changes from there; theirs first.
      Number(p.hunk.x !== p.hunk.y) - Number(q.hunk.x !== q.hunk.y) ||
      Number(p.mine) - Number(q.mine),
  );
  // What overlaps is decided together: a range meeting a range, or a putting-in strictly inside one.
  type One = (typeof all)[number];
  const clusters: Array<{ x: number; y: number; ones: Array<One> }> = [];
  for (const one of all) {
    const last = clusters.at(-1);
    const { x, y } = one.hunk;
    const meets =
      last !== undefined &&
      ((x < last.y && last.x < y) ||
        (x === y && last.x < x && x < last.y) ||
        (x === y && last.x === last.y && x === last.x) ||
        (last.x === last.y && x < last.x && last.x < y));
    if (meets) {
      last.x = Math.min(last.x, x);
      last.y = Math.max(last.y, y);
      last.ones.push(one);
    } else clusters.push({ x, y, ones: [one] });
  }
  const keys: Array<Key> = [];
  // Where `mine`'s letters went: [from, to) of mine as [at, end) of the result, exact or not.
  const spans: Array<{ from: number; to: number; at: number; end: number; exact: boolean }> = [];
  let met = false;
  const emit = (piece: ReadonlyArray<Key>, from: number, to: number, exact: boolean) => {
    // Two words side by side come from two hands (a word is one token): a blank between them.
    // None is ever taken: what a field shows and the page it is laid from keep the same blanks.
    if (isWord(keys.at(-1)) && isWord(piece[0])) keys.push(" ");
    const at = keys.length;
    keys.push(...piece);
    spans.push({ from, to, at, end: keys.length, exact });
  };
  /** One side's own version of `before[x, y)`. */
  const versionOf = (ones: ReadonlyArray<One>, x: number, y: number) => {
    const first = ones[0]!.hunk;
    const lastOne = ones.at(-1)!.hunk;
    const side = ones[0]!.side;
    return [
      ...a.keys.slice(x, first.x),
      ...side.keys.slice(first.u, lastOne.v),
      ...a.keys.slice(lastOne.y, y),
    ];
  };
  let at = 0;
  // Where `before[at]` stands in `mine`.
  let mineAt = 0;
  // One side's putting-in right beside the other's change that already ends (or begins) with
  // those words: the same change made twice, it stands once (a typing laid again on a page
  // that holds it, its `from` word changed there by another).
  const heldBeside = (at: number): boolean => {
    const { x, y, ones } = clusters[at]!;
    const side = ones[0]!.mine;
    if (x !== y || ones.some((one) => one.mine !== side || one.hunk.x !== one.hunk.y)) return false;
    const put = said(versionOf(ones, x, y));
    if (put === "") return false;
    const other = (near: (typeof clusters)[number] | undefined, edge: boolean) => {
      if (near === undefined || near.x === near.y || near.ones.some((one) => one.mine === side))
        return false;
      // Right beside it: only blanks between.
      const [from, to] = edge ? [near.y, x] : [x, near.x];
      if (from > to || !a.keys.slice(from, to).every(isBlank)) return false;
      const theirs = said(versionOf(near.ones, near.x, near.y));
      return theirs === put || (edge ? theirs.endsWith(` ${put}`) : theirs.startsWith(`${put} `));
    };
    return other(clusters[at - 1], true) || other(clusters[at + 1], false);
  };
  for (const [index, { x, y, ones }] of clusters.entries()) {
    emit(a.keys.slice(at, x), mineAt, mineAt + (x - at), true);
    const mineOnes = ones.filter((one) => one.mine);
    const theirOnes = ones.filter((one) => !one.mine);
    const mineFrom = mineAt + (x - at);
    const mineTo = mineOnes.reduce(
      (to, { hunk }) => to + (hunk.v - hunk.u) - (hunk.y - hunk.x),
      mineFrom + (y - x),
    );
    mineAt = mineTo;
    if (heldBeside(index)) emit([], mineFrom, mineTo, theirOnes.length === 0);
    else if (theirOnes.length === 0) emit(versionOf(mineOnes, x, y), mineFrom, mineTo, true);
    else if (mineOnes.length === 0) emit(versionOf(theirOnes, x, y), mineFrom, mineTo, false);
    else {
      const ours = versionOf(mineOnes, x, y);
      const others = versionOf(theirOnes, x, y);
      const inside = (put: ReadonlyArray<One>, range: ReadonlyArray<One>) =>
        put.every((one) => one.hunk.x === one.hunk.y) &&
        range.length === 1 &&
        range[0]!.hunk.x < range[0]!.hunk.y;
      if (ours.join("\0") === others.join("\0")) emit(ours, mineFrom, mineTo, true);
      else if (x === y) {
        // Both put in at one place: theirs, then mine; one that begins or ends with the other's
        // holds it already (a line that holds this change and another's beside it).
        const [o, p] = [said(others), said(ours)];
        const holds = (big: string, small: string) =>
          small !== "" &&
          (big === small || big.startsWith(`${small} `) || big.endsWith(` ${small}`));
        if (holds(o, p)) emit(others, mineFrom, mineTo, false);
        else if (holds(p, o)) emit(ours, mineFrom, mineTo, true);
        else {
          emit(others, mineFrom, mineFrom, false);
          emit(ours, mineFrom, mineTo, true);
        }
      } else if (inside(theirOnes, mineOnes)) {
        // Theirs put in where mine changed: mine, then what they put in.
        emit(ours, mineFrom, mineTo, true);
        for (const one of theirOnes)
          emit(one.side.keys.slice(one.hunk.u, one.hunk.v), mineTo, mineTo, false);
      } else if (inside(mineOnes, theirOnes)) {
        const range = theirOnes[0]!.hunk;
        emit(t.keys.slice(range.u, range.v), mineFrom, mineFrom, false);
        for (const { hunk } of mineOnes) emit(m.keys.slice(hunk.u, hunk.v), hunk.u, hunk.v, true);
      } else {
        met = true;
        // Both changed words here: each word goes as the one who changed it says, mine where
        // both did.
        const coverOf = (i: number) =>
          theirOnes.find(({ hunk }) => hunk.x <= i && i < hunk.y)?.hunk;
        const used = new Set<number>();
        // A word theirs put there that is no change of a word that stood (another word typed
        // where one was taken out) stands too, before mine; one inside an element goes with it.
        // A change of the one word mine changed does not: the later change has that word, whole.
        const stood = a.keys.slice(x, y).filter(isWord);
        const outAt = a.keys.flatMap((key, i) =>
          isWord(key) && mineOnes.some(({ hunk }) => hunk.x <= i && i < hunk.y) ? [i] : [],
        );
        const changed = outAt.length === 1 ? a.keys[outAt[0]!]! : null;
        const changeOf = (word: Key) =>
          changed !== null && rootOf !== undefined && rootOf(word) === rootOf(changed);
        // What theirs put after their change of that word stands after mine: beside it, on its side.
        const after: Array<Key> = [];
        for (const { hunk } of theirOnes) {
          let depth = 0;
          let past = false;
          for (let j = hunk.u; j < hunk.v; j += 1) {
            const one = t.keys[j]!;
            if (one.startsWith(`${MARK}o`)) depth += 1;
            else if (one.startsWith(`${MARK}c`)) depth -= 1;
            else if (depth === 0 && isWord(one) && changeOf(one)) past = true;
            else if (depth === 0 && isWord(one) && stood.every((word) => !akin(word, one))) {
              used.add(j);
              if (past) after.push(one);
              else emit([one], mineFrom, mineFrom, false);
            }
          }
        }
        /** What theirs made of a word of `before` they changed: the word it became, or none. */
        const theirsOf = (hunk: Hunk, key: Key): Key | null => {
          for (let j = hunk.u; j < hunk.v; j += 1) {
            const one = t.keys[j]!;
            if (used.has(j)) continue;
            if (isWord(key) ? isWord(one) && akin(key, one) : one === key) {
              used.add(j);
              return one;
            }
          }
          return null;
        };
        let p = x;
        let mp = mineFrom;
        const gap = (to: number) => {
          for (; p < to; p += 1, mp += 1) {
            const key = a.keys[p]!;
            const cover = coverOf(p);
            if (cover === undefined) emit([key], mp, mp + 1, true);
            else {
              const made = theirsOf(cover, key);
              if (made !== null) emit([made], mp, mp + 1, made === key);
            }
          }
        };
        for (const { hunk } of mineOnes) {
          gap(Math.max(p, hunk.x));
          emit(m.keys.slice(hunk.u, hunk.v), hunk.u, hunk.v, true);
          if (hunk.x <= outAt[0]! && outAt[0]! < hunk.y)
            for (const one of after.splice(0)) emit([one], hunk.v, hunk.v, false);
          mp = hunk.v;
          p = Math.max(p, hunk.y);
        }
        gap(y);
      }
    }
    at = y;
  }
  emit(a.keys.slice(at), mineAt, mineAt + (a.keys.length - at), true);
  const named = (key: Key) => m.runs.get(key) ?? t.runs.get(key) ?? a.runs.get(key);
  if (caret === null) return { runs: runsOfLine(keys, named), caret: null, met };
  // Letters to places and back: a caret counts letters and breaks, never an element's edges.
  const width = (key: Key) => (key === BREAK ? 1 : key.startsWith(MARK) ? 0 : key.length);
  // The key the caret stands before, and how many letters into a key it stands (typing inside a
  // word: at its start, glued to the next word, or in its middle).
  let place = 0;
  let count = 0;
  while (place < m.keys.length && count + width(m.keys[place]!) <= caret) {
    count += width(m.keys[place]!);
    place += 1;
  }
  let within = count < caret && place < m.keys.length ? caret - count : 0;
  const span =
    (within > 0
      ? spans.find((one) => one.exact && one.from <= place && place < one.to)
      : undefined) ??
    spans.find((one) => one.exact && one.to === place && one.from < one.to) ??
    spans.find((one) => one.from <= place && place <= one.to) ??
    spans.at(-1)!;
  let out = span.exact ? span.at + (place - span.from) : place === span.from ? span.at : span.end;
  // Its key stands in the result as mine has it: the caret stays between the same two letters.
  if (!(span.exact && keys[out] === m.keys[place])) within = 0;
  // A word another put in where a new word of mine begins (the caret right after a blank of mine)
  // stands before the caret, a blank after it: what is typed next is a word of its own, never
  // glued to the front of theirs.
  const theirsHere = spans.find((one) => !one.exact && one.at === out && one.end > one.at);
  if (
    within === 0 &&
    theirsHere !== undefined &&
    isWord(keys[out]) &&
    (out === 0 || isBlank(keys[out - 1]))
  ) {
    out = theirsHere.end;
    if (isWord(keys[out - 1]) && !isBlank(keys[out])) keys.splice(out, 0, " ");
    if (isBlank(keys[out])) out += 1;
  }
  let letters = within;
  for (const key of keys.slice(0, out)) letters += width(key);
  return { runs: runsOfLine(keys, named), caret: letters, met };
}

/** Where two changes of one line met: the words of `before` there, each side's, and whose stood. */
export interface Meeting {
  readonly before: ReadonlyArray<string>;
  readonly mine: ReadonlyArray<string>;
  readonly theirs: ReadonlyArray<string>;
  readonly stood: "mine" | "theirs";
}

/**
 * A typing laid on a line as it stands (A25: saved typings are never laid again): `mine`, a change
 * of `before`, laid on `theirs`, the line now, another change of `before`. Word by word, a word one
 * hand's whole: where only one side changed, that side; a new word beside the other's change does
 * not meet it. Where both changed: one that lies strictly inside the words the other replaced
 * gives way to it, whichever came later (the outer change stands); where they changed the same
 * words or overlap, the later stands (`theirsLater`, asked with the words met), the other's other
 * changes stand. `met`: each meeting and whose stood.
 */
export function layOver(
  before: ReadonlyArray<WordRun>,
  mine: ReadonlyArray<WordRun>,
  theirs: ReadonlyArray<WordRun>,
  theirsLater: (meeting: Omit<Meeting, "stood">) => boolean,
  /** A word of theirs that is no change of the words met (another's new word beside): it stands. */
  besides: (word: string, meeting: Omit<Meeting, "stood">) => boolean = () => false,
): { readonly runs: ReadonlyArray<WordRun>; readonly met: ReadonlyArray<Meeting> } {
  const a = lineOf(before);
  const m = lineOf(mine);
  const t = lineOf(theirs);
  const sameKeys = (p: Line, q: Line) => p.keys.join("\0") === q.keys.join("\0");
  if (sameKeys(a, t)) return { runs: mine, met: [] };
  if (sameKeys(a, m)) return { runs: theirs, met: [] };
  // The words a change replaced, with the blanks between them: one span, never word by word.
  const spans = (b: Line) => {
    const out: Array<Hunk> = [];
    for (const hunk of onEdges(a.keys, b.keys, hunksOf(a.keys, b.keys))) {
      const last = out.at(-1);
      if (
        last !== undefined &&
        last.x < last.y &&
        hunk.x < hunk.y &&
        a.keys.slice(last.y, hunk.x).every(isBlank) &&
        b.keys.slice(last.v, hunk.u).every(isBlank)
      ) {
        last.y = hunk.y;
        last.v = hunk.v;
      } else out.push({ ...hunk });
    }
    return out;
  };
  const all = [
    ...spans(t).map((hunk) => ({ hunk, side: t, mine: false })),
    ...spans(m).map((hunk) => ({ hunk, side: m, mine: true })),
  ].toSorted(
    (p, q) =>
      p.hunk.x - q.hunk.x ||
      Number(p.hunk.x !== p.hunk.y) - Number(q.hunk.x !== q.hunk.y) ||
      Number(p.mine) - Number(q.mine),
  );
  type One = (typeof all)[number];
  // What overlaps is decided together: a range meeting a range, or a putting-in strictly inside one.
  const clusters: Array<{ x: number; y: number; ones: Array<One> }> = [];
  for (const one of all) {
    const last = clusters.at(-1);
    const { x, y } = one.hunk;
    const meets =
      last !== undefined &&
      ((x < last.y && last.x < y) ||
        (x === y && last.x < x && x < last.y) ||
        (x === y && last.x === last.y && x === last.x) ||
        (last.x === last.y && x < last.x && last.x < y));
    if (meets) {
      last.x = Math.min(last.x, x);
      last.y = Math.max(last.y, y);
      last.ones.push(one);
    } else clusters.push({ x, y, ones: [one] });
  }
  const versionOf = (ones: ReadonlyArray<One>, x: number, y: number) => {
    const out: Array<Key> = [...a.keys.slice(x, ones[0]!.hunk.x)];
    ones.forEach((one, at) => {
      out.push(...one.side.keys.slice(one.hunk.u, one.hunk.v));
      out.push(...a.keys.slice(one.hunk.y, ones[at + 1]?.hunk.x ?? y));
    });
    return out;
  };
  const words = (keys: ReadonlyArray<Key>) => keys.filter(isWord);
  const keys: Array<Key> = [];
  const emit = (piece: ReadonlyArray<Key>) => {
    // A changed piece's own blank before its first word, with nothing before it: none.
    if (keys.length === 0 && at > 0 && piece[0] === " ") piece = piece.slice(1);
    // Two words side by side come from two hands: one blank between them, never none.
    if (isWord(piece[0]) && isWord(keys.at(-1))) keys.push(" ");
    // Two blanks side by side from two hands: one.
    if (isBlank(keys.at(-1)) && keys.at(-1) !== BREAK && piece[0] === " ") piece = piece.slice(1);
    for (const key of piece) keys.push(key);
  };
  const met: Array<Meeting> = [];
  let at = 0;
  // A putting-in right beside the other side's change that already holds those words: the same
  // change made twice (a typing laid on a page that holds it), it stands once.
  const heldBeside = (index: number, mine: boolean, put: ReadonlyArray<string>) => {
    const here = clusters[index]!;
    if (here.x !== here.y || put.length === 0) return false;
    const other = (cluster: (typeof clusters)[number] | undefined) => {
      const ones = cluster?.ones.filter((one) => one.mine !== mine) ?? [];
      return cluster === undefined || ones.length === 0
        ? null
        : words(versionOf(ones, cluster.x, cluster.y));
    };
    const said = put.join(" ");
    const before = clusters[index - 1]?.y === here.x ? other(clusters[index - 1]) : null;
    const after = clusters[index + 1]?.x === here.x ? other(clusters[index + 1]) : null;
    const holds = (list: ReadonlyArray<string> | null) =>
      list !== null && ` ${list.join(" ")} `.includes(` ${said} `);
    return holds(before) || holds(after);
  };
  for (const [index, { x, y, ones }] of clusters.entries()) {
    emit(a.keys.slice(at, x));
    const mineOnes = ones.filter((one) => one.mine);
    const theirOnes = ones.filter((one) => !one.mine);
    const lone = theirOnes.length === 0 ? mineOnes : mineOnes.length === 0 ? theirOnes : null;
    if (lone !== null) {
      const piece = versionOf(lone, x, y);
      if (!heldBeside(index, lone[0]!.mine, words(piece))) emit(piece);
    } else {
      const ours = versionOf(mineOnes, x, y);
      const others = versionOf(theirOnes, x, y);
      const range = (list: ReadonlyArray<One>) => ({
        x: Math.min(...list.map(({ hunk }) => hunk.x)),
        y: Math.max(...list.map(({ hunk }) => hunk.y)),
      });
      // Strictly inside the words the other replaced: within its range, and that range is more.
      const within = (inner: ReadonlyArray<One>, outer: ReadonlyArray<One>) => {
        const [i, o] = [range(inner), range(outer)];
        return o.x < o.y && o.x <= i.x && i.y <= o.y && (o.x < i.x || i.y < o.y);
      };
      const meeting = {
        before: words(a.keys.slice(x, y)),
        mine: words(ours),
        theirs: words(others),
      };
      const puttings = (list: ReadonlyArray<One>) => list.every(({ hunk }) => hunk.x === hunk.y);
      if (ours.join("\0") === others.join("\0")) emit(ours);
      else if (x === y && puttings(ones)) {
        // Two new words at one place meet nothing: both stand, the earlier first. A blank put in
        // beside the other's words that bring their own blank there is that blank: one, never two.
        const blankOnly = (keys: ReadonlyArray<Key>) => keys.length > 0 && keys.every(isBlank);
        const edged = (keys: ReadonlyArray<Key>) => isBlank(keys[0]) || isBlank(keys.at(-1));
        if (blankOnly(ours) && edged(others)) emit(others);
        else if (blankOnly(others) && edged(ours)) emit(ours);
        else {
          const later = theirsLater(meeting);
          emit(later ? ours : others);
          emit(later ? others : ours);
        }
      } else {
        const inner = within(mineOnes, theirOnes) || within(theirOnes, mineOnes);
        const stood: "mine" | "theirs" = within(mineOnes, theirOnes)
          ? "theirs"
          : within(theirOnes, mineOnes)
            ? "mine"
            : theirsLater(meeting)
              ? "theirs"
              : "mine";
        if (stood === "theirs" || inner) emit(stood === "mine" ? ours : others);
        else {
          // Their new words beside the words met stand, on their side of mine.
          const kept = others.filter((key) => isWord(key) && besides(key, meeting));
          const first = others.findIndex((key) => isWord(key) && !besides(key, meeting));
          const ahead = kept.filter((key) => first >= 0 && others.indexOf(key) < first);
          for (const key of ahead) emit([key]);
          emit(ours);
          for (const key of kept.filter((one) => !ahead.includes(one))) emit([key]);
        }
        met.push({ ...meeting, stood });
      }
    }
    at = y;
  }
  emit(a.keys.slice(at));
  const named = (key: Key) => m.runs.get(key) ?? t.runs.get(key) ?? a.runs.get(key);
  return { runs: runsOfLine(keys, named), met };
}

/** Whether `theirs`, a change of `before`, changes or takes out any of `before[from, to)` in letters. */
export function changesWithin(
  before: ReadonlyArray<WordRun>,
  theirs: ReadonlyArray<WordRun>,
  within: ReadonlyArray<readonly [number, number]>,
): boolean {
  const a = lineOf(before);
  const t = lineOf(theirs);
  const places: Array<number> = [];
  let count = 0;
  for (const key of a.keys) {
    places.push(count);
    count += key === BREAK ? 1 : key.startsWith(MARK) ? 0 : key.length;
  }
  places.push(count);
  return onEdges(a.keys, t.keys, hunksOf(a.keys, t.keys)).some(
    ({ x, y }) => x < y && within.some(([from, to]) => places[x]! < to && from < places[y]!),
  );
}

/** Where `after` differs from `before`, as ranges of `after`'s letters. */
export function ownRanges(
  before: ReadonlyArray<WordRun>,
  after: ReadonlyArray<WordRun>,
): ReadonlyArray<readonly [number, number]> {
  const a = lineOf(before);
  const b = lineOf(after);
  const places: Array<number> = [];
  let count = 0;
  for (const key of b.keys) {
    places.push(count);
    count += key === BREAK ? 1 : key.startsWith(MARK) ? 0 : key.length;
  }
  places.push(count);
  return onEdges(a.keys, b.keys, hunksOf(a.keys, b.keys)).flatMap(({ u, v }) =>
    u < v ? [[places[u]!, places[v]!] as const] : [],
  );
}

/** A line's own letters, its blanks as one: what its elements hold is their own words. */
const lettersOf = (runs: ReadonlyArray<WordRun>): string =>
  runs
    .map((run) => (typeof run === "string" ? run : "break" in run ? " " : ""))
    .join("")
    // Only what HTML counts as white space is the page's own; a no-break space somebody typed is a
    // word's, and two lines that differ by one read otherwise.
    .replace(/[ \t\n\f\r]+/gu, " ")
    .replace(/^ | $/gu, "");

/** Whether two lines read the same, whatever elements stand among their words. */
export const sameLetters = (a: ReadonlyArray<WordRun>, b: ReadonlyArray<WordRun>) =>
  lettersOf(a) === lettersOf(b);

/** The words a line says itself, each once. */
export const wordsIn = (runs: ReadonlyArray<WordRun>): ReadonlyArray<string> =>
  lettersOf(runs)
    .split(/\s+/u)
    .filter((word) => word !== "");
