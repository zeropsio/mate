/**
 * The keys a surface holds as its own. The app hears its shortcuts on the window, before any surface
 * hears the key, so a surface that works by keys (the design canvas) says here which it takes, and
 * `resolveShortcutCommand` leaves those alone: ⌘D there duplicates, it never opens Code.
 */
const surfaces = new WeakMap<EventTarget, (event: KeyboardEvent) => boolean>();

/** Until the returned call, keys pressed inside `surface` that it `takes` are not the app's. */
export function takeKeys(surface: Element, takes: (event: KeyboardEvent) => boolean): () => void {
  surfaces.set(surface, takes);
  return () => {
    surfaces.delete(surface);
  };
}

/** Whether a surface the key was pressed in takes it. */
export function surfaceTakes(event: object): boolean {
  if (typeof KeyboardEvent === "undefined" || !(event instanceof KeyboardEvent)) return false;
  return event.composedPath().some((at) => surfaces.get(at)?.(event) === true);
}
