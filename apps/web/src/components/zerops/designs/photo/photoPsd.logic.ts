/**
 * Photoshop files in and out, read and written by ag-psd (MIT). Opening gives the editor's layers
 * bottom to top and, in words a person reads, everything the editor leaves out or shows otherwise;
 * writing gives the file and, the same way, what it could not put in. What the editor cannot show
 * but leaves untouched (a text layer's words, a layer's effects) goes back into the file as it
 * came. Pure; it runs in the editor's worker.
 */
import {
  initializeCanvas,
  readPsd,
  writePsdUint8Array,
  type Layer as PsdLayer,
  type Psd,
} from "ag-psd";

import type { Adjustment, CurvePoint } from "./photoAdjust.logic.ts";

export interface OpenedLayer {
  readonly name: string;
  readonly visible: boolean;
  readonly opacity: number;
  /** The editor's blend name (CSS's). */
  readonly blend: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** Straight RGBA, 8 bits; none for an adjustment layer. */
  readonly pixels?: Uint8Array;
  /** A byte a layer pixel. */
  readonly mask?: Uint8Array;
  readonly adjust?: Adjustment;
  /**
   * A layer of light that works only on the layer below (Photoshop's clipping): its place is that
   * layer's, its mask in that layer's own pixels.
   */
  readonly clip?: true;
  /** What goes back into the file untouched: a text layer's words, effects. */
  readonly keep?: Keep;
}

/** What the editor carries back to Photoshop without using it. */
export interface Keep {
  readonly text?: PsdLayer["text"];
  readonly effects?: PsdLayer["effects"];
}

/** One kind of thing left out or shown otherwise, with the layers or groups it is on. */
export interface Note {
  /** The same kind is one note, however often a file is written. */
  readonly kind: string;
  readonly line: string;
  readonly names: ReadonlyArray<string>;
}

const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;
const layersCount = (n: number) => many(n, "layer", "layers");
const groupsCount = (n: number) => many(n, "group", "groups");

/** What one file meets: each kind said once, with a count and the names it is on, in the order met. */
function noteBook() {
  const kinds = new Map<string, { line: (n: number) => string; names: Array<string> }>();
  return {
    /** A kind for the whole file. */
    say(line: string) {
      if (!kinds.has(line)) kinds.set(line, { line: () => line, names: [] });
    },
    /** A kind met on `name`; `line` says it for however many. */
    on(kind: string, line: (n: number) => string, name: string) {
      const k = kinds.get(kind) ?? { line, names: [] };
      kinds.set(kind, k);
      k.names.push(name);
    },
    notes: (): Array<Note> =>
      [...kinds].map(([kind, k]) => ({ kind, line: k.line(k.names.length), names: k.names })),
  };
}

export interface Opened {
  readonly w: number;
  readonly h: number;
  /** Bottom to top. */
  readonly layers: ReadonlyArray<OpenedLayer>;
  /** What the editor leaves out or shows otherwise, a line a kind. */
  readonly notes: ReadonlyArray<Note>;
  /** Photoshop's own picture of the whole, when the file has one. */
  readonly composite?: Uint8Array;
}

/** Photoshop's blend names to the editor's; any other blends as normal (and is said). */
const BLENDS: Record<string, string> = {
  "pass through": "pass-through",
  normal: "normal",
  darken: "darken",
  multiply: "multiply",
  "color burn": "color-burn",
  "linear burn": "linear-burn",
  "darker color": "darker-color",
  lighten: "lighten",
  screen: "screen",
  "color dodge": "color-dodge",
  "linear dodge": "linear-dodge",
  "lighter color": "lighter-color",
  overlay: "overlay",
  "soft light": "soft-light",
  "hard light": "hard-light",
  "vivid light": "vivid-light",
  "linear light": "linear-light",
  "pin light": "pin-light",
  "hard mix": "hard-mix",
  difference: "difference",
  exclusion: "exclusion",
  subtract: "subtract",
  divide: "divide",
  hue: "hue",
  saturation: "saturation",
  color: "color",
  luminosity: "luminosity",
};
const PS_BLEND = Object.fromEntries(Object.entries(BLENDS).map(([ps, ours]) => [ours, ps]));

const ADJUSTMENT_NAMES: Record<string, string> = {
  "brightness/contrast": "Brightness/contrast",
  levels: "Levels",
  curves: "Curves",
  exposure: "Exposure",
  vibrance: "Vibrance",
  "hue/saturation": "Hue/saturation",
  "color balance": "Colour balance",
  "black & white": "Black & white",
  "photo filter": "Photo filter",
  "channel mixer": "Channel mixer",
  "color lookup": "Colour lookup",
  invert: "Invert",
  posterize: "Posterize",
  threshold: "Threshold",
  "gradient map": "Gradient map",
  "selective color": "Selective colour",
};

