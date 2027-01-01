/**
 * A Figma or pen.dev file brought in by a press, as a drop on the canvas brings it: chosen with
 * the browser's own file chooser, into the design open (the design's More and ⌘P), or into a new
 * design named by the file (the list of designs, a press or a drop), which runs it once its canvas
 * stands. A whole design (`mateFile`) only ever makes a new one: its look would change every page
 * of an open design. What is said while it reads and at its end is `bringFigma`'s, `bringPen`'s and
 * `bringMate`'s. A new design whose file did not come is taken away again by the panel
 * (`useStartsFromFile.failed`).
 */
import { failureWords } from "@t3tools/shared/failureWords";
import { useEffect } from "react";
import { create } from "zustand";

import { useDesignSession, useDesignSessionStore, type DesignSessionStore } from "../designSession";
import { bringFigma } from "./bringFigma";
import { bringMate } from "./bringMate";
import { bringPen } from "./bringPen";
import { chooseDesignFile, designFileOf, NOT_A_DESIGN_FILE } from "./fileChoice";

/**
 * Brings the file into the design, every way in alike (a drop, a press, a new design's file);
 * whether anything came, its words said either way, a failure on the way too (a picture the Mate
 * would not take). How far it is goes to `howFar`: the canvas's notice, or for a new design the
 * sheet that says it comes. `place`: where a drop put loose layers.
 */
export async function bringDesignFile(
  store: DesignSessionStore,
  file: File,
  howFar?: (words: string) => void,
  place: Parameters<typeof bringFigma>[1] = null,
): Promise<boolean> {
  const kind = designFileOf(file);
  if (kind === null) {
    store.getState().say(NOT_A_DESIGN_FILE);
    return false;
  }
  if (kind === "mate") {
    store.getState().say("A whole design opens as its own: bring it in from the list of designs.");
    return false;
  }
  try {
    return kind === "pen"
      ? await bringPen(store, file, howFar)
      : await bringFigma(store, place, { kind: "file", bytes: await file.arrayBuffer() }, howFar);
  } catch (error) {
    store.getState().say(failureWords(error, "That could not be brought in."));
    return false;
  }
}

/** The design's More and ⌘P: a file chosen comes into the design open. */
export async function chooseAndBring(store: DesignSessionStore): Promise<void> {
  const file = await chooseDesignFile();
  if (file !== null) await bringDesignFile(store, file);
}

/** A new design's file, a whole design's too: true once it is in, its words said either way. */
async function startFromFile(
  store: DesignSessionStore,
  file: File,
  howFar: (words: string) => void,
): Promise<boolean> {
  if (designFileOf(file) !== "mate") return bringDesignFile(store, file, howFar);
  try {
    return await bringMate(store, file, howFar);
  } catch (error) {
    store.getState().say(failureWords(error, "That design could not be brought in."));
    return false;
  }
}

interface StartsFromFile {
  /**
   * New designs whose file has not come in yet, waiting for their canvas or being brought: the
   * canvas says it comes meanwhile, never that nothing is drawn.
   */
  readonly pending: ReadonlyMap<string, File>;
  /** Of those, the ones their canvas is bringing in now. */
  readonly taken: ReadonlySet<string>;
  /** How far each one being brought in is, as its sheet says it ("Putting in 12 of 30 pictures"). */
  readonly howFar: ReadonlyMap<string, string>;
  readonly tell: (path: string, words: string) => void;
  /**
   * A new design whose file did not come, and the words that said why: the panel takes it away
   * (`gone`), and the list says why until the next start.
   */
  readonly failed: {
    readonly path: string;
    readonly why: string;
    readonly gone: boolean;
    /** Its taking away is under way: the list leaves it out until it is gone, or stays. */
    readonly going: boolean;
  } | null;
  readonly mark: (path: string, file: File) => void;
  /** Once, for the canvas that runs it: the file the design was started from, still pending. */
  readonly take: (path: string) => File | undefined;
  /** Its file came in, or did not: the design is no longer waiting for it. */
  readonly done: (path: string) => void;
  readonly fail: (path: string, why: string) => void;
  /** The panel is taking the design away. */
  readonly gone: (path: string) => void;
  /** Taking it away failed: it stands in the list again. */
  readonly stayed: (path: string) => void;
  /** A new start: what the last one said goes. */
  readonly clear: () => void;
}

export const useStartsFromFile = create<StartsFromFile>()((set, get) => ({
  pending: new Map(),
  failed: null,
  mark: (path, file) => set((state) => ({ pending: new Map(state.pending).set(path, file) })),
  taken: new Set<string>(),
  howFar: new Map(),
  tell: (path, words) => {
    if (get().pending.has(path)) set({ howFar: new Map(get().howFar).set(path, words) });
  },
  take: (path) => {
    const file = get().pending.get(path);
    if (file === undefined || get().taken.has(path)) return undefined;
    set({ taken: new Set(get().taken).add(path) });
    return file;
  },
  done: (path) => {
    const pending = new Map(get().pending);
    const taken = new Set(get().taken);
    const howFar = new Map(get().howFar);
    pending.delete(path);
    taken.delete(path);
    howFar.delete(path);
    set({ pending, taken, howFar });
  },
  fail: (path, why) => set({ failed: { path, why, gone: false, going: false } }),
  gone: (path) => {
    const failed = get().failed;
    if (failed?.path === path) set({ failed: { ...failed, gone: true, going: true } });
  },
  stayed: (path) => {
    const failed = get().failed;
    if (failed?.path === path) set({ failed: { ...failed, going: false } });
  },
  clear: () => {
    if (get().failed !== null) set({ failed: null });
  },
}));

/** Once the new design's canvas stands and can be drawn on: its file comes in. */
export function StartFromFile() {
  const store = useDesignSessionStore();
  const path = useDesignSession((s) => s.path);
  const ready = useDesignSession((s) => s.mayEdit && s.files.size > 0);
  const marked = useStartsFromFile((state) => state.pending.has(path) && !state.taken.has(path));
  useEffect(() => {
    if (!ready || !marked) return;
    const file = useStartsFromFile.getState().take(path);
    if (file === undefined) return;
    void startFromFile(store, file, (words) => useStartsFromFile.getState().tell(path, words)).then(
      (came) => {
        useStartsFromFile.getState().done(path);
        if (!came)
          useStartsFromFile
            .getState()
            .fail(path, store.getState().notice?.text ?? "That file could not be read.");
      },
    );
  }, [marked, path, ready, store]);
  return null;
}
