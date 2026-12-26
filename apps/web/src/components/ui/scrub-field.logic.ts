/**
 * What a typed number means in a dense property field: a plain number, a sum (`100/3`, `8*2+4`),
 * a unit kept as written (`1.5rem`) or the field's own when none is typed, or a keyword the field
 * accepts (`auto`).
 */

/** A length as CSS writes it: `16px`, `1.5rem`, `50%`, `0.4` (no unit). */
export interface Length {
  readonly number: number;
  readonly unit: string;
}

const LENGTH = /^(-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?)([a-z%]*)$/iu;

export function readLength(text: string): Length | null {
  const match = LENGTH.exec(text.trim());
  if (match === null) return null;
  return { number: Number(match[1]), unit: (match[2] ?? "").toLowerCase() };
}

/** Two places at most, no trailing zeros: `33.33`, `16`, `0.5`. */
export function formatNumber(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? "0" : String(rounded);
}

export const formatLength = (length: Length): string =>
  `${formatNumber(length.number)}${length.unit}`;

/**
 * A value as the field shows it at rest: pixels bare and, like degrees and per cent, to one
 * decimal (`259.3`, `12°`); a ratio or an em keeps two (`1.05`, `0.98rem`), where the second is
 * the value. The caret in the field brings the exact value back.
 */
export function restLength(value: string): string {
  const length = readLength(value);
  if (length === null) return value;
  const coarse = length.unit === "px" || length.unit === "deg" || length.unit === "%";
  const places = coarse ? 10 : 100;
  const rounded = Math.round(length.number * places) / places;
  const number = Object.is(rounded, -0) ? "0" : String(rounded);
  const unit = length.unit === "px" ? "" : length.unit === "deg" ? "°" : length.unit;
  return `${number}${unit}`;
}

type Token =
  | { readonly kind: "number"; readonly value: number; readonly unit: string }
  | { readonly kind: "op"; readonly op: "+" | "-" | "*" | "/" | "(" | ")" };

function tokenize(text: string): Token[] | null {
  const tokens: Token[] = [];
  let rest = text.replace(/\s+/gu, "");
  while (rest !== "") {
    const op = rest[0];
    if (op === "+" || op === "-" || op === "*" || op === "/" || op === "(" || op === ")") {
      tokens.push({ kind: "op", op });
      rest = rest.slice(1);
      continue;
    }
    const match = /^(\d+\.?\d*|\.\d+)([a-z%]*)/iu.exec(rest);
    if (match === null) return null;
    tokens.push({ kind: "number", value: Number(match[1]), unit: (match[2] ?? "").toLowerCase() });
    rest = rest.slice(match[0].length);
  }
  return tokens;
}

/** A sum of numbers: `+ -` over `* /` over a signed number or a bracket. Null when it is not one. */
function evaluate(tokens: ReadonlyArray<Token>): { value: number; unit: string } | null {
  let at = 0;
  let unit = "";
  const peek = () => tokens[at];
  const primary = (): number | null => {
    const token = tokens[at++];
    if (token === undefined) return null;
    if (token.kind === "number") {
      if (token.unit !== "") {
        // One unit per sum: `10px + 2rem` has no answer here.
        if (unit !== "" && unit !== token.unit) return null;
        unit = token.unit;
      }
      return token.value;
    }
    if (token.op === "-") {
      const value = primary();
      return value === null ? null : -value;
    }
    if (token.op === "+") return primary();
    if (token.op === "(") {
      const value = sum();
      const close = tokens[at++];
      return close?.kind === "op" && close.op === ")" ? value : null;
    }
    return null;
  };
  const product = (): number | null => {
    let value = primary();
    for (let next = peek(); value !== null && next?.kind === "op"; next = peek()) {
      if (next.op !== "*" && next.op !== "/") break;
      at++;
      const right = primary();
      if (right === null) return null;
      value = next.op === "*" ? value * right : value / right;
    }
    return value;
  };
  const sum = (): number | null => {
    let value = product();
    for (let next = peek(); value !== null && next?.kind === "op"; next = peek()) {
      if (next.op !== "+" && next.op !== "-") break;
      at++;
      const right = product();
      if (right === null) return null;
      value = next.op === "+" ? value + right : value - right;
    }
    return value;
  };
  const value = sum();
  if (value === null || at !== tokens.length || !Number.isFinite(value)) return null;
  return { value, unit };
}

export interface FieldRules {
  /** The unit a bare number takes: `px`, `%`, `deg`, or `""` for none. */
  readonly unit: string;
  /** Words the field takes as they are: `auto`, `normal`. */
  readonly keywords?: ReadonlyArray<string>;
  readonly min?: number;
  readonly max?: number;
}

