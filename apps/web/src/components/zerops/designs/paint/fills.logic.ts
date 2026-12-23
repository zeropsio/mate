/**
 * An element's fills as a designer sees them: a stack of layers, top first, each a colour, a
 * gradient, a mesh, a picture or something CSS says that has no control here, with its blend.
 * Read from the element's `background-*` values and written back as them, so the file stays CSS
 * any browser draws with no runtime: a mesh is a run of colour points (`radial-gradient` layers
 * that fade to transparent), a colour above other layers a gradient of one colour.
 */
import type { Point } from "@t3tools/shared/design/model";

import { colorFormatOf, formatColor, parseColor } from "~/components/ui/color.logic";

import { readGradient, splitTopLevel, writeGradient, type Gradient } from "../inspector/css.logic";

/** Fill covers the box; Crop draws it `zoom` times the box's width, placed by `position`. */
export type PictureFit = "cover" | "contain" | "stretch" | "tile" | "crop";

/** One point of a mesh: where it stands (percent of the element), its colour, how far it reaches. */
export interface MeshPoint extends Point {
  readonly color: string;
  /** Percent of the element's diagonal at which it has faded out. */
  readonly reach: number;
}

export type Fill =
  | { readonly kind: "solid"; readonly color: string }
  /** `at` is a radial or angular gradient's centre, in percent. */
  | { readonly kind: "gradient"; readonly gradient: Gradient; readonly at: Point }
  | { readonly kind: "mesh"; readonly points: ReadonlyArray<MeshPoint> }
  | {
      readonly kind: "picture";
      readonly file: string;
      readonly fit: PictureFit;
      /** Percent: where the picture sits (`50% 50%` centres it). */
      readonly position: Point;
      /** A tiled picture's width in px. */
      readonly tile: number;
      /** A cropped picture's width as a share of its box's: 1.5 draws it half again as wide. */
      readonly zoom: number;
    }
  /** A layer CSS draws that no control here reads: it is kept exactly as written. */
  | { readonly kind: "other"; readonly css: string };

export interface FillLayer {
  readonly fill: Fill;
  /** `normal`, `multiply`, … */
  readonly blend: string;
}

/** What an element's backgrounds say, as the frame measures them. */
export interface BackgroundValues {
  readonly image: string;
  readonly size: string;
  readonly position: string;
  readonly repeat: string;
  readonly blend: string;
}

