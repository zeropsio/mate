/**
 * Variables as people keep them elsewhere, in and out: CSS custom properties (`:root { --brand: … }`,
 * a `.dark` or `[data-theme]` block), a Tailwind theme (v4's `@theme` or a v3 config's `theme`), or
 * a design tokens file in the W3C community group's form (`{ "color": { "brand": { "$value": … } } }`).
 * Pasted ones land in `theme.css` under Tailwind's names, so every screen can use them at once.
 */
import type { DesignToken, TokenKind } from "@t3tools/shared/design/model";
import { aliasOf, readAppTokens, setToken } from "@t3tools/shared/design/tokens";

import type { FileChange } from "../designSession";

export type VariablesFormat = "css" | "tailwind" | "tokens";

/** A variable as it comes in: its name in `theme.css`, its base value and one per theme. */
export interface ComingVariable {
  readonly name: string;
  readonly value: string;
  readonly themes: Readonly<Record<string, string>>;
}

/** Tailwind's namespaces: a name in one is used as it is. */
const NAMESPACED =
  /^--(?:color|font|text|font-weight|tracking|leading|breakpoint|container|spacing|radius|shadow|inset-shadow|drop-shadow|blur|perspective|aspect|ease|animate)-/u;

const slug = (words: string) =>
  words
    .replace(/([a-z0-9])([A-Z])/gu, "$1-$2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "");

/**
 * A variable's name in `theme.css`: one in a Tailwind namespace as it is, any other put in the one
 * its kind belongs to (`--brand: #e9644a` → `--color-brand`, `--card-radius: 12px` → `--radius-card`).
 */
export function themeNameOf(name: string, kind: TokenKind): string {
  if (NAMESPACED.test(name)) return name;
  const bare = name.replace(/^--/u, "");
  const without = (word: string) =>
    bare.replace(new RegExp(`(?:^|-)${word}(?:-|$)`, "u"), "-").replace(/^-+|-+$/gu, "") || word;
  if (kind === "color") return `--color-${without("color")}`;
  if (kind === "font") return `--font-${without("font")}`;
  if (/weight/u.test(bare)) return `--font-weight-${without("weight")}`;
  if (kind === "length") {
    if (/radius|round|corner/u.test(bare)) return `--radius-${without("radius")}`;
    if (/shadow/u.test(bare)) return `--shadow-${without("shadow")}`;
    return `--spacing-${without("space")}`;
  }
  return name;
}

// ── In ─────────────────────────────────────────────────────────────────────────────────────────

/** What was pasted, read in whichever of the three forms it is; null when it is none of them. */
export function readVariables(
  pasted: string,
): { readonly format: VariablesFormat; readonly variables: ReadonlyArray<ComingVariable> } | null {
  const text = pasted.trim();
  if (text === "") return null;
  const json = parseObject(text);
  if (json !== null) {
    const tokens = fromTokensFile(json);
    if (tokens.length > 0) return { format: "tokens", variables: tokens };
    const config = fromTailwindConfig(json);
    if (config.length > 0) return { format: "tailwind", variables: config };
    return null;
  }
  const read = readAppTokens(text).tokens;
  if (read.length === 0) return null;
  // An alias follows its target's new name: `--action: var(--brand)` → `var(--color-brand)`.
  // An alias is of its target's kind already, so its name goes where its target's went.
  const names = new Map(read.map((token) => [token.name, themeNameOf(token.name, token.kind)]));
  const renamed = (value: string) =>
    value.replace(/var\(\s*(--[\w-]+)/gu, (whole, name: string) =>
      names.has(name) ? `var(${names.get(name)!}` : whole,
    );
  return {
    format: /@theme\b/u.test(text) ? "tailwind" : "css",
    variables: read.map((token) => ({
      name: names.get(token.name)!,
      value: renamed(token.value),
      themes: Object.fromEntries(
        Object.entries(token.themes).map(([theme, value]) => [theme, renamed(value)]),
      ),
    })),
  };
}

/** JSON, or a JavaScript object as a config writes it (unquoted keys, single quotes, trailing commas). */
function parseObject(text: string): Record<string, unknown> | null {
  if (!/^[\s\S]*?\{/u.test(text) || /^[@:.[]/u.test(text) || text.startsWith("--")) return null;
  const tryParse = (body: string) => {
    try {
      const parsed: unknown = JSON.parse(body);
      return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  };
  const plain = tryParse(text);
  if (plain !== null) return plain;
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  const body = text
    .slice(start, end + 1)
    .replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//gu, "")
    .replace(/'((?:[^'\\]|\\.)*)'/gu, (_whole, inner: string) => JSON.stringify(inner))
    .replace(/([{,]\s*)([A-Za-z_$][\w$-]*)\s*:/gu, '$1"$2":')
    .replace(/,(\s*[}\]])/gu, "$1");
  return tryParse(body);
}

/** Tokens' `$type`s and the Tailwind namespace each lands in. */
const TYPE_NAMESPACES: Readonly<Record<string, string>> = {
  color: "color",
  dimension: "spacing",
  fontFamily: "font",
  fontWeight: "font-weight",
  number: "",
  duration: "",
  shadow: "shadow",
};

/** A group's name that says the namespace better than its type (`radius`, `font-size`). */
const GROUP_NAMESPACES: ReadonlyArray<readonly [RegExp, string]> = [
  [/^(?:radius|radii|border-?radius|corner)/iu, "radius"],
  [/^(?:font-?size|text|type-?scale)/iu, "text"],
  [/^(?:spacing|space|size|sizes|gap)/iu, "spacing"],
  [/^(?:shadow|elevation)/iu, "shadow"],
  [/^(?:font-?weight|weight)/iu, "font-weight"],
  [/^(?:font|font-?family|typeface)/iu, "font"],
  [/^(?:colou?r|colors|palette)/iu, "color"],
];

const GENERIC_FAMILY =
  /^(?:serif|sans-serif|monospace|cursive|fantasy|system-ui|math|emoji|fangsong|ui-[a-z-]+)$/u;

/** A token's value as CSS: a reference as a variable, a dimension object as a length, a stack joined. */
const cssOf = (value: unknown, names: ReadonlyMap<string, string>): string | null => {
  if (typeof value === "string") {
    const reference = /^\{([^}]+)\}$/u.exec(value.trim());
    if (reference !== null) {
      const name = names.get(reference[1]!);
      return name === undefined ? null : `var(${name})`;
    }
    return value;
  }
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) {
    // A font stack: each family quoted, as CSS writes a name, the generic ones bare.
    return value
      .filter((each): each is string => typeof each === "string")
      .map((each) => (GENERIC_FAMILY.test(each) || /^["']/u.test(each) ? each : `"${each}"`))
      .join(", ");
  }
  if (typeof value === "object" && value !== null) {
    const { value: amount, unit } = value as { value?: unknown; unit?: unknown };
    if (typeof amount === "number" && typeof unit === "string") return `${amount}${unit}`;
  }
  return null;
};

/** The W3C draft's tokens: nested groups, `$value`, `$type` inherited from a group, `{a.b}` references. */
function fromTokensFile(json: Record<string, unknown>): ReadonlyArray<ComingVariable> {
  const found: Array<{ path: string; type: string | null; value: unknown; modes: unknown }> = [];
  const walk = (
    group: Record<string, unknown>,
    path: ReadonlyArray<string>,
    type: string | null,
  ) => {
    const own = typeof group.$type === "string" ? group.$type : type;
    if ("$value" in group) {
      const extensions = group.$extensions as Record<string, unknown> | undefined;
      found.push({
        path: path.join("."),
        type: own,
        value: group.$value,
        modes: extensions?.modes,
      });
      return;
    }
    for (const [key, child] of Object.entries(group)) {
      if (key.startsWith("$") || typeof child !== "object" || child === null) continue;
      walk(child as Record<string, unknown>, [...path, key], own);
    }
  };
  walk(json, [], null);
  const nameOf = (path: string, type: string | null): string => {
    const parts = path.split(".");
    const head = parts[0] ?? "";
    const fromGroup = GROUP_NAMESPACES.find(([pattern]) => pattern.test(head))?.[1];
    const space = fromGroup ?? (type === null ? undefined : TYPE_NAMESPACES[type]);
    const rest = fromGroup === undefined ? parts : parts.slice(1);
    const words = slug(rest.join("-")) || slug(head);
    return space === undefined || space === "" ? `--${words}` : `--${space}-${words}`;
  };
  const names = new Map(found.map((token) => [token.path, nameOf(token.path, token.type)]));
  return found.flatMap((token) => {
    const value = cssOf(token.value, names);
    if (value === null) return [];
    const themes =
      typeof token.modes === "object" && token.modes !== null
        ? Object.fromEntries(
            Object.entries(token.modes as Record<string, unknown>).flatMap(([mode, each]) => {
              const css = cssOf(each, names);
              return css === null ? [] : [[slug(mode), css] as const];
            }),
          )
        : {};
    return [{ name: names.get(token.path)!, value, themes }];
  });
}

/** A Tailwind v3 config's `theme` (or `theme.extend`) keys and the v4 namespace each becomes. */
const CONFIG_NAMESPACES: Readonly<Record<string, string>> = {
  colors: "color",
  spacing: "spacing",
  borderRadius: "radius",
  fontFamily: "font",
  fontSize: "text",
  fontWeight: "font-weight",
  boxShadow: "shadow",
  letterSpacing: "tracking",
  lineHeight: "leading",
};

function fromTailwindConfig(json: Record<string, unknown>): ReadonlyArray<ComingVariable> {
  const theme = (json.theme ?? json) as Record<string, unknown>;
  const scopes = [theme, (theme.extend ?? {}) as Record<string, unknown>];
  const out: ComingVariable[] = [];
  for (const scope of scopes) {
    for (const [key, space] of Object.entries(CONFIG_NAMESPACES)) {
      const group = scope[key];
      if (typeof group !== "object" || group === null) continue;
      const walk = (values: Record<string, unknown>, path: ReadonlyArray<string>) => {
        for (const [name, value] of Object.entries(values)) {
          const at = [...path, name];
          // A font size given with its line height: `['1rem', { lineHeight: '1.5rem' }]`.
          const css = Array.isArray(value) && key === "fontSize" ? value[0] : value;
          if (typeof css === "object" && css !== null && !Array.isArray(css)) {
            walk(css as Record<string, unknown>, at);
            continue;
          }
          const written = cssOf(css, new Map());
          if (written === null) continue;
          const words = slug(at.filter((part) => part !== "DEFAULT").join("-"));
          out.push({ name: `--${space}-${words || "default"}`, value: written, themes: {} });
        }
      };
      walk(group as Record<string, unknown>, []);
    }
  }
  return out;
}

/** The pasted variables written into `theme.css`: each base and theme value set, one change. */
export function importChange(variables: ReadonlyArray<ComingVariable>): FileChange {
  return {
    file: "theme.css",
    apply: (text) =>
      variables.reduce((out, each) => {
        let next = each.value === "" ? out : setToken(out, { ...each, theme: null });
        for (const [theme, value] of Object.entries(each.themes)) {
          next = setToken(next, { name: each.name, theme, value });
        }
        return next;
      }, text ?? ""),
    refused: "The design's variables could not be written.",
  };
}

// ── Out ────────────────────────────────────────────────────────────────────────────────────────

/** The design's variables in one of the three forms, for the person to paste elsewhere. */
export function writeVariables(
  tokens: ReadonlyArray<DesignToken>,
  themes: ReadonlyArray<string>,
  format: VariablesFormat,
): string {
  if (format === "tokens") return JSON.stringify(tokensFile(tokens), null, 2);
  const block = (selector: string, entries: ReadonlyArray<readonly [string, string]>) =>
    entries.length === 0
      ? ""
      : `${selector} {\n${entries.map(([name, value]) => `  ${name}: ${value};`).join("\n")}\n}\n`;
  const base = block(
    format === "tailwind" ? "@theme" : ":root",
    tokens.filter((token) => token.value !== "").map((token) => [token.name, token.value] as const),
  );
  const themed = themes.map((theme) =>
    block(
      `[data-theme="${theme}"]`,
      tokens.flatMap((token) => {
        const value = token.themes[theme];
        return value === undefined ? [] : [[token.name, value] as const];
      }),
    ),
  );
  return [base, ...themed].filter((each) => each !== "").join("\n");
}

/** Namespaces and the tokens' group and `$type` each is written under. */
const OUT_GROUPS: ReadonlyArray<readonly [string, string, string]> = [
  ["--color-", "color", "color"],
  ["--font-weight-", "font-weight", "fontWeight"],
  ["--font-", "font", "fontFamily"],
  ["--text-", "font-size", "dimension"],
  ["--radius-", "radius", "dimension"],
  ["--spacing-", "spacing", "dimension"],
  ["--shadow-", "shadow", "shadow"],
];

function tokensFile(tokens: ReadonlyArray<DesignToken>): Record<string, unknown> {
  const placeOf = (name: string): { group: string; key: string; type: string | null } => {
    const found = OUT_GROUPS.find(([prefix]) => name.startsWith(prefix));
    return found === undefined
      ? { group: "other", key: name.replace(/^--/u, ""), type: null }
      : { group: found[1], key: name.slice(found[0].length), type: found[2] };
  };
  const valueOf = (value: string, type: string | null): unknown => {
    const target = aliasOf(value);
    if (target !== null) {
      const place = placeOf(target);
      return `{${place.group}.${place.key}}`;
    }
    if (type === "fontFamily") {
      return value.split(",").map((each) => each.trim().replace(/^(["'])(.*)\1$/su, "$2"));
    }
    if (type === "fontWeight" && /^\d+$/u.test(value.trim())) return Number(value);
    return value.trim();
  };
  const out: Record<string, Record<string, unknown>> = {};
  for (const token of tokens) {
    const { group, key, type } = placeOf(token.name);
    const entry: Record<string, unknown> = {
      ...(type === null ? {} : { $type: type }),
      $value: valueOf(token.value || (Object.values(token.themes)[0] ?? ""), type),
    };
    // Themes have no form of their own in the draft: they ride as modes, read back the same way.
    if (Object.keys(token.themes).length > 0) {
      entry.$extensions = {
        modes: Object.fromEntries(
          Object.entries(token.themes).map(([theme, value]) => [theme, valueOf(value, type)]),
        ),
      };
    }
    (out[group] ??= {})[key] = entry;
  }
  return out;
}
