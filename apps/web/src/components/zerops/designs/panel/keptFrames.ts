/**
 * A page's frame kept alive for a while after the picture that held it went: the same page drawn
 * again (a turn ending, whose pages pass from the working card to the reply; a row of the
 * conversation scrolled back in, a minute later) takes that frame over, already drawn, so nothing
 * is loaded twice and nothing stands grey again. It rests on the browser moving a frame without loading it again
 * (`moveBefore`); where it cannot, nothing is kept and the page is drawn anew, as before.
 */

/**
 * How long a frame nobody shows is kept, in ms, and how many are kept at once: about the pictures
 * of a conversation's replies read back through, each a page laid out once; the oldest go first.
 */
const KEPT_MS = 60_000;
const KEPT_MOST = 16;

interface Kept {
  readonly frame: HTMLIFrameElement;
  readonly drop: ReturnType<typeof setTimeout>;
}

const kept = new Map<string, Kept[]>();
let rest: HTMLDivElement | null = null;

type Mover = (node: Node, before: Node | null) => void;
/** Moves `frame` into `into` as it stands; false where the browser would load it again. */
function move(into: HTMLElement, frame: HTMLIFrameElement): boolean {
  const mover = (into as { moveBefore?: Mover }).moveBefore;
  if (typeof mover !== "function" || !frame.isConnected || !into.isConnected) return false;
  try {
    mover.call(into, frame, null);
    return true;
  } catch {
    return false;
  }
}

/** Where kept frames rest: in the page, out of sight, each at its own size. */
function restOf(): HTMLDivElement {
  if (rest === null || !rest.isConnected) {
    rest = document.createElement("div");
    rest.setAttribute("aria-hidden", "true");
    rest.style.cssText =
      "position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none";
    document.body.append(rest);
  }
  return rest;
}

/** Whether a frame of exactly this page is kept. */
export const hasKept = (page: string): boolean => (kept.get(page)?.length ?? 0) > 0;

/** Takes the frame kept for this page into `into`, as it stands; null where none is. */
export function takeKept(page: string, into: HTMLElement): HTMLIFrameElement | null {
  const frames = kept.get(page);
  const found = frames?.pop();
  if (found === undefined) return null;
  if (frames?.length === 0) kept.delete(page);
  clearTimeout(found.drop);
  const at = order.findIndex(([, each]) => each === found);
  if (at >= 0) order.splice(at, 1);
  if (move(into, found.frame)) return found.frame;
  found.frame.remove();
  return null;
}

/** Keeps a frame whose picture is going, for the next picture of the same page. */
export function keepFrame(page: string, frame: HTMLIFrameElement): void {
  if (!move(restOf(), frame)) {
    frame.remove();
    return;
  }
  const entry: Kept = { frame, drop: setTimeout(() => drop(page, entry), KEPT_MS) };
  kept.set(page, [...(kept.get(page) ?? []), entry]);
  order.push([page, entry]);
  while (order.length > KEPT_MOST) {
    const [oldest, its] = order[0]!;
    clearTimeout(its.drop);
    drop(oldest, its);
  }
}

/** Every frame kept, the first kept first: the oldest is dropped past `KEPT_MOST`. */
const order: Array<readonly [string, Kept]> = [];

function drop(page: string, entry: Kept): void {
  const frames = kept.get(page);
  const left = frames?.filter((each) => each !== entry) ?? [];
  if (left.length === 0) kept.delete(page);
  else kept.set(page, left);
  const at = order.findIndex(([, each]) => each === entry);
  if (at >= 0) order.splice(at, 1);
  entry.frame.remove();
}
