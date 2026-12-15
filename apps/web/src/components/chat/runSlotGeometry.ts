/** Where each of the chat's lines under `root` stands, by its key, from `from` (a top on screen). */
export function lineTops(root: HTMLElement | null, from: number): ReadonlyMap<string, number> {
  const tops = new Map<string, number>();
  if (typeof root?.querySelectorAll !== "function") return tops;
  for (const line of root.querySelectorAll<HTMLElement>("li[data-chat-row][data-run-key]")) {
    tops.set(line.dataset.runKey!, line.getBoundingClientRect().top - from);
  }
  return tops;
}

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

/** The first of the log's rows that reaches into its view, and where it stands among its lines. */
export function rowInView(
  scroll: HTMLElement | null,
  list: HTMLElement | null,
): { readonly key: string; readonly top: number } | null {
  if (scroll === null || list === null || typeof scroll.getBoundingClientRect !== "function") {
    return null;
  }
  const viewTop = scroll.getBoundingClientRect().top;
  for (const row of list.children) {
    const key = (row as HTMLElement).dataset.runKey;
    if (key === undefined || row.getBoundingClientRect().bottom <= viewTop) continue;
    return { key, top: topAmongLines(scroll, row) };
  }
  return null;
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
