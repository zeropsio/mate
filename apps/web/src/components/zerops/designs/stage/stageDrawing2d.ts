/**
 * The stage's drawing where its pictures come from another origin: a design handed on, opened
 * from disk or at a link in a frame with no origin, where every picture of its folder is another
 * origin's and the graphics card may not take it in (WebGL refuses it). A 2D canvas may draw
 * such a picture; it is never read back. Such a design is a few pages, which this draws at ease.
 */
import type { CanvasView } from "../designSession";
import type { StageColour, StageDrawing, StageLook, StagePage } from "./stageDrawing";

/** How long a page's first picture takes to come in over its ground (as `stageDrawing.ts`). */
const FADES_MS = 160;

const css = ([r, g, b, a]: StageColour) =>
  `rgb(${String(r * 255)} ${String(g * 255)} ${String(b * 255)} / ${String(a)})`;

/** The 2D drawing on `canvas`; null where the browser draws none. */
export function createStageDrawing2d(canvas: HTMLCanvasElement): StageDrawing | null {
  const pen = canvas.getContext("2d");
  if (!pen) return null;
  let scale = 1;
  /** When each page's picture was first drawn, for its fade; a page drawn before stands at once. */
  const since = new Map<string, number>();

  const draw = (
    view: CanvasView,
    pages: ReadonlyArray<StagePage>,
    look: StageLook,
    fades: boolean,
  ) => {
    const { width, height } = canvas;
    const z = view.zoom * scale;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, width, height);
    pen.imageSmoothingEnabled = true;
    pen.imageSmoothingQuality = "high";
    const now = performance.now();
    let fading = false;
    const edge = css(look.edge);
    // Each page whole in the pages' order, over the one under it; a live page clears what stands
    // under it, so its frame shows.
    for (const page of pages) {
      const x = page.box.x * z + view.x * scale;
      const y = page.box.y * z + view.y * scale;
      const w = page.box.width * z;
      const h = page.box.height * z;
      if (x > width || y > height || x + w < 0 || y + h < 0) continue;
      // The edge, one canvas pixel outside it; none round a thing lying loose.
      if (!page.bare) {
        pen.fillStyle = edge;
        pen.fillRect(x - scale, y - scale, w + 2 * scale, scale);
        pen.fillRect(x - scale, y + h, w + 2 * scale, scale);
        pen.fillRect(x - scale, y, scale, h);
        pen.fillRect(x + w, y, scale, h);
      }
      if (page.covered) {
        pen.clearRect(x, y, w, h);
        // Seen live, its picture that follows stands at once: the same pixels.
        since.set(page.screen, -Infinity);
        continue;
      }
      const still = page.still;
      const ready = still !== undefined && still.bitmap.width > 0;
      let fade = 1;
      if (ready) {
        let first = since.get(page.screen);
        if (first === undefined) since.set(page.screen, (first = fades ? now : -Infinity));
        fade = Math.min(1, (now - first) / FADES_MS);
        if (fade < 1) fading = true;
      }
      if (!ready || fade < 1) {
        pen.fillStyle = css(page.ground);
        pen.fillRect(x, y, w, h);
      }
      if (!ready) continue;
      // The picture shows its page as tall as it was drawn; the page may stand taller now.
      const shown = Math.min(h, (still.page.height / still.page.width) * w);
      pen.globalAlpha = fade;
      pen.drawImage(
        still.bitmap,
        0,
        0,
        still.bitmap.width,
        (still.bitmap.width * shown) / w,
        x,
        y,
        w,
        shown,
      );
      pen.globalAlpha = 1;
      if (shown < h) {
        pen.fillStyle = css(page.ground);
        pen.fillRect(x, y + shown, w, h - shown);
      }
    }
    return { behind: fading, resting: false };
  };

  return {
    draw,
    holds: (screen) => since.has(screen),
    resize: (width, height, next) => {
      scale = next;
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
    },
    dispose: () => since.clear(),
  };
}