/** 8 bits from whatever the file holds: 16-bit by its top byte, 32-bit (linear) through sRGB. */
function eightBit(data: ArrayLike<number>, bits: number): Uint8Array {
  if (bits === 8) return Uint8Array.from(data);
  const out = new Uint8Array(data.length);
  if (bits === 16) for (let i = 0; i < out.length; i++) out[i] = data[i]! >> 8;
  else
    for (let i = 0; i < out.length; i++) {
      const v = Math.min(1, Math.max(0, data[i]!));
      // Alpha is linear already; colour channels go through sRGB's curve.
      out[i] = Math.round(
        255 * (i % 4 === 3 ? v : v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055),
      );
    }
  return out;
}

// Pixels as plain arrays: no canvas is drawn on (a worker has no document), and none is needed.
initializeCanvas(
  () => {
    throw new Error("A Photoshop file asked for a canvas");
  },
  (width, height) =>
    ({ width, height, data: new Uint8ClampedArray(width * height * 4) }) as ImageData,
);

export function openPsd(bytes: Uint8Array): Opened {
  let psd: Psd;
  try {
    psd = readPsd(bytes, { useImageData: true, skipThumbnail: true });
  } catch (error) {
    const mode = /Color mode not supported: (\w+)/u.exec(String(error))?.[1];
    const names: Record<string, string> = {
      lab: "Lab",
      multichannel: "Multichannel",
      duotone: "Duotone",
    };
    if (mode)
      throw new Error(`${names[mode] ?? mode} colour files cannot be opened`, { cause: error });
    throw error;
  }
  const bits = psd.bitsPerChannel ?? 8;
  const book = noteBook();
  const say = book.say;
  const on = book.on;
  if (bits === 16) say("16-bit colours brought down to 8-bit");
  if (bits === 32) say("32-bit colours brought down to 8-bit");
  if (psd.colorMode === 4) say("CMYK colours shown as RGB, roughly");
  if (psd.imageResources?.iccProfile) say("Its colour profile is not used");
  if (psd.artboards) say("Artboards shown as one picture");
  const layers: Array<OpenedLayer> = [];
  const walk = (
    list: ReadonlyArray<PsdLayer> | undefined,
    inherited: { visible: boolean; opacity: number },
  ) => {
    for (const l of list ?? []) {
      const name = l.name ?? "Layer";
      const visible = inherited.visible && !l.hidden;
      const opacity = inherited.opacity * (l.opacity ?? 1);
      if (l.children) {
        // Groups are not kept: their layers stand in the picture's one list.
        say(`Groups opened as one list of layers`);
        const blend = BLENDS[l.blendMode ?? "pass through"];
        // A group that is not pass through keeps what is inside it to itself in Photoshop.
        const inside = (l.children ?? []).some(
          (c) => c.adjustment || (c.blendMode && c.blendMode !== "normal"),
        );
        if (blend !== "pass-through" && (blend !== "normal" || inside))
          on(
            "group-pass",
            (n) =>
              `${groupsCount(n)} work as pass through here: what is in them reaches what is under them`,
            name,
          );
        if (l.mask?.imageData) on("group-mask", (n) => `Masks on ${groupsCount(n)} left out`, name);
        if (l.effects) on("group-effects", (n) => `Effects on ${groupsCount(n)} left out`, name);
        walk(l.children, { visible, opacity });
        continue;
      }
      // A layer of light may work only on the layer below it, when that one has pixels.
      const below = l.adjustment && l.clipping ? layers.findLast((o) => !o.clip) : undefined;
      const clipsOn = below?.pixels ? below : undefined;
      if (l.clipping && !clipsOn)
        on("clipping", (n) => `Clipping on ${layersCount(n)} left out`, name);
      if (l.vectorMask)
        on("vector-mask", (n) => `Vector masks on ${layersCount(n)} left out`, name);
      if (l.effects)
        on(
          "effects",
          (n) => `Effects on ${layersCount(n)} are kept for Photoshop, not shown here`,
          name,
        );
      if (l.placedLayer)
        on("smart", (n) => `${many(n, "smart object is", "smart objects are")} pixels here`, name);
      if (l.text)
        on(
          "text",
          (n) => `Text on ${layersCount(n)} is pixels here, its words kept for Photoshop`,
          name,
        );
      if (l.fillOpacity !== undefined && l.fillOpacity < 1)
        on("fill", (n) => `Fill of ${layersCount(n)} taken as opacity`, name);
      let blend = BLENDS[l.blendMode ?? "normal"];
      if (!blend || blend === "pass-through") {
        if (l.blendMode && l.blendMode !== "normal")
          on("blend", (n) => `${many(n, "layer blends", "layers blend")} as normal here`, name);
        blend = "normal";
      }
      const x = l.left ?? 0;
      const y = l.top ?? 0;
      const w = (l.right ?? 0) - x;
      const h = (l.bottom ?? 0) - y;
      const keep: Keep = {
        ...(l.text ? { text: l.text } : {}),
        ...(l.effects ? { effects: l.effects } : {}),
      };
      const base = {
        name,
        visible,
        opacity: opacity * (l.fillOpacity ?? 1),
        blend,
        ...(l.text || l.effects ? { keep } : {}),
      };
      if (l.adjustment) {
        const adjust = adjustmentOf(l.adjustment);
        if (!adjust) {
          on(
            "adjustment",
            (n) => `${many(n, "adjustment", "adjustments")} left out`,
            `${name} (${ADJUSTMENT_NAMES[l.adjustment.type] ?? l.adjustment.type})`,
          );
          continue;
        }
        const at = clipsOn ?? { x: 0, y: 0, w: psd.width, h: psd.height };
        const amask =
          l.mask && !l.mask.disabled ? maskOf(l.mask, at.x, at.y, at.w, at.h, bits) : undefined;
        layers.push({
          ...base,
          x: at.x,
          y: at.y,
          w: at.w,
          h: at.h,
          adjust: adjust.adjust,
          ...(clipsOn ? { clip: true as const } : {}),
          ...(amask ? { mask: amask } : {}),
        });
        continue;
      }
      if (l.vectorFill && !l.imageData)
        on("fill-layer", (n) => `${many(n, "fill layer", "fill layers")} left out`, name);
      if (!l.imageData || w <= 0 || h <= 0) continue;
      const mask = l.mask && !l.mask.disabled ? maskOf(l.mask, x, y, w, h, bits) : undefined;
      layers.push({
        ...base,
        x,
        y,
        w,
        h,
        pixels: eightBit(l.imageData.data, bits),
        ...(mask ? { mask } : {}),
      });
    }
  };
  walk(psd.children, { visible: true, opacity: 1 });
  const composite = psd.imageData ? eightBit(psd.imageData.data, bits) : undefined;
  if (layers.length === 0 && composite) {
    say("Opened flat: it has no layers");
    layers.push({
      name: "Background",
      visible: true,
      opacity: 1,
      blend: "normal",
      x: 0,
      y: 0,
      w: psd.width,
      h: psd.height,
      pixels: composite,
    });
  }
  return {
    w: psd.width,
    h: psd.height,
    layers,
    notes: book.notes(),
    ...(composite ? { composite } : {}),
  };
}

