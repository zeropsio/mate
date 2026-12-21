/**
 * Where the Mate's words stood on screen as they were last written in a run's live slot, by
 * message, and where their card's head stood: the answer they become lands under the head held
 * still, or, too long to end in view there, with its last line where it was read
 * (`landingHolds`).
 */
export interface WordsStood {
  /** The foot of the words' last line, a screen y (`lastLineBottom`). */
  readonly bottom: number;
  /** The words' left edge, a screen x: the slot's words stand one mark column in, the answer's not. */
  readonly left: number;
  /** The words stood whole in the slot, never cut by its cap. */
  readonly whole: boolean;
  /** Their card's head and its top, a screen y; null when the card has none. */
  readonly head: { readonly element: HTMLElement; readonly top: number } | null;
  /** The foot of their card's ground, a screen y: where the answer's own ground eases up from. */
  readonly ground: number | null;
}

const stood = new Map<string, WordsStood & { readonly at: number }>();
/** By card head: whether the words last told under it stood whole, and where the head stood. */
const byHead = new WeakMap<
  HTMLElement,
  { readonly whole: boolean; readonly top: number; readonly at: number }
>();

/** By card head: where it stood as last painted while its run went on. */
const headsStood = new WeakMap<HTMLElement, { readonly top: number; readonly at: number }>();

/** How long after its box left the answer may still land on it: the same commit, give or take. */
const LANDS_WITHIN_MS = 1000;

/** The live cards whose turn goes on, each with how it is read as painted. */
const painted = new Map<HTMLElement, () => void>();

/**
 * A live card, `root`, is read as painted (`read`) for as long as its turn
 * goes on: before each commit that asks (`AsPainted`). Returns the undo.
 */
export function watchPainted(root: HTMLElement, read: () => void): () => void {
  painted.set(root, read);
  return () => {
    if (painted.get(root) === read) painted.delete(root);
  };
}

/** Reads every watched card as the page stands now: called before a commit changes it. */
export function readPainted(): void {
  for (const read of painted.values()) read();
}

/** A live card's head was painted at `top`, a screen y: what a landing holds it at. */
export function headStood(head: HTMLElement, top: number): void {
  headsStood.set(head, { top, at: performance.now() });
}

/** Where `head` stood as last painted, while that is fresh; null otherwise. */
export function headStoodJustNow(head: HTMLElement): number | null {
  const held = headsStood.get(head);
  return held === undefined || performance.now() - held.at > LANDS_WITHIN_MS ? null : held.top;
}

/**
 * The foot of the last line of text drawn in `box`, a screen y; the box's own foot when it holds
 * none. What a landing holds and compares on both sides: the slot's capped box and the answer's
 * words differ by their padding (15 px, the answer's words stepping up a frame after landing).
 * Read from the end, so a long answer costs one line's box, not a walk through all of it.
 */
export function lastLineBottom(box: HTMLElement): number {
  let node: Node | null = box.lastChild;
  while (node !== null) {
    if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) {
      const range = document.createRange();
      range.selectNodeContents(node);
      const lines = range.getClientRects();
      const last = lines[lines.length - 1];
      if (last !== undefined) return last.bottom;
    }
    if (node.nodeType === Node.ELEMENT_NODE && node.lastChild !== null) {
      node = node.lastChild;
      continue;
    }
    while (node !== null && node !== box && node.previousSibling === null) node = node.parentNode;
    node = node === null || node === box ? null : node.previousSibling;
  }
  return box.getBoundingClientRect().bottom;
}

/** The words' box leaves the slot, standing at its foot: where its last line was. */
export function wordsStood(id: string, where: WordsStood): void {
  const at = performance.now();
  stood.set(id, { ...where, at });
  if (where.head !== null)
    byHead.set(where.head.element, { whole: where.whole, top: where.head.top, at });
}

/** Words stood under `head` just now: the slot's words become the answer landing under it. */
export function wordsStoodUnder(head: HTMLElement): boolean {
  const held = byHead.get(head);
  return held !== undefined && performance.now() - held.at <= LANDS_WITHIN_MS;
}

/** The words told under `head` just now ran past the slot's cap: the person read their tail. */
export function wordsCutUnder(head: HTMLElement): boolean {
  const held = byHead.get(head);
  return held !== undefined && !held.whole && performance.now() - held.at <= LANDS_WITHIN_MS;
}

/** The answer's words stood in the slot just now: it lands from there, never rising in as new. */
export function wordsJustStood(id: string): boolean {
  const held = stood.get(id);
  return held !== undefined && performance.now() - held.at <= LANDS_WITHIN_MS;
}

/** Where the answer's words last stood, once, while that is fresh; null otherwise. */
export function takeWordsStood(id: string): WordsStood | null {
  const held = stood.get(id);
  stood.delete(id);
  return held === undefined || performance.now() - held.at > LANDS_WITHIN_MS
    ? null
    : {
        bottom: held.bottom,
        left: held.left,
        whole: held.whole,
        head: held.head,
        ground: held.ground,
      };
}