/**
 * What a typed text sets, or null when it means nothing the field takes. A sum is worked out
 * (`100/3`), and one that starts with `+`, `*` or `/` works on the value the field holds (`+8` on
 * 24 sets 32, `*2` doubles it), as a design tool's fields do.
 */
export function readTyped(text: string, rules: FieldRules, current?: string | null): string | null {
  const trimmed = text.trim().toLowerCase();
  if (trimmed === "") return null;
  if (rules.keywords?.includes(trimmed)) return trimmed;
  const held = current == null ? null : readLength(current);
  const relative = /^[+*/]/u.test(trimmed) && held !== null;
  const tokens = tokenize(
    relative
      ? `(${String(held.number)}${held.unit === rules.unit ? "" : held.unit})${trimmed}`
      : trimmed,
  );
  if (tokens === null || tokens.length === 0) return null;
  const result = evaluate(tokens);
  if (result === null) return null;
  const number = Math.min(rules.max ?? Infinity, Math.max(rules.min ?? -Infinity, result.value));
  return formatLength({ number, unit: result.unit === "" ? rules.unit : result.unit });
}

/**
 * The value an arrow or a scrub makes: `steps` steps on from the value shown, in its own unit.
 * A keyword or nothing starts from `from`, the number the field draws (`auto` → its measured width).
 */
export function stepped(
  value: string | null,
  steps: number,
  step: number,
  rules: FieldRules,
  from = 0,
): string {
  const length = value === null ? null : readLength(value);
  const unit = length === null ? rules.unit : length.unit;
  // A rem or an em moves by tenths: a whole one is 16 px. A number with no unit where lengths stand
  // is a ratio (a line height of 1.05): it moves by twentieths.
  const ratio = unit === "" && rules.unit !== "" && length !== null && length.number !== 0;
  const unitStep = ratio ? step / 20 : unit === "rem" || unit === "em" ? step / 10 : step;
  const number = (length?.number ?? from) + steps * unitStep;
  const bounded = Math.min(rules.max ?? Infinity, Math.max(rules.min ?? -Infinity, number));
  return formatLength({ number: bounded, unit });
}

/** Edits the page has not drawn yet: the value the last one set, and every value they went from. */
export interface HeldSteps {
  readonly to: string;
  readonly from: ReadonlySet<string | null>;
}

/**
 * Where an edit starts: the value shown, unless that is still one the edits before went from (the
 * page not drawn again yet), then what the last one set. Somebody else's value shown is where it
 * goes on from.
 */
const editStart = (value: string | null, held: HeldSteps | null): string | null =>
  held !== null && held.from.has(value) ? held.to : value;

/** The edits held after one more, from `value` shown, `start` to `to`. */
const heldOn = (
  held: HeldSteps | null,
  value: string | null,
  start: string | null,
  to: string,
): HeldSteps => ({
  to,
  from: new Set([...(held !== null && held.from.has(value) ? held.from : []), value, start]),
});

/** The edits held after a drag that set `to`: the drag's own, never an arrow's before it. */
export const heldByScrub = (value: string | null, from: string | null, to: string): HeldSteps =>
  heldOn(null, value, from, to);

/**
 * One arrow press: the presses held after it, and the value it sets. `edit` is null when the press
 * stops at a bound the field already holds. `value` is what the page draws, `draft` what is typed.
 */
export function arrowStep(
  field: {
    readonly value: string | null;
    readonly draft: string | null;
    readonly held: HeldSteps | null;
    readonly step: number;
    readonly from: number;
  },
  steps: number,
  rules: FieldRules,
): { readonly held: HeldSteps; readonly edit: string | null } {
  const { value, draft } = field;
  const start = editStart(value, field.held);
  const base = draft === null ? start : (readTyped(draft, rules, start) ?? start);
  const to = stepped(base, steps, field.step, rules, field.from);
  return { held: heldOn(field.held, value, base, to), edit: to === start ? null : to };
}

/**
 * What was typed, set: `edit` is null when the field already holds it or nothing was typed; the
 * whole is null when the text means nothing the field takes.
 */
export function typedEdit(
  field: { readonly value: string | null; readonly held: HeldSteps | null },
  text: string,
  rules: FieldRules,
): { readonly held: HeldSteps | null; readonly edit: string | null } | null {
  const { value, held } = field;
  if (text.trim() === "") return { held, edit: null };
  const start = editStart(value, held);
  const to = readTyped(text, rules, start);
  if (to === null) return null;
  return to === start ? { held, edit: null } : { held: heldOn(held, value, start, to), edit: to };
}