/** A layer mask the layer's size: the file's mask rectangle in it, its default colour round it. */
function maskOf(
  m: NonNullable<PsdLayer["mask"]>,
  x: number,
  y: number,
  w: number,
  h: number,
  bits: number,
): Uint8Array | undefined {
  if (!m.imageData) return undefined;
  const out = new Uint8Array(w * h).fill(m.defaultColor ?? 255);
  const mx = (m.left ?? 0) - x;
  const my = (m.top ?? 0) - y;
  const mw = m.imageData.width;
  const data = eightBit(m.imageData.data, bits);
  // The mask's own pixels are grey in RGBA's red.
  for (let yy = 0; yy < m.imageData.height; yy++) {
    const ty = yy + my;
    if (ty < 0 || ty >= h) continue;
    for (let xx = 0; xx < mw; xx++) {
      const tx = xx + mx;
      if (tx >= 0 && tx < w) out[ty * w + tx] = data[(yy * mw + xx) * 4]!;
    }
  }
  return out;
}

/** Curves and levels become the editor's, red, green and blue's own with them. */
function adjustmentOf(a: NonNullable<PsdLayer["adjustment"]>): { adjust: Adjustment } | null {
  if (a.type === "curves") {
    const points = (
      c: ReadonlyArray<{ input: number; output: number }> | undefined,
    ): Array<CurvePoint> =>
      c && c.length >= 2
        ? c.map((p) => [p.input / 255, p.output / 255] as const)
        : [
            [0, 0],
            [1, 1],
          ];
    return {
      adjust: {
        kind: "curves",
        points: points(a.channels?.[0]),
        channels: [1, 2, 3].map((i) => points(a.channels?.[i])),
      },
    };
  }
  if (a.type === "hue/saturation") {
    // Only the change for all colours is shown; a range of its own, or colouring, is left out.
    const own = [a.reds, a.yellows, a.greens, a.cyans, a.blues, a.magentas].some(
      (r) => r && (r.hue !== 0 || r.saturation !== 0 || r.lightness !== 0),
    );
    if (a.colorize || own) return null;
    return {
      adjust: {
        kind: "hue",
        hue: a.master?.hue ?? 0,
        saturation: (a.master?.saturation ?? 0) / 100,
        lightness: (a.master?.lightness ?? 0) / 100,
      },
    };
  }
  if (a.type === "levels") {
    const values = (c: LevelsChannel | undefined) => ({
      inBlack: (c?.shadowInput ?? 0) / 255,
      inWhite: (c?.highlightInput ?? 255) / 255,
      gamma: c?.midtoneInput ?? 1,
      outBlack: (c?.shadowOutput ?? 0) / 255,
      outWhite: (c?.highlightOutput ?? 255) / 255,
    });
    return {
      adjust: {
        kind: "levels",
        ...values(a.channels?.[0]),
        channels: [1, 2, 3].map((i) => values(a.channels?.[i])),
      },
    };
  }
  return null;
}

