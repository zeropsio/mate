/**
 * A picture traced on the Mate, as the drawing that takes the picture's place in a screen: the
 * tracer's own document becomes an inline `<svg>` that scales with its box and keeps the picture's
 * classes, name and words.
 */

/** What of the picture element the drawing keeps. */
export interface PictureMarks {
  readonly className: string;
  readonly label: string;
  readonly name: string | null;
  /** The size the picture stood at with no class sizing it: its own width and height. */
  readonly size: { readonly width: number; readonly height: number } | null;
}

const escape = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

/** The traced drawing's own size, from the tracer's `width` and `height`; null when it has none. */
export function tracedSize(svg: string): { width: number; height: number } | null {
  const open = /<svg\b[^>]*>/u.exec(svg)?.[0];
  const width = Number(/\swidth="([\d.]+)"/u.exec(open ?? "")?.[1]);
  const height = Number(/\sheight="([\d.]+)"/u.exec(open ?? "")?.[1]);
  return width > 0 && height > 0 ? { width, height } : null;
}

/** How many shapes the traced drawing holds. */
export const shapeCount = (svg: string) => svg.match(/<path\b/gu)?.length ?? 0;

/**
 * The traced document as one inline element: its size becomes a view box, so it fills the
 * picture's box the way the picture did (cut to it, never stretched); null when it is no drawing.
 */
export function inlineDrawing(svg: string, marks: PictureMarks): string | null {
  const size = tracedSize(svg);
  const start = svg.search(/<svg\b/u);
  const end = svg.lastIndexOf("</svg>");
  if (size === null || start < 0 || end < start) return null;
  const inside = svg.slice(svg.indexOf(">", start) + 1, end).trim();
  const attributes = [
    `xmlns="http://www.w3.org/2000/svg"`,
    `viewBox="0 0 ${size.width} ${size.height}"`,
    `preserveAspectRatio="xMidYMid slice"`,
    // As large as the picture was: without a size an inline drawing fills its parent's width.
    ...(marks.size === null
      ? []
      : [`width="${String(marks.size.width)}"`, `height="${String(marks.size.height)}"`]),
    ...(marks.className ? [`class="${escape(marks.className)}"`] : []),
    ...(marks.name ? [`data-name="${escape(marks.name)}"`] : []),
    `role="img"`,
    `aria-label="${escape(marks.label)}"`,
  ];
  return `<svg ${attributes.join(" ")}>${inside}</svg>`;
}
