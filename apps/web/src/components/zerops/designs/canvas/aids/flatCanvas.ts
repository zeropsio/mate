/**
 * A 2D canvas the aids draw on, sharp at the screen's density: drawn again when its size or the
 * page's theme changes, and whenever its owner asks (a store's change, in the same task).
 */
export interface FlatCanvas {
  /** Draws now, if the canvas has a size. */
  readonly draw: () => void;
  readonly dispose: () => void;
}

export function flatCanvas(
  canvas: HTMLCanvasElement,
  paint: (
    context: CanvasRenderingContext2D,
    width: number,
    height: number,
    /** Device pixels per CSS pixel: a line put on `Math.round(x * scale) / scale` stays sharp. */
    scale: number,
  ) => void,
  /** The theme on the page's root changed: colours read from the page are read again first. */
  onTheme: () => void,
): FlatCanvas {
  const context = canvas.getContext("2d");
  let width = 0;
  let height = 0;
  let scale = 1;
  const draw = () => {
    if (!context || width === 0 || height === 0) return;
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.clearRect(0, 0, width, height);
    paint(context, width, height, scale);
  };
  const sized = new ResizeObserver(([entry]) => {
    if (!entry) return;
    const device = entry.devicePixelContentBoxSize?.[0];
    width = entry.contentRect.width;
    height = entry.contentRect.height;
    scale = device && width > 0 ? device.inlineSize / width : window.devicePixelRatio || 1;
    canvas.width = device?.inlineSize ?? Math.round(width * scale);
    canvas.height = device?.blockSize ?? Math.round(height * scale);
    draw();
  });
  try {
    sized.observe(canvas, { box: "device-pixel-content-box" });
  } catch {
    sized.observe(canvas);
  }
  const themed = new MutationObserver(() => {
    onTheme();
    draw();
  });
  themed.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return {
    draw,
    dispose: () => {
      sized.disconnect();
      themed.disconnect();
    },
  };
}

/** A colour of the page's styles, read off an element that wears it. */
export const inkOf = (element: Element | null, of: "color" | "backgroundColor" = "color") =>
  element ? getComputedStyle(element)[of] : "transparent";
