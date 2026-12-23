/**
 * Effects that work on what an element shows (a picture, a text, a whole frame), as SVG filters the
 * browser runs on the element's own drawing: no canvas, no copy of the page, the text still text.
 *
 * A file names them on the element, `data-effect="ripple halftone"`, each input as its own
 * attribute (`data-ripple-amount="18"`); compose writes the filters into the page and points the
 * element's `filter` at them, and so does the React export, so every export draws what the canvas
 * does. Motion is SMIL inside the filter, only where ten on a screen still draw at 60 fps (ripple,
 * colour split); a still export takes the moment it is drawn at.
 */
import type { DefaultTreeAdapterTypes } from "parse5";

import { type CodeInput, inputAttribute } from "./code.ts";

export const EFFECT_ATTRIBUTE = "data-effect";
/** On the `<svg>` that holds a page's effect filters: the runtime pauses their motion there. */
export const EFFECTS_HOLDER_ATTRIBUTE = "data-mate-effects";

export interface Effect {
  readonly id: string;
  readonly name: string;
  readonly inputs: ReadonlyArray<CodeInput>;
}

const number = (
  name: string,
  fallback: number,
  min: number,
  max: number,
  label: string,
): CodeInput => ({
  name,
  kind: "number",
  fallback: String(fallback),
  range: [min, max],
  choices: [],
  label,
});
const colour = (name: string, fallback: string, label: string): CodeInput => ({
  name,
  kind: "color",
  fallback,
  range: null,
  choices: [],
  label,
});

export const EFFECTS: ReadonlyArray<Effect> = [
  {
    id: "ripple",
    name: "Ripple",
    inputs: [
      number("rippleAmount", 16, 0, 80, "Strength"),
      number("rippleSize", 40, 6, 300, "Wave size"),
      number("rippleSpeed", 1, 0, 3, "Speed"),
    ],
  },
  {
    id: "halftone",
    name: "Halftone",
    inputs: [
      number("halftoneSize", 8, 3, 40, "Dot"),
      colour("halftoneInk", "var(--color-ink, #1b1b1b)", "Ink"),
      colour("halftonePaper", "var(--color-paper, #f3efe6)", "Paper"),
    ],
  },
  { id: "pixelate", name: "Pixelate", inputs: [number("pixelateSize", 10, 2, 80, "Block")] },
  {
    id: "split",
    name: "RGB split",
    inputs: [number("splitAmount", 4, 0, 30, "Split"), number("splitSpeed", 1, 0, 3, "Wobble")],
  },
  { id: "glow", name: "Glow", inputs: [number("glowAmount", 10, 0, 60, "Glow")] },
];

const byId = new Map(EFFECTS.map((effect) => [effect.id, effect]));

/** The effects an element names, known ones only, in its order. */
export const effectsOf = (named: string | null | undefined): ReadonlyArray<Effect> =>
  (named ?? "").split(/\s+/u).flatMap((id) => {
    const effect = byId.get(id);
    return effect ? [effect] : [];
  });

/** An effect's input as the element sets it, or its default. */
const valueOf = (
  attributes: (name: string) => string | null | undefined,
  input: CodeInput,
): string => attributes(inputAttribute(input.name))?.trim() || input.fallback;

const numberOf = (attributes: (name: string) => string | null | undefined, input: CodeInput) => {
  const value = Number.parseFloat(valueOf(attributes, input));
  const fallback = Number.parseFloat(input.fallback);
  const [min, max] = input.range ?? [-Infinity, Infinity];
  return Math.min(max, Math.max(min, Number.isFinite(value) ? value : fallback));
};

