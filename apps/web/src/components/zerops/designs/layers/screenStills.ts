/**
 * Each screen as a still page, for its small picture in the layers list: the page the canvas's
 * own frame has drawn, asked of that frame (`FramePort.page`) and kept. The canvas has built
 * every screen's rules already, so a picture builds nothing: it shows the still, at once when it
 * is kept, and a row that scrolls back in never waits.
 */
import { useEffect } from "react";
import { createStore, useStore, type StoreApi } from "zustand";

import type { DesignSessionStore } from "../designSession";

export interface ScreenStill {
  /** Another still of the same screen has another one. */
  readonly id: number;
  readonly page: string;
  /** Which drawing of the screen it is (`DesignSessionState.drawn`). */
  readonly drawn: number;
}

type Stills = StoreApi<{ readonly stills: ReadonlyMap<string, ScreenStill> }>;

const stores = new WeakMap<DesignSessionStore, Stills>();
/** The screens asked for and not answered yet, by session: nobody asks a frame twice at once. */
const asked = new WeakMap<DesignSessionStore, Set<string>>();
let nextId = 0;

const stillsOf = (session: DesignSessionStore): Stills => {
  let store = stores.get(session);
  if (!store) {
    store = createStore(() => ({ stills: new Map<string, ScreenStill>() }));
    stores.set(session, store);
    asked.set(session, new Set());
  }
  return store;
};

/** How long a screen stands unchanged before its picture follows it: a Mate at work costs one still, not one per write. */
const STILL_FOLLOWS_MS = 900;

function take(session: DesignSessionStore, screen: string, drawn: number) {
  const store = stillsOf(session);
  const waiting = asked.get(session)!;
  const frame = session.getState().frame(screen);
  if (frame === null || waiting.has(screen)) return;
  waiting.add(screen);
  void frame.page().then((page) => {
    waiting.delete(screen);
    if (page === null) return;
    const screens = new Set(session.getState().screens);
    store.setState(({ stills }) => ({
      // A screen that is gone takes its still with it.
      stills: new Map([...stills].filter(([each]) => screens.has(each))).set(screen, {
        id: ++nextId,
        page,
        drawn,
      }),
    }));
  });
}

/**
 * A screen's still page, for a picture that is shown now: the one kept, and a new one asked of
 * the canvas's frame when the screen has been drawn again since. Null until the canvas has drawn
 * the screen once.
 */
export function useScreenStill(session: DesignSessionStore, screen: string): ScreenStill | null {
  const still = useStore(stillsOf(session), (state) => state.stills.get(screen) ?? null);
  // A frame says its height once its page is up (`painted`): before that there is nothing to ask.
  const drawn = useStore(session, (s) =>
    s.painted.has(screen) ? (s.drawn.get(screen) ?? 0) : null,
  );
  const kept = still?.drawn ?? null;
  useEffect(() => {
    if (drawn === null || kept === drawn) return;
    if (kept === null) {
      take(session, screen, drawn);
      return;
    }
    const timer = setTimeout(() => take(session, screen, drawn), STILL_FOLLOWS_MS);
    return () => clearTimeout(timer);
  }, [session, screen, drawn, kept]);
  return still;
}