type LevelsChannel = {
  readonly shadowInput: number;
  readonly highlightInput: number;
  readonly shadowOutput: number;
  readonly highlightOutput: number;
  readonly midtoneInput: number;
};

export interface WriteLayer {
  readonly name: string;
  readonly visible: boolean;
  readonly opacity: number;
  readonly blend: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly pixels?: Uint8Array;
  readonly mask?: Uint8Array;
  readonly adjust?: Adjustment;
  /** It works only on the layer below (Photoshop's clipping). */
  readonly clip?: true;
  readonly keep?: Keep;
  /** Its pixels changed since it was opened: kept text no longer matches them. */
  readonly changed: boolean;
}

export function writePsd(
  w: number,
  h: number,
  layers: ReadonlyArray<WriteLayer>,
  composite: Uint8Array,
): { bytes: Uint8Array; notes: ReadonlyArray<Note> } {
  const book = noteBook();
  const children: Array<PsdLayer> = layers.map((l): PsdLayer => {
    const base: PsdLayer = {
      name: l.name,
      hidden: !l.visible,
      opacity: l.opacity,
      blendMode: (PS_BLEND[l.blend] ?? "normal") as NonNullable<PsdLayer["blendMode"]>,
      ...(l.clip ? { clipping: true } : {}),
      ...(l.keep?.effects ? { effects: l.keep.effects } : {}),
    };
    const mask = l.mask
      ? {
          mask: {
            left: l.x,
            top: l.y,
            right: l.x + l.w,
            bottom: l.y + l.h,
            defaultColor: 0,
            imageData: { width: l.w, height: l.h, data: greyToRgba(l.mask) },
          },
        }
      : {};
    if (l.adjust) {
      const point = ([input, output]: CurvePoint) => ({
        input: Math.round(input * 255),
        output: Math.round(output * 255),
      });
      return {
        ...base,
        ...mask,
        adjustment:
          l.adjust.kind === "curves"
            ? {
                type: "curves",
                channels: [l.adjust.points, ...(l.adjust.channels ?? [])].map((c) => c.map(point)),
              }
            : l.adjust.kind === "hue"
              ? {
                  type: "hue/saturation",
                  master: {
                    hue: Math.round(l.adjust.hue),
                    saturation: Math.round(l.adjust.saturation * 100),
                    lightness: Math.round(l.adjust.lightness * 100),
                  },
                }
              : {
                  type: "levels",
                  channels: [l.adjust, ...(l.adjust.channels ?? [])].map((c) => ({
                    shadowInput: Math.round(c.inBlack * 255),
                    highlightInput: Math.round(c.inWhite * 255),
                    midtoneInput: c.gamma,
                    shadowOutput: Math.round(c.outBlack * 255),
                    highlightOutput: Math.round(c.outWhite * 255),
                  })),
                },
      };
    }
    if (l.keep?.text) {
      if (l.changed)
        book.on(
          "text-painted",
          (n) => `Text on ${layersCount(n)} written as pixels: it was painted on`,
          l.name,
        );
    }
    return {
      ...base,
      left: l.x,
      top: l.y,
      ...(l.pixels
        ? {
            imageData: {
              width: l.w,
              height: l.h,
              data: new Uint8ClampedArray(l.pixels.buffer, l.pixels.byteOffset, l.pixels.length),
            },
          }
        : {}),
      ...(l.keep?.text && !l.changed ? { text: l.keep.text } : {}),
      ...mask,
    };
  });
  const psd: Psd = {
    width: w,
    height: h,
    children,
    imageData: {
      width: w,
      height: h,
      data: new Uint8ClampedArray(composite.buffer, composite.byteOffset, composite.length),
    },
  };
  return {
    bytes: writePsdUint8Array(psd, { generateThumbnail: false, noBackground: true }),
    notes: book.notes(),
  };
}

function greyToRgba(mask: Uint8Array): Uint8ClampedArray {
  const out = new Uint8ClampedArray(mask.length * 4);
  for (let i = 0; i < mask.length; i++) {
    out[i * 4] = mask[i]!;
    out[i * 4 + 1] = mask[i]!;
    out[i * 4 + 2] = mask[i]!;
    out[i * 4 + 3] = 255;
  }
  return out;
}
