import { grownUnder } from "./runRoom";

/**
 * Where each row under `root` stands — a card of calls and each call in it —
 * by its key, from `from` (the root's top on screen).
 */
export function rowTops(root: HTMLElement | null, from: number): ReadonlyMap<string, number> {
  const tops = new Map<string, number>();
  if (typeof root?.querySelectorAll !== "function") return tops;
  for (const row of root.querySelectorAll<HTMLElement>("[data-chat-row][data-run-key]")) {
    tops.set(row.dataset.runKey!, row.getBoundingClientRect().top - from);
  }
  return tops;
}

/** How tall the first bubble of each row under `root` stands, by the row's key. */
export function bubbleHeights(root: HTMLElement | null): ReadonlyMap<string, number> {
  const heights = new Map<string, number>();
  if (typeof root?.querySelectorAll !== "function") return heights;
  for (const row of root.querySelectorAll<HTMLElement>("[data-chat-row][data-run-key]")) {
    const bubble = row.matches("[data-chat-bubble]")
      ? row
      : row.querySelector<HTMLElement>("[data-chat-bubble]");
    if (bubble !== null) heights.set(row.dataset.runKey!, bubble.getBoundingClientRect().height);
  }
  return heights;
}

/** Where `row` stands among its scroll's lines: from their start, wherever the scroll stands. */
export function topAmongLines(scroll: HTMLElement, row: Element): number {
  return row.getBoundingClientRect().top - scroll.getBoundingClientRect().top + scroll.scrollTop;
}

/**
 * Where `row` stands in `list` as laid out, wherever the scroll stands: a row travelling into its
 * place is at the place it travels to.
 */
export function laidTop(list: HTMLElement, row: HTMLElement): number {
  let top = -list.offsetTop;
  let at: Element | null = row;
  while (at instanceof HTMLElement && at !== list.offsetParent) {
    top += at.offsetTop;
    at = at.offsetParent;
  }
  return top;
}

/**
 * The first of the log's rows that reaches into its view. In a card of calls, the call: the card is
 * keyed by its first, and earlier calls joining it re-key it.
 */
export function rowReaching(
  scroll: HTMLElement | null,
  list: HTMLElement | null,
): HTMLElement | null {
  if (scroll === null || list === null || typeof scroll.getBoundingClientRect !== "function") {
    return null;
  }
  const viewTop = scroll.getBoundingClientRect().top;
  const reaches = (row: Element) => row.getBoundingClientRect().bottom > viewTop;
  for (const line of list.children) {
    if (!reaches(line)) continue;
    const calls = [...line.querySelectorAll<HTMLElement>("[data-chat-calls] [data-run-key]")];
    const row = calls.length === 0 ? (line as HTMLElement) : calls.find(reaches);
    if (row?.dataset.runKey !== undefined) return row;
  }
  return null;
}

/** That row by its key (`rowReaching`), and where it stands among the scroll's lines. */
export function rowInView(
  scroll: HTMLElement | null,
  list: HTMLElement | null,
): { readonly key: string; readonly top: number } | null {
  const row = rowReaching(scroll, list);
  if (scroll === null || row === null) return null;
  return { key: row.dataset.runKey!, top: topAmongLines(scroll, row) };
}

/** Whether what the person has selected on the page touches `list`: begun in it, ended in it, or dragged across it. */
export function selectionTouches(list: HTMLElement): boolean {
  const selection = typeof getSelection === "function" ? getSelection() : null;
  if (selection === null || selection.isCollapsed) return false;
  for (let index = 0; index < selection.rangeCount; index += 1) {
    if (selection.getRangeAt(index).intersectsNode(list)) return true;
  }
  return false;
}

/** The row drawn for the chat's line `key` under `root`, if one is. */
export function rowByKey(root: HTMLElement | null, key: string): HTMLElement | null {
  if (typeof root?.querySelectorAll !== "function") return null;
  for (const row of root.querySelectorAll<HTMLElement>("[data-run-key]")) {
    if (row.dataset.runKey === key) return row;
  }
  return null;
}

/** Sets a property of an element's own style, or takes it away; nothing when it says that already. */
function writeStyle(element: HTMLElement, name: string, value: string | null): void {
  if ((element.style.getPropertyValue(name) || null) === value) return;
  if (value === null) element.style.removeProperty(name);
  else element.style.setProperty(name, value);
}

/** An element's padding above and below its content, in pixels. */
function verticalPadding(element: HTMLElement): number {
  const style = getComputedStyle(element);
  return Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom);
}

/**
 * Says the room the card needs with its history given back: the slot, its gap
 * above it, the foot under it, the card's head and the history's own edges. On a short page the card
 * holds them whole once the history has none left to give. Measured from the
 * history's bottom, the head was left out, and a slot past the cap (a batch
 * deploy's rows) ran out of the card's frame by the head's height.
 */
export function placeSlot(list: HTMLOListElement | null): void {
  // Drawn outside a page (a test's renderer), it has no layout to read.
  if (typeof list?.querySelector !== "function") return;
  // The working row itself, whatever wraps its list inside it (its words' padding).
  const slotBox = list.closest<HTMLElement>("[data-run-slot]");
  const chat = slotBox?.parentElement ?? null;
  if (slotBox === null || chat === null) return;
  // Every box read before anything is written: a write between two reads
  // restyled the card, and the second read laid it out again.
  const slotRect = slotBox.getBoundingClientRect();
  // What the history gives back is its scroll's room: its own edges and the gaps around it stay.
  const scroll =
    slotBox.previousElementSibling?.querySelector<HTMLElement>(":scope > [data-run-scroll]") ??
    null;
  const given =
    scroll === null ? 0 : scroll.getBoundingClientRect().height - verticalPadding(scroll);
  const from = chat.getBoundingClientRect().top;
  // Said on the card for its own cap (`@property --run-slot-room`): nothing
  // under it inherits it, so a change of it restyles the card's box alone.
  writeStyle(chat, "--run-slot-room", `${Math.ceil(slotRect.bottom - from - given)}px`);
}

/**
 * Whether the working row's rows pass its room (`--run-slot-cap`, on the row): its words as they
 * will stand once every box in them has eased (`grownUnder`), so a row is never drawn first.
 */
export function slotPasses(list: HTMLOListElement | null): boolean {
  // Drawn outside a page (a test's renderer), it has no layout to read.
  if (typeof list?.closest !== "function" || typeof getComputedStyle !== "function") return false;
  const slotBox = list.closest<HTMLElement>("[data-run-slot]");
  const words = list.parentElement;
  if (slotBox === null || words === null) return false;
  const cap = Number.parseFloat(getComputedStyle(slotBox).getPropertyValue("--run-slot-cap"));
  return Number.isFinite(cap) && cap > 0 && words.offsetHeight + grownUnder(words) > cap;
}

/**
 * How tall a run's card stands as the list holds it: the list's row it stands in, its edge and the
 * room under it included, so a part of the card that comes or goes (its edge as it folds, its open
 * room) is counted where the list counts it. Outside a list, the card's own box.
 */
export function cardHeightOf(chat: HTMLElement | null): number | null {
  const row =
    typeof chat?.closest === "function"
      ? (chat.closest<HTMLElement>("[data-timeline-root]")?.parentElement ?? chat)
      : chat;
  return heightOf(row ?? null);
}

/** How tall a box stands as laid out; null drawn outside a page (a test's renderer). */
export function heightOf(element: HTMLElement | null): number | null {
  return element === null || typeof element.getBoundingClientRect !== "function"
    ? null
    : element.getBoundingClientRect().height;
}
