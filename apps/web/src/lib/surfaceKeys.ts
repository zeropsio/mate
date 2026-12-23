/**
 * The keys a surface holds as its own. The app hears its shortcuts on the window, before any surface
 * hears the key, so a surface that works by keys (the design canvas) says here which it takes, and
 * `resolveShortcutCommand` and the composer's type-to-focus leave those alone: ⌘D there
 * duplicates, it never opens Code, and a letter is a tool, never the start of a message.
 */
const surfaces = new WeakMap<EventTarget, (event: KeyboardEvent) => boolean>();

/** Surfaces that hold the keys pressed with the focus nowhere, while they are in the person's hand. */
const holders = new Map<() => boolean, (event: KeyboardEvent) => boolean>();

/**
 * Until the returned call, keys pressed inside `surface` that it `takes` are not the app's. With
 * `inHand`, keys pressed with the focus nowhere (a list closed with the focus in it) are the
 * surface's too while it answers true: it is what the person was working in.
 */
export function takeKeys(
  surface: Element,
  takes: (event: KeyboardEvent) => boolean,
  inHand?: () => boolean,
): () => void {
  surfaces.set(surface, takes);
  if (inHand !== undefined) holders.set(inHand, takes);
  return () => {
    surfaces.delete(surface);
    if (inHand !== undefined) holders.delete(inHand);
  };
}

/** Whether the focus stands nowhere: on the page's body, or on no element. */
export const focusNowhere = (target: EventTarget | null) =>
  target === null ||
  (typeof document !== "undefined" &&
    (target === document.body || target === document || target === document.documentElement));

/** The surface in the person's hand, for a key pressed with the focus nowhere. */
const holderOf = (event: KeyboardEvent) =>
  focusNowhere(event.target) ? ([...holders].find(([inHand]) => inHand())?.[1] ?? null) : null;

/** Whether a surface the key was pressed in, or the one in hand for a key pressed nowhere, takes it. */
export function surfaceTakes(event: object): boolean {
  if (typeof KeyboardEvent === "undefined" || !(event instanceof KeyboardEvent)) return false;
  if (holderOf(event)?.(event) === true) return true;
  return event.composedPath().some((at) => surfaces.get(at)?.(event) === true);
}

/** Whether a key was pressed with the focus nowhere while a surface is in hand: no box takes it. */
export function surfaceInHand(event: KeyboardEvent): boolean {
  return holderOf(event) !== null;
}
