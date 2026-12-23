/**
 * Each screen's page as the canvas composed it, for whoever else draws the screen: the layers
 * list draws a screen's small picture from it. Composing a long page costs a tenth of a second,
 * and the canvas has already paid it for every screen it shows, so nobody composes one twice.
 */
import { createStore, useStore, type StoreApi } from "zustand";

import type { DesignSessionStore } from "../designSession";

type Pages = StoreApi<{ readonly pages: ReadonlyMap<string, string> }>;

const stores = new WeakMap<DesignSessionStore, Pages>();

const pagesOf = (session: DesignSessionStore): Pages => {
  let store = stores.get(session);
  if (!store) {
    store = createStore(() => ({ pages: new Map<string, string>() }));
    stores.set(session, store);
  }
  return store;
};

/** The canvas says the page it drew a screen from; the answer takes it back when the screen goes. */
export function showPage(session: DesignSessionStore, screen: string, document: string) {
  const store = pagesOf(session);
  store.setState(({ pages }) => ({ pages: new Map(pages).set(screen, document) }));
  return () =>
    store.setState(({ pages }) => {
      if (pages.get(screen) !== document) return { pages };
      const next = new Map(pages);
      next.delete(screen);
      return { pages: next };
    });
}

/** A screen's page as the canvas last composed it; null while the canvas has not drawn it. */
export function useScreenPage(session: DesignSessionStore, screen: string): string | null {
  return useStore(pagesOf(session), (state) => state.pages.get(screen) ?? null);
}

/**
 * One small picture loads at a time: a list that shows sixteen screens at once would start sixteen
 * pages in the same frame, each a whole page for the machine to build. They take turns instead,
 * each starting when the one before has drawn. `start` is called when the turn comes and is handed
 * `done`, to call once drawn; the answer gives the turn up (a row scrolled away before its turn).
 */
const waiting: Array<{ readonly start: (done: () => void) => void }> = [];
let loading: object | null = null;

/** A page that never says it loaded gives its turn up after this long. */
const TURN_MS = 2500;

function next() {
  if (loading !== null) return;
  const turn = waiting.shift();
  if (turn === undefined) return;
  loading = turn;
  const done = () => {
    if (loading !== turn) return;
    clearTimeout(limit);
    loading = null;
    next();
  };
  const limit = setTimeout(done, TURN_MS);
  turn.start(done);
}

export function pictureTurn(start: (done: () => void) => void): () => void {
  const turn = { start };
  waiting.push(turn);
  next();
  return () => {
    const at = waiting.indexOf(turn);
    if (at >= 0) waiting.splice(at, 1);
    else if (loading === turn) {
      loading = null;
      next();
    }
  };
}