const round = (value: number) => Math.round(value * 1000) / 1000;
const css = (value: string) => value.replace(/[<>"]/gu, "");

/** A dot that fades from its centre, the halftone's screen; its alpha is the dot. */
const dotTile = (size: number) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><defs><radialGradient id="d"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><rect width="${size}" height="${size}" fill="url(#d)"/></svg>`)}`;

/** The filter primitives of one effect, with the element's own inputs. */
function primitives(effect: Effect, read: (name: string) => string | null | undefined): string {
  const [first, second, third] = effect.inputs;
  switch (effect.id) {
    case "ripple": {
      const amount = numberOf(read, first!);
      const frequency = round(1 / numberOf(read, second!));
      const speed = numberOf(read, third!);
      const moving =
        speed > 0
          ? `<animate attributeName="baseFrequency" dur="${round(8 / speed)}s" values="${frequency} ${round(frequency * 2)};${round(frequency * 1.3)} ${round(frequency * 1.7)};${frequency} ${round(frequency * 2)}" repeatCount="indefinite"/>`
          : "";
      return `<feTurbulence type="fractalNoise" baseFrequency="${frequency} ${round(frequency * 2)}" numOctaves="2" seed="4" result="wave">${moving}</feTurbulence><feDisplacementMap in="SourceGraphic" in2="wave" scale="${amount}" xChannelSelector="R" yChannelSelector="G"/>`;
    }
    case "halftone": {
      const size = Math.round(numberOf(read, first!));
      return `<feColorMatrix in="SourceGraphic" type="luminanceToAlpha" result="light"/><feImage href="${dotTile(size)}" x="0" y="0" width="${size}" height="${size}" result="dot"/><feTile in="dot" result="dots"/><feComposite in="dots" in2="light" operator="arithmetic" k2="1" k3="-1" result="ink"/><feComponentTransfer in="ink" result="mask"><feFuncA type="linear" slope="24" intercept="0"/></feComponentTransfer><feFlood style="flood-color:${css(valueOf(read, second!))}" result="inkColour"/><feComposite in="inkColour" in2="mask" operator="in" result="dotted"/><feFlood style="flood-color:${css(valueOf(read, third!))}" result="paper"/><feMerge result="printed"><feMergeNode in="paper"/><feMergeNode in="dotted"/></feMerge><feComposite in="printed" in2="SourceAlpha" operator="in"/>`;
    }
    case "pixelate": {
      const size = Math.round(numberOf(read, first!));
      const half = Math.max(1, Math.floor(size / 2));
      return `<feFlood x="${half}" y="${half}" width="1" height="1"/><feComposite width="${size}" height="${size}"/><feTile result="points"/><feComposite in="SourceGraphic" in2="points" operator="in"/><feMorphology operator="dilate" radius="${half}"/>`;
    }
    case "split": {
      const amount = numberOf(read, first!);
      const speed = numberOf(read, second!);
      const wobble = (sign: number) =>
        speed > 0
          ? `<animate attributeName="dx" dur="${round(2.4 / speed)}s" values="${round(sign * amount * 0.5)};${round(sign * amount * 1.4)};${round(sign * amount * 0.5)}" repeatCount="indefinite"/>`
          : "";
      return `<feColorMatrix in="SourceGraphic" values="1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0" result="red"/><feOffset in="red" dx="${round(amount)}" result="redMoved">${wobble(1)}</feOffset><feColorMatrix in="SourceGraphic" values="0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0" result="green"/><feColorMatrix in="SourceGraphic" values="0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0" result="blue"/><feOffset in="blue" dx="${round(-amount)}" result="blueMoved">${wobble(-1)}</feOffset><feComposite in="redMoved" in2="green" operator="arithmetic" k2="1" k3="1" result="redGreen"/><feComposite in="redGreen" in2="blueMoved" operator="arithmetic" k2="1" k3="1"/>`;
    }
    case "glow": {
      const amount = numberOf(read, first!);
      return `<feGaussianBlur in="SourceGraphic" stdDeviation="${round(amount)}" result="soft"/><feColorMatrix in="soft" values="1.5 0 0 0 0 0 1.5 0 0 0 0 0 1.5 0 0 0 0 0 1.3 0" result="lit"/><feMerge><feMergeNode in="lit"/><feMergeNode in="SourceGraphic"/></feMerge>`;
    }
    default:
      return "";
  }
}

/** How far past its box an effect draws, in % of the box: a ripple's push, a glow's spread. */
const reachOf = (effect: Effect) => (effect.id === "glow" || effect.id === "ripple" ? 30 : 4);

/**
 * The filters of an element that names effects, one per effect so each works on what the one
 * before it drew, with ids from `id`, and the CSS that points at them in order (the Tailwind
 * filter variables kept after them, so a blur class still draws); null for none.
 */
export function effectFilter(
  named: string | null | undefined,
  read: (name: string) => string | null | undefined,
  id: string,
): { readonly filters: ReadonlyArray<string>; readonly css: string } | null {
  const effects = effectsOf(named);
  if (effects.length === 0) return null;
  const filters = effects.map((effect) => {
    const reach = reachOf(effect);
    return `<filter id="${id}-${effect.id}" x="-${reach}%" y="-${reach}%" width="${100 + 2 * reach}%" height="${100 + 2 * reach}%" color-interpolation-filters="sRGB">${primitives(effect, read)}</filter>`;
  });
  return {
    filters,
    css: `${effects.map((effect) => `url(#${id}-${effect.id})`).join(" ")} var(--tw-blur,) var(--tw-brightness,) var(--tw-contrast,) var(--tw-grayscale,) var(--tw-hue-rotate,) var(--tw-invert,) var(--tw-saturate,) var(--tw-sepia,) var(--tw-drop-shadow,)`,
  };
}

/** The one hidden `<svg>` a page's effect filters stand in. */
export const effectsHolder = (filters: ReadonlyArray<string>): string =>
  filters.length === 0
    ? ""
    : `<svg ${EFFECTS_HOLDER_ATTRIBUTE}="" aria-hidden="true" width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden">${filters.join("")}</svg>`;

/**
 * Puts an element's effects on it: its filters into `filters` (the page holds them in one
 * `effectsHolder`), its `filter` pointing at them in its own style. Ids follow `filters`' length,
 * so one page's are unique.
 */
export function applyEffects(element: DefaultTreeAdapterTypes.Element, filters: string[]): void {
  const attribute = (name: string) =>
    element.attrs.find((candidate) => candidate.name === name)?.value ?? null;
  const effect = effectFilter(
    attribute(EFFECT_ATTRIBUTE),
    attribute,
    `mate-fx-${filters.length + 1}`,
  );
  if (effect === null) return;
  filters.push(...effect.filters);
  const style = element.attrs.find((candidate) => candidate.name === "style");
  const own = style?.value.trim().replace(/;?$/u, "") ?? "";
  const value = `${own === "" ? "" : `${own};`}filter:${effect.css}`;
  if (style) style.value = value;
  else element.attrs.push({ name: "style", value });
}
