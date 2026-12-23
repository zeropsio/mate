/**
 * Start from your app, once the new design's canvas stands: the app's theme is brought in by the
 * canvas itself (as the Variables page does), its components found as Bring in from the app finds
 * them, and one ask goes in the composer: bring those in, then draw the app's first page of them.
 * The start page marks the design; the first canvas that opens it takes the mark. Draws nothing.
 * The app's design system asks for what it lacks on its own pages (`SystemToCome`).
 */
import { themeCandidates } from "@t3tools/shared/design/tokens";
import { useEffect } from "react";
import { create } from "zustand";

import { useCanvasAsk } from "../canvas/canvasAsk";
import { useDesignSession, useDesignSessionStore, type DesignSessionStore } from "../designSession";
import { bringInAppTheme } from "../system/AppTheme";
import { findAppComponents } from "./BringInFromApp";
import { useDesignApp } from "../app/DesignApp";
import { soleAppService } from "../app/livePage.logic";
import { startFromAppAsk, startSystemAsk, type PreparedAsk } from "../asks";
import { componentNameOf } from "./code.logic";

/** The components the first ask brings in: the app's top ones, so one turn can finish them. */
const STARTED_WITH = 6;

interface StartsFromApp {
  /** Designs just started from the app whose canvas has not run the start yet. */
  readonly pending: ReadonlySet<string>;
  readonly mark: (path: string) => void;
  /** Once, for the canvas that runs it: whether it was started from the app. */
  readonly take: (path: string) => boolean;
}

export const useStartsFromApp = create<StartsFromApp>()((set, get) => ({
  pending: new Set(),
  mark: (path) => set((state) => ({ pending: new Set(state.pending).add(path) })),
  take: (path) => {
    if (!get().pending.has(path)) return false;
    const pending = new Set(get().pending);
    pending.delete(path);
    set({ pending });
    return true;
  },
}));

/**
 * The ask that brings the app's components into its design system, the app's look read first
 * where no stylesheet held it: asked at a press of the system's own pages (`SystemToCome`).
 */
export async function systemComponentsAsk(
  store: DesignSessionStore,
  service: string | null,
): Promise<PreparedAsk> {
  const state = store.getState();
  const files = (await findAppComponents(store)).components
    .slice(0, STARTED_WITH)
    .map((each) => each.file);
  return startSystemAsk({
    design: state.path,
    theme: state.manifest.appTheme,
    files,
    names: files.map(componentNameOf),
    service,
  });
}

export function StartFromApp() {
  const store = useDesignSessionStore();
  const ask = useCanvasAsk();
  const path = useDesignSession((s) => s.path);
  const ready = useDesignSession((s) => s.mayEdit && s.files.size > 0);
  const marked = useStartsFromApp((state) => state.pending.has(path));
  const app = useDesignApp();
  const service = app === null ? null : soleAppService(app.addresses, app.from);
  useEffect(() => {
    if (!ready || !marked || ask === undefined) return;
    if (!useStartsFromApp.getState().take(path)) return;
    void (async () => {
      const state = store.getState();
      const [theme, found] = await Promise.all([
        (async () => {
          const file = themeCandidates(await state.appFiles("css"))[0];
          const css = file === undefined ? null : await state.appFile(file);
          return file === undefined || css === null ? null : { file, css };
        })(),
        findAppComponents(store),
      ]);
      if (theme !== null) bringInAppTheme(store, theme.file, theme.css);
      const files = found.components.slice(0, STARTED_WITH).map((each) => each.file);
      ask(
        startFromAppAsk({
          design: path,
          theme: theme?.file ?? null,
          files,
          names: files.map(componentNameOf),
          service,
        }),
      );
    })();
  }, [ask, marked, path, ready, service, store]);
  return null;
}
