/**
 * Go to component: the design's own opens as its card here; a library's opens in the library, the
 * design the side panel then shows, as its card there.
 */
import type { DesignSessionStore } from "../designSession";
import { useDesignReveal } from "../panel/designReveal";

export function goToComponent(store: DesignSessionStore, file: string) {
  const session = store.getState();
  const library = session.library;
  if (session.files.has(file) || library === null || !library.files.has(file)) {
    session.openPart(file);
    return;
  }
  useDesignReveal.getState().show({ design: library.path, file, lines: null });
}