const CENTRE: Point = { x: 50, y: 50 };
const TRANSPARENT = /^(transparent|#0000|#00000000|rgba\([^)]*,\s*0\)|rgb\([^)]*\/\s*0%?\))$/u;

/** The n-th value of a comma list, the list repeating as CSS repeats it. */
const nth = (list: ReadonlyArray<string>, index: number, fallback: string) =>
  list.length === 0 ? fallback : (list[index % list.length] ?? fallback);

const percentOf = (text: string | undefined, fallback: number): number => {
  if (text === undefined) return fallback;
  const keyword: Record<string, number> = { left: 0, top: 0, center: 50, right: 100, bottom: 100 };
  if (text in keyword) return keyword[text]!;
  const match = /^(-?[\d.]+)%$/u.exec(text);
  return match === null ? fallback : Number(match[1]);
};

/** `at 30% 70%` of a radial or conic gradient's head; the centre when it says none. */
const centreOf = (css: string): Point => {
  const head = splitTopLevel(/\((.*)\)$/su.exec(css)?.[1] ?? "", ",")[0] ?? "";
  const at = /\bat\s+(\S+)(?:\s+(\S+))?/u.exec(head);
  if (at === null) return CENTRE;
  return { x: percentOf(at[1], 50), y: percentOf(at[2] ?? "center", 50) };
};

const isMeshPoint = (gradient: Gradient, css: string) =>
  gradient.kind === "radial" &&
  /\bat\s/u.test(css) &&
  gradient.stops.length === 2 &&
  TRANSPARENT.test((gradient.stops[1]?.color ?? "").replace(/\s+/gu, " "));

const readLayer = (css: string): Fill => {
  const url = /^url\((['"]?)(.*)\1\)$/su.exec(css);
  if (url !== null) {
    return {
      kind: "picture",
      file: url[2] ?? "",
      fit: "cover",
      position: CENTRE,
      tile: 0,
      zoom: 1,
    };
  }
  if (css.startsWith("repeating-")) return { kind: "other", css };
  const gradient = readGradient(css);
  if (gradient === null) return { kind: "other", css };
  const [first, ...rest] = gradient.stops;
  if (gradient.kind === "linear" && first && rest.every((stop) => stop.color === first.color)) {
    return { kind: "solid", color: first.color };
  }
  return { kind: "gradient", gradient, at: centreOf(css) };
};

/**
 * An element's layers, top first; a run of two or more colour points reads as one mesh. A picture
 * takes its fit, place and tile from the size, position and repeat at its index.
 */
export function readFills(values: BackgroundValues): ReadonlyArray<FillLayer> {
  const image = values.image.trim();
  if (image === "" || image === "none") return [];
  const images = splitTopLevel(image, ",");
  const sizes = splitTopLevel(values.size, ",");
  const positions = splitTopLevel(values.position, ",");
  const repeats = splitTopLevel(values.repeat, ",");
  const blends = splitTopLevel(values.blend, ",");
  const layers: FillLayer[] = [];
  images.forEach((css, index) => {
    const blend = nth(blends, index, "normal");
    let fill = readLayer(css);
    if (fill.kind === "picture") {
      const size = nth(sizes, index, "auto");
      const repeat = nth(repeats, index, "repeat");
      const [x, y] = splitTopLevel(nth(positions, index, "0% 0%"), " ");
      const tile = Number.parseFloat(size);
      const crop = /^(\d*\.?\d+)%(?:\s+auto)?$/u.exec(size);
      fill = {
        ...fill,
        fit:
          size === "cover"
            ? "cover"
            : size === "contain"
              ? "contain"
              : size === "100% 100%"
                ? "stretch"
                : crop !== null && repeat.startsWith("no-repeat")
                  ? "crop"
                  : repeat.startsWith("no-repeat")
                    ? "cover"
                    : "tile",
        position: { x: percentOf(x, 50), y: percentOf(y ?? x, 50) },
        tile: Number.isFinite(tile) ? tile : 0,
        zoom: crop === null ? 1 : Number(crop[1]) / 100,
      };
    }
    if (fill.kind === "gradient" && isMeshPoint(fill.gradient, css)) {
      const point: MeshPoint = {
        ...fill.at,
        color: fill.gradient.stops[0]?.color ?? "#000",
        reach: fill.gradient.stops[1]?.at ?? 60,
      };
      const last = layers.at(-1);
      // A point joins the mesh just above it when it blends as that one does.
      if (last?.fill.kind === "mesh" && last.blend === blend) {
        layers[layers.length - 1] = {
          blend,
          fill: { kind: "mesh", points: [...last.fill.points, point] },
        };
        return;
      }
      fill = { kind: "mesh", points: [point] };
    }
    layers.push({ fill, blend });
  });
  // One point alone is a radial gradient.
  return layers.map((layer) =>
    layer.fill.kind === "mesh" && layer.fill.points.length === 1
      ? { ...layer, fill: pointAsGradient(layer.fill.points[0]!) }
      : layer,
  );
}

const pointAsGradient = (point: MeshPoint): Fill => ({
  kind: "gradient",
  at: { x: point.x, y: point.y },
  gradient: {
    kind: "radial",
    angle: 0,
    stops: [
      { color: point.color, at: 0 },
      { color: "transparent", at: point.reach },
    ],
  },
});

const round = (value: number) => Math.round(value * 10) / 10;
const at = (point: Point) => `at ${round(point.x)}% ${round(point.y)}%`;

/** One fill as the CSS layers it writes, each with its size, position and repeat. */
const writeFill = (
  fill: Fill,
): ReadonlyArray<{ image: string; size: string; position: string; repeat: string }> => {
  const plain = { size: "auto", position: "0% 0%", repeat: "repeat" };
  switch (fill.kind) {
    case "solid":
      return [{ image: `linear-gradient(${fill.color}, ${fill.color})`, ...plain }];
    case "gradient": {
      const css = writeGradient(fill.gradient);
      const centred =
        fill.gradient.kind === "linear" || (fill.at.x === 50 && fill.at.y === 50)
          ? css
          : fill.gradient.kind === "radial"
            ? css.replace("radial-gradient(circle, ", `radial-gradient(circle ${at(fill.at)}, `)
            : css.replace(
                /^conic-gradient\(from ([^,]+), /u,
                `conic-gradient(from $1 ${at(fill.at)}, `,
              );
      return [{ image: centred, ...plain }];
    }
    case "mesh":
      return fill.points.map((point) => ({
        image: `radial-gradient(${at(point)}, ${point.color} 0%, transparent ${round(point.reach)}%)`,
        ...plain,
      }));
    case "picture": {
      const image = `url(${fill.file})`;
      const position = `${round(fill.position.x)}% ${round(fill.position.y)}%`;
      switch (fill.fit) {
        case "cover":
        case "contain":
          return [{ image, size: fill.fit, position, repeat: "no-repeat" }];
        case "stretch":
          return [{ image, size: "100% 100%", position: "0% 0%", repeat: "no-repeat" }];
        case "crop":
          return [
            {
              image,
              size: `${round(Math.max(1, fill.zoom) * 100)}% auto`,
              position,
              repeat: "no-repeat",
            },
          ];
        case "tile":
          return [
            {
              image,
              size: fill.tile > 0 ? `${round(fill.tile)}px` : "auto",
              position,
              repeat: "repeat",
            },
          ];
      }
      break;
    }
    case "other":
      return [{ image: fill.css, ...plain }];
  }
  return [];
};

/**
 * The CSS that draws `layers`, top first: every `background-*` list written whole, and a list that
 * says only its default taken away, so the file keeps no noise.
 */
export function writeFills(layers: ReadonlyArray<FillLayer>): Record<string, string | null> {
  const parts = layers.flatMap((layer) =>
    writeFill(layer.fill).map((each) => ({ ...each, blend: layer.blend })),
  );
  if (parts.length === 0) {
    return {
      "background-image": null,
      "background-size": null,
      "background-position": null,
      "background-repeat": null,
      "background-blend-mode": null,
    };
  }
  const list = (key: "size" | "position" | "repeat" | "blend", plain: string) =>
    parts.every((part) => part[key] === plain) ? null : parts.map((part) => part[key]).join(", ");
  return {
    "background-image": parts.map((part) => part.image).join(", "),
    "background-size": list("size", "auto"),
    "background-position": list("position", "0% 0%"),
    "background-repeat": list("repeat", "repeat"),
    "background-blend-mode": list("blend", "normal"),
  };
}

/** A gradient's or a colour's opacity as one number: its most opaque stop. */
export function opacityOf(fill: Fill): number | null {
  const colours =
    fill.kind === "solid"
      ? [fill.color]
      : fill.kind === "gradient"
        ? fill.gradient.stops.map((stop) => stop.color)
        : fill.kind === "mesh"
          ? fill.points.map((point) => point.color)
          : null;
  if (colours === null) return null;
  const alphas = colours.map((color) => parseColor(color)?.a ?? 1);
  return Math.max(0, ...alphas);
}

const scaled = (color: string, factor: number, floor: number) => {
  const parsed = parseColor(color);
  if (parsed === null) return color;
  const a = parsed.a === 0 && floor > 0 ? floor : Math.min(1, parsed.a * factor);
  return formatColor({ ...parsed, a }, colorFormatOf(color));
};

/**
 * The fill at `opacity`: every colour's alpha scaled by the same factor, so the stops keep their
 * own transparency against each other. A fill gone fully transparent comes back even.
 */
export function withOpacity(fill: Fill, opacity: number): Fill {
  const now = opacityOf(fill);
  if (now === null) return fill;
  const factor = now === 0 ? 1 : opacity / now;
  const floor = now === 0 ? opacity : 0;
  switch (fill.kind) {
    case "solid":
      return { ...fill, color: scaled(fill.color, factor, floor) };
    case "gradient":
      return {
        ...fill,
        gradient: {
          ...fill.gradient,
          stops: fill.gradient.stops.map((stop) =>
            TRANSPARENT.test(stop.color)
              ? stop
              : { ...stop, color: scaled(stop.color, factor, floor) },
          ),
        },
      };
    case "mesh":
      return {
        ...fill,
        points: fill.points.map((point) => ({
          ...point,
          color: scaled(point.color, factor, floor),
        })),
      };
    default:
      return fill;
  }
}

/** A mesh a person starts from: four points in the corners, from the design's own colours. */
export function newMesh(colors: ReadonlyArray<string>): Fill {
  const pick = (index: number, fallback: string) => colors[index] ?? fallback;
  return {
    kind: "mesh",
    points: [
      { x: 15, y: 20, color: pick(0, "#ff7a59"), reach: 60 },
      { x: 85, y: 15, color: pick(1, "#ffd166"), reach: 55 },
      { x: 80, y: 85, color: pick(2, "#5b8cff"), reach: 60 },
      { x: 20, y: 80, color: pick(3, "#7b5cff"), reach: 55 },
    ],
  };
}

/** What a fill is called on its row. */
export function fillName(fill: Fill): string {
  switch (fill.kind) {
    case "solid":
      return "Colour";
    case "gradient":
      return fill.gradient.kind === "linear"
        ? "Linear"
        : fill.gradient.kind === "radial"
          ? "Radial"
          : "Angular";
    case "mesh":
      return "Mesh";
    case "picture":
      return fill.file.replace(/^.*\//u, "") || "Picture";
    case "other":
      return "CSS";
  }
}

/** What a fill draws as on a swatch: the layer itself, a picture by its colour-less mark. */
export function fillSwatch(fill: Fill): string {
  if (fill.kind === "picture")
    return "repeating-conic-gradient(#d4d4d8 0% 25%, #fafafa 0% 50%) 0 0 / 8px 8px";
  return writeFill(fill)
    .map((part) => part.image)
    .join(", ");
}
