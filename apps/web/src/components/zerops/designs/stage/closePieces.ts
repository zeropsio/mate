/**
 * The pieces the stage shows over live pages close up (`closePiece.ts`): asked of each live page
 * in sight once the view rests, drawn again at once when the page draws a change, kept (stretched
 * with the view) while the view moves until the next rest, let go of as the zoom comes back to
 * where the frames are drawn sharp. A page typed in, or one that moves for good (a video, a
 * shader), keeps its live frame bare: the caret, the selection and the motion are its own.
 */
import { screenBox, type DesignSession, type DesignSessionStore } from "../designSession";
import { pieceOf, type Piece } from "./closePiece";

/** The view stands this long before the pages in sight draw their pieces. */
const RESTS_MS = 100;

/** A piece as its page drew it. */
export interface DrawnPiece {
  readonly piece: Piece;
  readonly bitmap: ImageBitmap;
}

export interface ClosePieces {
  readonly now: (screen: string) => DrawnPiece | undefined;
  readonly stop: () => void;
}

const samePiece = (a: Piece, b: Piece) =>
  a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height && a.scale === b.scale;

/** Pieces for the pages of `store`; `scale` is the stage's device pixels per CSS px. */
export function watchClosePieces(
  store: DesignSessionStore,
  sharpest: number,
  scale: () => number,
  /** Told when a piece comes or goes: the stage draws again. */
  changed: () => void,
): ClosePieces {
  const shown = new Map<string, DrawnPiece & { readonly drawn: number }>();
  /** The last ask per page: an older answer is let go of. */
  const asked = new Map<string, number>();
  let asks = 0;
  let movedAt = -Infinity;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const drop = (screen: string) => {
    asked.delete(screen);
    const one = shown.get(screen);
    if (!one) return false;
    one.bitmap.close();
    shown.delete(screen);
    return true;
  };
  /** Whether a page may stand under a piece now. */
  const bare = (state: DesignSession, screen: string) =>
    !state.shown ||
    !state.live.includes(screen) ||
    state.editingText?.screen === screen ||
    state.moving.has(screen);

  const ask = (state: DesignSession, screen: string, again: boolean) => {
    const box = screenBox(state, screen);
    const port = state.frame(screen);
    const piece =
      box && port
        ? pieceOf({ view: state.view, box, stage: state.viewport, scale: scale(), sharpest })
        : null;
    if (!piece || !port) return drop(screen);
    const drawn = state.drawn.get(screen) ?? 0;
    const one = shown.get(screen);
    if (!again && one && one.drawn === drawn && samePiece(one.piece, piece)) return false;
    const token = (asks += 1);
    asked.set(screen, token);
    const view = state.view;
    void port.still(Math.round(piece.width * piece.scale), undefined, piece).then((made) => {
      const now = store.getState();
      // Moved on meanwhile: the next rest asks again; a page that lacks a picture of another
      // site keeps its frame, which shows it.
      if (asked.get(screen) !== token || now.view !== view || !made?.whole || bare(now, screen)) {
        made?.bitmap.close();
        return;
      }
      shown.get(screen)?.bitmap.close();
      shown.set(screen, { piece, bitmap: made.bitmap, drawn });
      changed();
    });
    return false;
  };

  const askAll = () => {
    timer = undefined;
    const state = store.getState();
    let gone = false;
    for (const screen of shown.keys()) if (bare(state, screen)) gone = drop(screen) || gone;
    for (const screen of state.live)
      if (!bare(state, screen)) gone = ask(state, screen, false) || gone;
    if (gone) changed();
  };
  const atRest = () => {
    clearTimeout(timer);
    timer = setTimeout(askAll, Math.max(0, RESTS_MS - (performance.now() - movedAt)));
  };

  const stopStore = store.subscribe((state, before) => {
    if (state.view !== before.view) {
      movedAt = performance.now();
      // Back where the frames are drawn sharp: the live pages show at once.
      if (state.view.zoom <= sharpest && shown.size > 0) {
        for (const screen of [...shown.keys()]) drop(screen);
        changed();
      }
      if (state.view.zoom > sharpest) atRest();
      return;
    }
    // Typed in, moving, no longer live: bare at once.
    if (
      state.editingText !== before.editingText ||
      state.moving !== before.moving ||
      state.live !== before.live ||
      state.shown !== before.shown
    ) {
      let gone = false;
      for (const screen of [...shown.keys()]) if (bare(state, screen)) gone = drop(screen) || gone;
      if (gone) changed();
    }
    if (state.view.zoom <= sharpest) return;
    if (
      state.drawn !== before.drawn ||
      state.live !== before.live ||
      state.editingText !== before.editingText ||
      state.moving !== before.moving ||
      state.viewport !== before.viewport ||
      state.places !== before.places ||
      state.heights !== before.heights ||
      state.shown !== before.shown
    )
      atRest();
  });
  // Somebody else's change eases in: the live frame shows it moving, then its piece comes.
  const stopWalks = store.getState().onWalk((screen, walk) => {
    if (!walk.animated || !shown.has(screen)) return;
    drop(screen);
    changed();
    const state = store.getState();
    if (!bare(state, screen)) ask(state, screen, true);
  });

  return {
    now: (screen) => shown.get(screen),
    stop: () => {
      stopStore();
      stopWalks();
      clearTimeout(timer);
      for (const screen of [...shown.keys()]) drop(screen);
    },
  };
}
