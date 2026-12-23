/**
 * Code that draws, kept as files of a design: a shader (`shaders/aurora.glsl`) paints an element's
 * ground, a script (`scripts/bars.js`) draws what an element holds. Both name their inputs in
 * `@input` lines, and an element gives its values as its own `data-` attributes:
 *
 * ```html
 * <section data-shader="shaders/aurora.glsl" data-speed="0.6" data-tint="var(--color-brand)">…</section>
 * <div data-script="scripts/bars.js" data-values="3, 5, 8"></div>
 * ```
 *
 * The page's paint runtime (`runtime.ts`) draws them in the element's shadow root, so the file's own
 * elements stay exactly as written.
 */

/** The attribute that gives an element a shader as its ground. */
export const SHADER_ATTRIBUTE = "data-shader";
/** The attribute that has a script draw an element's content. */
export const SCRIPT_ATTRIBUTE = "data-script";
/** Film grain over an element's ground: its strength, 0 to 1. */
export const GRAIN_ATTRIBUTE = "data-grain";
/** How a composed page carries a code file's text: `<script type="…" data-file="shaders/x.glsl">`. */
export const CODE_SCRIPT_TYPE = "text/x-mate-code";

export const SHADERS_FOLDER = "shaders/";
export const SCRIPTS_FOLDER = "scripts/";

export type CodeKind = "shader" | "script";

export const codeKindOf = (file: string): CodeKind | null =>
  file.startsWith(SHADERS_FOLDER) && /\.(glsl|frag)$/iu.test(file)
    ? "shader"
    : file.startsWith(SCRIPTS_FOLDER) && /\.js$/iu.test(file)
      ? "script"
      : null;

export type CodeInputKind = "number" | "color" | "text" | "choice";

export interface CodeInput {
  /** As the code names it (`glowSize`); the element's attribute is `data-glow-size`. */
  readonly name: string;
  readonly kind: CodeInputKind;
  /** As written: `0.6`, `#7c5cff`, `var(--color-brand)`, `3, 5, 8`. */
  readonly fallback: string;
  /** A number's range; null when the line gives none. */
  readonly range: readonly [min: number, max: number] | null;
  /** A choice's values, the first the default; empty for other kinds. */
  readonly choices: ReadonlyArray<string>;
  /** Words after the value, for the inspector's label: `@input speed number 0.6 0..2 How fast`. */
  readonly label: string | null;
}

export interface CodeHead {
  /** `@name`, or the file's own name. */
  readonly name: string;
  /** `@feel`: how it feels, the gallery's group (`calm`, `bold`, `organic`…). */
  readonly feel: string | null;
  readonly inputs: ReadonlyArray<CodeInput>;
}

const NAME = /^[a-z][a-zA-Z0-9]*$/u;
const RANGE = /^(-?\d*\.?\d+)\.\.(-?\d*\.?\d+)$/u;

/** Splits off one word, or a `var(…)` / `rgb(…)` with its spaces, from the start of `text`. */
const takeValue = (text: string): readonly [value: string, rest: string] => {
  const trimmed = text.trimStart();
  const call = /^[a-z-]+\(/iu.exec(trimmed);
  if (call !== null) {
    let depth = 0;
    for (let index = 0; index < trimmed.length; index += 1) {
      const char = trimmed[index];
      if (char === "(") depth += 1;
      if (char === ")") depth -= 1;
      if (depth === 0 && char === ")") {
        return [trimmed.slice(0, index + 1), trimmed.slice(index + 1)];
      }
    }
    return [trimmed, ""];
  }
  const quoted = /^"([^"]*)"(.*)$/su.exec(trimmed);
  if (quoted !== null) return [quoted[1] ?? "", quoted[2] ?? ""];
  const space = trimmed.search(/\s/u);
  return space < 0 ? [trimmed, ""] : [trimmed.slice(0, space), trimmed.slice(space)];
};

/**
 * What a code file says about itself in its comment lines: `@name`, `@feel` and each `@input`.
 * `@input <name> <number|color|text|choice> <default> [min..max | a|b|c] [label…]`. A line it cannot
 * read is left out, so a typo hides one input, never the file.
 */
export function readCodeHead(file: string, text: string): CodeHead {
  let name: string | null = null;
  let feel: string | null = null;
  const inputs: CodeInput[] = [];
  for (const line of text.split("\n")) {
    const match = /^\s*(?:\/\/|\*|\/\*)\s*@(name|feel|input)\s+(.*?)\s*(?:\*\/)?\s*$/u.exec(line);
    if (match === null) continue;
    const [, key, rest = ""] = match;
    if (key === "name") name = rest;
    else if (key === "feel") feel = rest.toLowerCase();
    else {
      const [inputName = "", afterName = ""] = /^(\S+)\s+(.*)$/su.exec(rest)?.slice(1) ?? [];
      const [kind = "", afterKind = ""] = /^(\S+)\s*(.*)$/su.exec(afterName)?.slice(1) ?? [];
      if (!NAME.test(inputName) || !["number", "color", "text", "choice"].includes(kind)) continue;
      const [fallback, afterValue] = takeValue(afterKind);
      const [extra, afterExtra] = takeValue(afterValue);
      const range = kind === "number" ? RANGE.exec(extra) : null;
      const choices =
        kind === "choice" ? fallback.split("|").filter((choice) => choice !== "") : [];
      const usedExtra = range !== null;
      const label = (usedExtra ? afterExtra : afterValue).trim();
      if (kind === "choice" && choices.length === 0) continue;
      inputs.push({
        name: inputName,
        kind: kind as CodeInputKind,
        fallback: kind === "choice" ? (choices[0] ?? "") : fallback,
        range: range === null ? null : [Number(range[1]), Number(range[2])],
        choices,
        label: label === "" ? null : label,
      });
    }
  }
  const base = file.slice(file.lastIndexOf("/") + 1).replace(/\.[^.]+$/u, "");
  return {
    name: name ?? base.replaceAll(/[-_]+/gu, " ").replace(/^./u, (first) => first.toUpperCase()),
    feel,
    inputs,
  };
}

/** The attribute an input's value stands in: `glowSize` → `data-glow-size`. */
export const inputAttribute = (name: string): string =>
  `data-${name.replaceAll(/[A-Z]/gu, (upper) => `-${upper.toLowerCase()}`)}`;

/** The code files an element names, in a file's text: every `data-shader` and `data-script`. */
export function codeFilesIn(html: string): ReadonlyArray<string> {
  const files = new Set<string>();
  for (const match of html.matchAll(/\bdata-(?:shader|script)\s*=\s*(["'])([^"']+)\1/gu)) {
    files.add((match[2] ?? "").trim());
  }
  return [...files].filter((file) => file !== "");
}
