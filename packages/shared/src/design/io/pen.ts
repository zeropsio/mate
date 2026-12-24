/**
 * A pen.dev file (`.pen`, JSON, as its public format page at docs.pen.dev describes it) as design
 * files: its frames on the canvas screens where they stand, grouped into pages as they stand
 * together (each group named by the words above it); its components (`reusable`) parts, a
 * `variants` node one part with a choice per axis; its instances (`ref`) the part's instances,
 * what an instance changes (`descendants`) `x-set`s; its variables and theme axes `theme.css`;
 * fills, strokes, shadows, blurs, words, shapes and icons as Tailwind classes and inline SVG; its
 * notes the canvas's own. Older files (2.21) put screens at the top, newer
 * ones in pages; both read.
 *
 * What it cannot carry is counted by what it was. Icons come from the one who asks (`icon`): the
 * web has their drawings, this module does not.
 */
import { glassStyle } from "../glass.ts";
import { BROUGHT_ATTRIBUTE } from "../compose.ts";
import { broughtClassesFor } from "./brought.ts";

type Json = { readonly [key: string]: unknown };
const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A pen.dev file as read: its JSON, checked only as far as an object with children. */
export function readPenFile(text: string): Json {
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    throw new Error("That pen.dev file is cut short or damaged, so it could not be read.");
  }
  if (!isObject(doc) || !Array.isArray(doc.children))
    throw new Error("That is not a pen.dev file.");
  return doc;
}

/** One screen the file holds, for the person to pick from when there are many. */
export interface PenScreen {
  readonly id: string;
  readonly name: string;
  readonly page: string | null;
  readonly width: number;
  readonly height: number;
}

export interface PenImport {
  readonly files: ReadonlyArray<{ readonly file: string; readonly text: string }>;
  /** Where each screen stood on pen.dev's canvas. */
  readonly places: Readonly<Record<string, { readonly x: number; readonly y: number }>>;
  /** The canvas's groups of screens, each named by the words above it; none when it is one. */
  readonly pages: ReadonlyArray<{ readonly name: string; readonly screens: ReadonlyArray<string> }>;
  /** Its notes, where they stood. */
  readonly notes: ReadonlyArray<{ readonly text: string; readonly x: number; readonly y: number }>;
  /** Each screen it holds and the file it is, in the canvas's order: what the person picks from. */
  readonly screens: ReadonlyArray<PenScreen & { readonly file: string }>;
  /** Layers it could not carry, by what they were. */
  readonly left: ReadonlyMap<string, { readonly many: string; readonly count: number }>;
}

/** An icon's drawing: an SVG whose shapes paint in `currentColor`; null when it has none. */
export type PenIcons = (library: string, name: string) => string | null;

const slug = (name: string) =>
  name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .slice(0, 48) || "screen";
const escapeText = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const escapeAttribute = (text: string) => escapeText(text).replaceAll('"', "&quot;");
const round = (value: number) => Math.round(value * 100) / 100;
const px = (value: number) => `${round(value)}px`;

/** The screens of a file, in the canvas's order, with the page each stands on. */
export function penScreens(doc: Json): ReadonlyArray<PenScreen> {
  return canvasOf(doc).screens.map((screen) => ({
    id: String(screen.node.id),
    name: String(screen.node.name ?? "Screen"),
    page: screen.page,
    width: screen.width,
    height: screen.height,
  }));
}

type Placed = {
  node: Json;
  page: string | null;
  width: number;
  height: number;
  x: number;
  y: number;
};

/**
 * What stands on the canvas: frames are screens, grouped into pages by how near they stand (a gap
 * of less than 240 px keeps two in one group), each group named by the words that stand just
 * above it; other words and notes stand on their own.
 */
function canvasOf(doc: Json) {
  const pages = (doc.children as ReadonlyArray<unknown>).filter(isObject);
  const tops: Array<{ node: Json; page: string | null }> = pages.some(
    (page) => page.type === "page",
  )
    ? pages.flatMap((page) =>
        (Array.isArray(page.children) ? page.children : []).filter(isObject).map((node) => ({
          node,
          page: typeof page.name === "string" ? page.name : null,
        })),
      )
    : pages.map((node) => ({ node, page: null }));
  const number = (value: unknown, fallback: number) =>
    typeof value === "number" ? value : fallback;
  const frames: Placed[] = tops
    .filter(({ node }) => node.type === "frame" && !node.reusable && node.enabled !== false)
    .map(({ node, page }) => ({
      node,
      page,
      x: number(node.x, 0),
      y: number(node.y, 0),
      width: number(node.width, 1280),
      height: number(node.height, 0),
    }));
  const labels = tops.filter(
    ({ node }) => node.type === "text" && typeof node.content === "string",
  );
  // The file's own pages, or the canvas's groups when it has none.
  if (tops.some(({ page }) => page !== null)) return { screens: frames, tops };
  const parent = frames.map((_, index) => index);
  const find = (index: number): number =>
    parent[index] === index ? index : (parent[index] = find(parent[index]!));
  const GAP = 240;
  frames.forEach((a, i) =>
    frames.forEach((b, j) => {
      if (j <= i) return;
      const apart = Math.max(
        b.x - (a.x + a.width),
        a.x - (b.x + b.width),
        b.y - (a.y + (a.height || 900)),
        a.y - (b.y + (b.height || 900)),
      );
      if (apart < GAP) parent[find(j)] = find(i);
    }),
  );
  const groups = new Map<number, Placed[]>();
  frames.forEach((frame, index) =>
    groups.set(find(index), [...(groups.get(find(index)) ?? []), frame]),
  );
  if (groups.size > 1) {
    let unnamed = 0;
    for (const group of groups.values()) {
      const left = Math.min(...group.map((each) => each.x));
      const right = Math.max(...group.map((each) => each.x + each.width));
      const top = Math.min(...group.map((each) => each.y));
      const label = labels
        .map(({ node }) => ({ node, x: number(node.x, 0), y: number(node.y, 0) }))
        .filter(
          (each) => each.y < top && top - each.y < 600 && each.x >= left - 200 && each.x <= right,
        )
        .sort((a, b) => b.y - a.y)[0];
      // Unlabelled, a group is called by what its screens' names share (`desktop · thread`,
      // `desktop · settings`: desktop), or by its first screen.
      const firsts = group.map((each) =>
        String(each.node.name ?? "")
          .split(/\s+[·|/–—-]\s+|\//u)[0]!
          .trim(),
      );
      const shared = firsts.every((first) => first === firsts[0]) && firsts[0] ? firsts[0] : null;
      const name = label
        ? String(label.node.content).split("\n")[0]!.trim().slice(0, 60)
        : (shared ?? (String(group[0]!.node.name ?? "").trim() || `Page ${++unnamed}`)).slice(
            0,
            60,
          );
      for (const frame of group) frame.page = name;
    }
  }
  // In the canvas's reading order: by group as they first stand, then top to bottom, left to right.
  frames.sort((a, b) => (a.page === b.page ? a.y - b.y || a.x - b.x : 0));
  return { screens: frames, tops };
}

/**
 * The file as design files. `taken` says which files the design has; `pick`, the ids of the
 * screens to bring (all when absent); `icon`, each icon's drawing; `progress`, how far it is.
 */
export function penToDesign(
  doc: Json,
  options: {
    readonly taken: (file: string) => boolean;
    readonly icon: PenIcons;
    readonly pick?: ReadonlySet<string>;
    readonly progress?: (done: number, total: number) => void;
  },
): PenImport {
  const files: Array<{ file: string; text: string }> = [];
  const used = new Set<string>();
  const free = (stem: string, folder = "") => {
    for (let index = 1; ; index++) {
      const file = `${folder}${index === 1 ? stem : `${stem}-${index}`}.html`;
      if (!options.taken(file) && !used.has(file)) {
        used.add(file);
        return file;
      }
    }
  };
  const left = new Map<string, { many: string; count: number }>();
  const leave = (one: string, many: string) =>
    left.set(one, { many, count: (left.get(one)?.count ?? 0) + 1 });

  // ── Variables and theme axes ─────────────────────────────────────────────────────────────────
  const themes = isObject(doc.themes) ? doc.themes : {};
  /** An axis of the file's themes as the design names it: one with dark is the theme itself. */
  const axisName = (axis: string) => {
    const values = Array.isArray(themes[axis]) ? (themes[axis] as unknown[]).map(String) : [];
    return values.some((value) => /dark/iu.test(value)) ? "theme" : slug(axis);
  };
  const defaults = new Map<string, string>();
  for (const [axis, values] of Object.entries(themes)) {
    if (Array.isArray(values) && values.length > 0) defaults.set(axis, String(values[0]));
  }
  const variables = isObject(doc.variables) ? doc.variables : {};
  const kindOf = new Map<string, string>();
  const cssName = (name: string) => {
    const kind = kindOf.get(name);
    const own = slug(
      name
        .replace(/^(colou?rs?|color)[./]/iu, "")
        .replaceAll(".", "-")
        .replaceAll("/", "-"),
    );
    return kind === "color" ? `--color-${own}` : `--${own}`;
  };
  for (const [name, variable] of Object.entries(variables)) {
    if (isObject(variable)) kindOf.set(name, String(variable.type));
  }
  /** A value of the file (`#ff0000`, `$color.text`, 16) as CSS, by what it stands for. */
  const valueCss = (
    value: unknown,
    as: "color" | "length" | "number" | "string" | "percent",
  ): string | null => {
    if (typeof value === "string" && value.startsWith("$")) {
      const name = value.slice(1);
      if (!kindOf.has(name)) {
        leave("value from a file this one imports", "values from files this one imports");
        return null;
      }
      const variable = `var(${cssName(name)})`;
      if (kindOf.get(name) !== "number") return variable;
      return as === "length"
        ? `calc(${variable} * 1px)`
        : as === "percent"
          ? `calc(${variable} / 100)`
          : variable;
    }
    if (as === "color") return typeof value === "string" ? value : null;
    if (typeof value === "number") return as === "length" ? px(value) : String(round(value));
    return typeof value === "string" ? value : null;
  };
  const themeLines = new Map<string, string[]>();
  for (const [name, variable] of Object.entries(variables)) {
    if (!isObject(variable)) continue;
    const kind = String(variable.type);
    const write = (value: unknown) =>
      kind === "string"
        ? JSON.stringify(String(value))
        : kind === "boolean"
          ? value === true
            ? "1"
            : "0"
          : valueCss(value, kind === "color" ? "color" : "number");
    const entries = Array.isArray(variable.value)
      ? (variable.value as unknown[]).filter(isObject)
      : [{ value: variable.value }];
    for (const entry of entries) {
      const css = write(entry.value);
      if (css === null) continue;
      const theme = isObject(entry.theme) ? entry.theme : {};
      // An entry for the axes' first values is the base; any other a block of its choices.
      const own = Object.entries(theme).filter(([axis, value]) => defaults.get(axis) !== value);
      const block = own
        .map(([axis, value]) => `[data-${axisName(axis)}="${slug(String(value))}"]`)
        .join("");
      const lines = themeLines.get(block) ?? [];
      const line = `  ${cssName(name)}: ${css};`;
      // The last entry whose theme holds wins, as in the file.
      const at = lines.findIndex((each) => each.startsWith(`  ${cssName(name)}:`));
      if (at >= 0) lines[at] = line;
      else lines.push(line);
      themeLines.set(block, lines);
    }
  }
  /** A node's own theme (`{ mode: "dark" }`) as the data attributes the design chooses by. */
  const themeAttributes = (node: Json) =>
    isObject(node.theme)
      ? Object.entries(node.theme)
          .map(
            ([axis, value]) => ` data-${axisName(axis)}="${escapeAttribute(slug(String(value)))}"`,
          )
          .join("")
      : "";

  // ── Looks ────────────────────────────────────────────────────────────────────────────────────
  const families = new Map<string, Set<string>>();
  const classesOf = (css: ReadonlyArray<readonly [string, string]>) =>
    css
      .flatMap(([property, value]) =>
        property === "class"
          ? [value]
          : property === "font-size" && /^[\d.]+px$/u.test(value)
            ? [`text-[${value}]`]
            : broughtClassesFor(property, value),
      )
      .join(" ")
      // A class stands inside an attribute: a face named in quotes must not end it.
      .replaceAll('"', "&quot;");
  const fillsOf = (value: unknown): Json[] =>
    (Array.isArray(value) ? value : value === undefined ? [] : [value])
      .map((fill) => (typeof fill === "string" ? { type: "color", color: fill } : fill))
      .filter(isObject)
      .filter((fill) => fill.enabled !== false);
  /** A gradient fill as CSS: pen.dev's angle turns the other way from CSS's, 0° pointing up. */
  const gradientCss = (fill: Json): string | null => {
    const stops = (Array.isArray(fill.colors) ? fill.colors : [])
      .filter(isObject)
      .map((stop) => {
        const color = valueCss(stop.color, "color");
        const position = typeof stop.position === "number" ? `${round(stop.position * 100)}%` : "";
        return color ? `${color} ${position}`.trim() : null;
      })
      .filter((stop): stop is string => stop !== null);
    if (stops.length === 0) return null;
    const rotation = typeof fill.rotation === "number" ? fill.rotation : 0;
    if (fill.gradientType === "radial") return `radial-gradient(${stops.join(", ")})`;
    if (fill.gradientType === "angular")
      return `conic-gradient(from ${round(-rotation)}deg, ${stops.join(", ")})`;
    return `linear-gradient(${round((360 - rotation) % 360)}deg, ${stops.join(", ")})`;
  };
  /** A node's fills as a ground: colours, gradients; a picture by its own path cannot come. */
  const groundOf = (node: Json, css: Array<readonly [string, string]>) => {
    const layers: string[] = [];
    let color: string | null = null;
    for (const fill of fillsOf(node.fill).reverse()) {
      if (fill.type === "color") {
        const value = valueCss(fill.color, "color");
        if (value && layers.length === 0 && color === null) color = value;
        else if (value) layers.push(`linear-gradient(${value}, ${value})`);
      } else if (fill.type === "gradient") {
        const gradient = gradientCss(fill);
        if (gradient) layers.push(gradient);
      } else if (fill.type === "image")
        leave(
          "picture the file names by its own path",
          "pictures the file names by their own path",
        );
      else if (fill.type === "shader") leave("shader fill", "shader fills");
      else if (fill.type === "mesh_gradient") {
        // A mesh is its colours each glowing from its point, over the first: the nearest CSS has.
        // Each glow is gone a little past the next point, so every colour holds its own corner.
        const columns = Math.max(1, Number(fill.columns) || 2);
        const rows = Math.max(1, Number(fill.rows) || 2);
        const colours = (Array.isArray(fill.colors) ? fill.colors : []).map((each) =>
          valueCss(each, "color"),
        );
        const points = Array.isArray(fill.points) ? fill.points : [];
        const reach = Math.round(75 / Math.max(columns - 1, rows - 1, 1));
        // One point across an axis stands in its middle.
        const along = (at: number, count: number) => (count === 1 ? 0.5 : at / (count - 1));
        const glows = colours.flatMap((colour, index) => {
          if (colour === null) return [];
          const point = points[index];
          const at = Array.isArray(point)
            ? point
            : isObject(point) && Array.isArray(point.position)
              ? point.position
              : [along(index % columns, columns), along(Math.floor(index / columns), rows)];
          const [x, y] = at.map((value) => Math.round(Number(value) * 100));
          return [
            `radial-gradient(circle at ${String(x)}% ${String(y)}%, ${colour}, transparent ${String(reach)}%)`,
          ];
        });
        if (glows.length > 0) layers.push(...glows);
        if (color === null && colours[0]) color = colours[0];
      }
    }
    if (color) css.push(["background-color", color]);
    if (layers.length > 0) css.push(["background-image", layers.join(", ")]);
  };
  const strokeOf = (node: Json, css: Array<readonly [string, string]>) => {
    const stroke = fillsOf(node.stroke).at(-1);
    const color = stroke?.type === "color" ? valueCss(stroke.color, "color") : null;
    if (!color) return;
    const width = node.strokeWidth;
    if (isObject(width)) {
      for (const side of ["top", "right", "bottom", "left"] as const) {
        const value = valueCss(width[side] ?? 0, "length");
        if (value && value !== "0px") css.push([`border-${side}`, `${value} solid ${color}`]);
      }
      return;
    }
    const value = valueCss(width ?? 0, "length");
    if (!value || value === "0px") return;
    // A pen.dev stroke takes no room: an outline, inside, on or outside the edge as it is set.
    const offset =
      node.strokeAlignment === "outer"
        ? "0px"
        : node.strokeAlignment === "inner"
          ? `calc(${value} * -1)`
          : `calc(${value} * -0.5)`;
    css.push(
      ["outline-width", value],
      ["outline-style", Array.isArray(node.strokeDash) ? "dashed" : "solid"],
      ["outline-color", color],
      ["outline-offset", offset],
    );
  };
  const effectsOf = (node: Json, css: Array<readonly [string, string]>) => {
    const shadows: string[] = [];
    let glass: { readonly blur: number; readonly tint: unknown } | null = null;
    const effects = Array.isArray(node.effect) ? node.effect : node.effect ? [node.effect] : [];
    for (const effect of effects.filter(isObject).filter((each) => each.enabled !== false)) {
      if (effect.type === "shadow") {
        const offset = isObject(effect.offset) ? effect.offset : {};
        shadows.unshift(
          `${effect.shadowType === "inner" ? "inset " : ""}${valueCss(offset.x ?? 0, "length")} ${valueCss(offset.y ?? 0, "length")} ${valueCss(effect.blur ?? 0, "length")} ${valueCss(effect.color ?? "#000000", "color")}`,
        );
      } else if (effect.type === "blur")
        css.push([
          "filter",
          `blur(${px((typeof effect.radius === "number" ? effect.radius : 0) / 2)})`,
        ]);
      else if (effect.type === "background_blur")
        css.push([
          "backdrop-filter",
          `blur(${px((typeof effect.radius === "number" ? effect.radius : 0) / 2)})`,
        ]);
      else if (effect.type === "glass") {
        // pen.dev's glass is clear unless it says how much it blurs.
        glass = { blur: typeof effect.blur === "number" ? effect.blur : 0, tint: effect.tint };
      } else if (effect.type === "shader") leave("shader effect", "shader effects");
    }
    // The design's own glass (`glassStyle`), tinted as pen.dev says, its edge over its shadows.
    if (glass !== null) {
      if (typeof glass.tint === "string") css.push(["background-color", glass.tint]);
      const look = glassStyle(glass.blur, {
        filled: css.some(([property]) => property === "background-color"),
        shadows: shadows.length > 0 ? shadows.join(", ") : null,
        hasInsetShadow: shadows.some((shadow) => shadow.startsWith("inset")),
        // Its own line, never its corners' rounding.
        stroked: css.some(
          ([property]) => /^(?:outline|border)/u.test(property) && !property.endsWith("radius"),
        ),
      });
      for (const [property, value] of Object.entries(look)) {
        if (property === "box-shadow") shadows.splice(0, shadows.length, value);
        else css.push([property, value]);
      }
    }
    if (shadows.length > 0) css.push(["box-shadow", shadows.join(", ")]);
  };
  const cornersOf = (node: Json, css: Array<readonly [string, string]>) => {
    const radius = node.cornerRadius;
    if (Array.isArray(radius) && radius.length === 4) {
      const corners = ["top-left", "top-right", "bottom-right", "bottom-left"];
      radius.forEach((value, index) => {
        const length = valueCss(value, "length");
        if (length && length !== "0px") css.push([`border-${corners[index]}-radius`, length]);
      });
    } else if (radius !== undefined && radius !== 0) {
      const length = valueCss(radius, "length");
      if (length) css.push(["border-radius", length]);
    }
  };
  const WEIGHTS: Readonly<Record<string, string>> = { normal: "400", bold: "700" };

  // ── Components ───────────────────────────────────────────────────────────────────────────────
  /** Every node by its id; each component's part name; each node's component, for names in it. */
  const byId = new Map<string, Json>();
  const partNames = new Map<string, string>();
  const ownerOf = new Map<string, string>();
  const targets = new Set<string>();
  /** A variant of a `variants` node: the set's part and its choices, as an instance names them. */
  const variantOf = new Map<string, { set: string; choices: Json }>();
  const index = (node: Json, owner: string | null, set: string | null = null) => {
    if (typeof node.id === "string") byId.set(node.id, node);
    if (set !== null && isObject(node.reusable) && typeof node.id === "string") {
      variantOf.set(node.id, { set, choices: node.reusable });
      ownerOf.set(node.id, set);
      for (const child of Array.isArray(node.children) ? node.children : [])
        if (isObject(child)) index(child, set);
      return;
    }
    const own = node.reusable && typeof node.id === "string" ? node.id : owner;
    if (own && typeof node.id === "string") ownerOf.set(node.id, own);
    if (node.reusable && typeof node.id === "string" && !partNames.has(node.id)) {
      let name = slug(String(node.name ?? node.id));
      for (
        let count = 2;
        [...partNames.values()].includes(name) || options.taken(`parts/${name}.html`);
        count++
      )
        name = `${slug(String(node.name ?? node.id))}-${count}`;
      partNames.set(node.id, name);
    }
    const holds = node.type === "variants" && typeof node.id === "string" ? node.id : null;
    for (const child of Array.isArray(node.children) ? node.children : [])
      if (isObject(child)) index(child, own, holds);
  };
  const { screens: placed, tops } = canvasOf(doc);
  for (const { node } of tops) index(node, null);
  // A component's root is named too: what an instance sets on it is an x-set of the root.
  for (const id of partNames.keys()) targets.add(id);

  // Names an instance's changes give the layers they change, unique in each component.
  const collect = (node: Json) => {
    if (node.type === "ref" && isObject(node.descendants)) {
      for (const path of Object.keys(node.descendants))
        for (const id of path.split("/")) targets.add(id);
      for (const change of Object.values(node.descendants)) if (isObject(change)) collect(change);
    }
    for (const child of Array.isArray(node.children) ? node.children : [])
      if (isObject(child)) collect(child);
  };
  for (const { node } of tops) collect(node);
  const names = new Map<string, string>();
  const namesIn = new Map<string, Set<string>>();
  const nameOf = (node: Json): string | null => {
    const id = typeof node.id === "string" ? node.id : null;
    if (!id || !targets.has(id)) return null;
    const known = names.get(id);
    if (known) return known;
    const owner = ownerOf.get(id) ?? "";
    const taken = namesIn.get(owner) ?? new Set<string>();
    namesIn.set(owner, taken);
    const base = String(node.name ?? id).trim() || id;
    let name = base;
    for (let count = 2; taken.has(name); count++) name = `${base} ${count}`;
    taken.add(name);
    names.set(id, name);
    return name;
  };

  // ── Layers ───────────────────────────────────────────────────────────────────────────────────
  type Layout = "none" | "horizontal" | "vertical";
  const layoutOf = (node: Json): Layout =>
    node.layout === "none" || node.layout === "vertical" || node.layout === "horizontal"
      ? node.layout
      : node.type === "frame" || node.type === "variants"
        ? "horizontal"
        : "none";
  /** The look an element of an instance's change (`descendants`) adds over the component's. */
  const changeLook = (change: Json, target: Json | undefined): string => {
    const css: Array<readonly [string, string]> = [];
    if (change.fill !== undefined) {
      if (target?.type === "text" || target?.type === "icon") {
        const fill = fillsOf(change.fill).at(-1);
        const color = fill?.type === "color" ? valueCss(fill.color, "color") : null;
        if (color) css.push(["color", color]);
      } else groundOf(change, css);
    }
    if (change.stroke !== undefined) strokeOf(change, css);
    if (change.cornerRadius !== undefined) cornersOf(change, css);
    if (change.effect !== undefined) effectsOf(change, css);
    if (typeof change.opacity === "number") css.push(["opacity", String(change.opacity)]);
    if (change.fontSize !== undefined) {
      const size = valueCss(change.fontSize, "length");
      if (size) css.push(["font-size", size]);
    }
    if (change.fontWeight !== undefined)
      css.push(["font-weight", WEIGHTS[String(change.fontWeight)] ?? String(change.fontWeight)]);
    if (typeof change.width === "number") css.push(["width", px(change.width)]);
    if (typeof change.height === "number") css.push(["height", px(change.height)]);
    if (change.enabled === true) css.push(["class", "flex"]);
    return classesOf(css);
  };
  /** An instance's changes as x-sets, deeper ones held in the x-set of the instance they reach. */
  const setsOf = (ref: Json, indent: string): string[] => {
    if (!isObject(ref.descendants)) return [];
    type Change = { change: Json | null; deeper: Map<string, Change> };
    const root = new Map<string, Change>();
    for (const [path, change] of Object.entries(ref.descendants)) {
      if (!isObject(change)) continue;
      let level = root;
      path.split("/").forEach((id, at, all) => {
        const entry: Change = level.get(id) ?? { change: null, deeper: new Map<string, Change>() };
        level.set(id, entry);
        if (at === all.length - 1) entry.change = change;
        level = entry.deeper;
      });
    }
    const write = (level: Map<string, Change>, space: string): string[] =>
      [...level].flatMap(([id, entry]) => {
        const name = names.get(id);
        if (!name) {
          leave(
            "change to a layer its component does not have",
            "changes to layers their component does not have",
          );
          return [];
        }
        const target = byId.get(id);
        const change = entry.change ?? {};
        const deeper = write(entry.deeper, `${space}  `);
        // A new layer in its stead: the old one's box gives way to it (`contents`).
        if (typeof change.type === "string") {
          const drawn = layer(change, "none", `${space}  `, false);
          return [
            `${space}<x-set name="${escapeAttribute(name)}" class="contents">\n${drawn}\n${space}</x-set>`,
          ];
        }
        if (Array.isArray(change.children)) {
          const kids = change.children
            .filter(isObject)
            .map((child) =>
              layer(child, target ? layoutOf(target) : "horizontal", `${space}  `, false),
            )
            .filter(Boolean);
          return [
            `${space}<x-set name="${escapeAttribute(name)}">\n${kids.join("\n")}\n${space}</x-set>`,
          ];
        }
        const look = changeLook(change, target);
        const hidden = change.enabled === false ? " hidden" : "";
        const words =
          typeof change.content === "string"
            ? escapeText(change.content).replace(/\n/gu, "<br />")
            : null;
        if (!look && !hidden && words === null && deeper.length === 0) return [];
        const open = `${space}<x-set name="${escapeAttribute(name)}"${look ? ` class="${look}"` : ""}${hidden}>`;
        return [
          deeper.length > 0
            ? `${open}\n${deeper.join("\n")}\n${space}</x-set>`
            : `${open}${words ?? ""}</x-set>`,
        ];
      });
    return write(root, indent);
  };

  /** Drawing a component's own file now: its layers named, so instances can change them. */
  let inPart = false;
  /** Icons used, each one part. */
  const icons = new Map<string, string>();

  /**
   * One node as HTML, `parent` its parent's layout. `stacked`: a sibling of it is placed freely,
   * so it is positioned too and paints in the file's order (in CSS a placed element paints over
   * every unplaced one, whatever their order; in pen.dev the later one is on top).
   */
  const layer = (
    node: Json,
    parent: Layout,
    indent: string,
    root: boolean,
    stacked = false,
  ): string => {
    const type = String(node.type ?? "");
    if (node.enabled === false && !(inPart && typeof node.id === "string" && targets.has(node.id)))
      return "";
    const css: Array<readonly [string, string]> = [];
    if (node.enabled === false) css.push(["class", "hidden"]);
    // Its place.
    if (!root && (parent === "none" || node.layoutPosition === "absolute")) {
      css.push(
        ["position", "absolute"],
        ["left", px(typeof node.x === "number" ? node.x : 0)],
        ["top", px(typeof node.y === "number" ? node.y : 0)],
      );
    } else if (stacked) css.push(["position", "relative"]);
    // Its size: a number, the parent's room (`fill_container`), or its content's (`fit_content`).
    let fills = false;
    for (const [axis, property] of [
      ["width", "width"],
      ["height", "height"],
    ] as const) {
      const value = node[axis];
      if (typeof value === "number") css.push([property, px(value)]);
      else if (typeof value === "string" && value.startsWith("$")) {
        const length = valueCss(value, "length");
        if (length) css.push([property, length]);
      } else if (typeof value === "string" && value.startsWith("fill_container") && !root) {
        const main =
          (parent === "horizontal" && axis === "width") ||
          (parent === "vertical" && axis === "height");
        if (parent === "none") css.push([property, "100%"]);
        else if (main) {
          css.push(["flex", "1 1 0%"], [axis === "width" ? "min-width" : "min-height", "0px"]);
          fills = true;
        } else css.push(["align-self", "stretch"]);
      }
    }
    // A child in a layout keeps its size, as pen.dev never shrinks one.
    if (!root && parent !== "none" && node.layoutPosition !== "absolute" && !fills)
      css.push(["flex-shrink", "0"]);
    if (typeof node.opacity === "number" && node.opacity < 1)
      css.push(["opacity", String(round(node.opacity))]);
    else if (typeof node.opacity === "string") {
      const opacity = valueCss(node.opacity, "percent");
      if (opacity) css.push(["opacity", opacity]);
    }
    const turns: string[] = [];
    if (typeof node.rotation === "number" && node.rotation !== 0)
      turns.push(`rotate(${round(-node.rotation)}deg)`);
    if (node.flipX === true) turns.push("scaleX(-1)");
    if (node.flipY === true) turns.push("scaleY(-1)");
    if (turns.length > 0)
      css.push(["transform", turns.join(" ")], ["transform-origin", "top left"]);

    const name = inPart ? nameOf(node) : null;
    const named = name ? ` data-name="${escapeAttribute(name)}"` : "";
    const brought = root ? ` ${BROUGHT_ATTRIBUTE}` : "";
    const themed = themeAttributes(node);

    // A component standing where it is drawn is its own first instance.
    if (node.reusable && !root && typeof node.id === "string" && partNames.has(node.id)) {
      const part = partNames.get(node.id)!;
      return `${indent}<x-${part}${css.length > 0 ? ` class="${classesOf(css)}"` : ""}${named}${themed}></x-${part}>`;
    }
    if (type === "ref") {
      const pointed = typeof node.ref === "string" ? variantOf.get(node.ref) : undefined;
      const reference = pointed ? pointed.set : typeof node.ref === "string" ? node.ref : "";
      const component = byId.get(reference);
      const part = partNames.get(reference);
      if (!component || !part) {
        leave(
          "instance of a component the file does not hold",
          "instances of components the file does not hold",
        );
        return "";
      }
      const choices = isObject(node.variant) ? node.variant : pointed?.choices;
      const variant = isObject(choices)
        ? Object.entries(choices)
            .map(([axis, value]) => ` ${slug(axis)}="${escapeAttribute(slug(String(value)))}"`)
            .join("")
        : "";
      // What the instance sets on the component's own root (its fill, its corners): an x-set of
      // the root; its size and place stay its own classes.
      const rootChange = changeLook(node, component);
      const rootName = names.get(String(component.id)) ?? null;
      const sets = [
        ...(rootChange && rootName
          ? [`${indent}  <x-set name="${escapeAttribute(rootName)}" class="${rootChange}"></x-set>`]
          : []),
        ...setsOf(node, `${indent}  `),
      ];
      return `${indent}<x-${part}${css.length > 0 ? ` class="${classesOf(css)}"` : ""}${named}${themed}${variant}>${sets.length > 0 ? `\n${sets.join("\n")}\n${indent}` : ""}</x-${part}>`;
    }
    if (type === "text") {
      const family =
        typeof node.fontFamily === "string" && !node.fontFamily.startsWith("$")
          ? node.fontFamily
          : "Inter";
      const weight =
        WEIGHTS[String(node.fontWeight ?? "normal")] ?? String(node.fontWeight ?? "400");
      families.set(family, (families.get(family) ?? new Set()).add(weight));
      css.push(["font-family", /\s/u.test(family) ? `"${family}"` : family]);
      const size = valueCss(node.fontSize ?? 14, "length");
      if (size) css.push(["font-size", size]);
      css.push(["font-weight", weight]);
      if (node.fontStyle === "italic") css.push(["font-style", "italic"]);
      const lineHeight = typeof node.lineHeight === "number" ? node.lineHeight : 0;
      css.push(["line-height", lineHeight > 0 ? String(round(lineHeight)) : "normal"]);
      if (node.letterSpacing !== undefined && node.letterSpacing !== 0) {
        const spacing = valueCss(node.letterSpacing, "length");
        if (spacing) css.push(["letter-spacing", spacing]);
      }
      if (typeof node.textAlign === "string" && node.textAlign !== "left")
        css.push(["text-align", node.textAlign]);
      const lines: string[] = [];
      if (node.underline === true) lines.push("underline");
      if (node.strikethrough === true) lines.push("line-through");
      if (lines.length > 0) css.push(["text-decoration-line", lines.join(" ")]);
      // Auto: as wide as its longest line, breaking only where its words do.
      css.push([
        "white-space",
        node.textGrowth === "fixed-width" || node.textGrowth === "fixed-width-height"
          ? "pre-wrap"
          : "pre",
      ]);
      const fill = fillsOf(node.fill).at(-1);
      if (fill?.type === "color") {
        const color = valueCss(fill.color, "color");
        if (color) css.push(["color", color]);
      } else if (fill?.type === "gradient") {
        const gradient = gradientCss(fill);
        if (gradient)
          css.push(
            ["background-image", gradient],
            ["background-clip", "text"],
            ["color", "transparent"],
          );
      }
      const tag = typeof node.href === "string" ? "a" : "p";
      const href = typeof node.href === "string" ? ` href="${escapeAttribute(node.href)}"` : "";
      return `${indent}<${tag} class="${classesOf(css)}"${named}${href}${themed}${brought}>${escapeText(String(node.content ?? "")).replace(/\n/gu, "<br />")}</${tag}>`;
    }
    if (type === "icon") {
      const library = typeof node.library === "string" ? node.library : "Material Symbols Rounded";
      const icon = typeof node.icon === "string" ? node.icon : "";
      const fill = fillsOf(node.fill).at(-1);
      const color = fill?.type === "color" ? valueCss(fill.color, "color") : null;
      if (color) css.push(["color", color]);
      effectsOf(node, css);
      // Google's icon font draws its icons by name: a word in that face, its size the icon's.
      if (library.startsWith("Material Symbols")) {
        families.set(
          library,
          (families.get(library) ?? new Set()).add(
            String(typeof node.weight === "number" ? node.weight : 200),
          ),
        );
        const size = typeof node.width === "number" ? node.width : 24;
        css.push(
          ["font-family", `"${library}"`],
          ["font-size", px(size)],
          ["line-height", "1"],
          ["font-weight", String(typeof node.weight === "number" ? node.weight : 200)],
        );
        return `${indent}<span class="${classesOf(css)}"${named}>${escapeText(icon)}</span>`;
      }
      const key = `${library}/${icon}`;
      let part = icons.get(key);
      if (part === undefined) {
        const drawing = options.icon(library, icon);
        if (drawing === null) {
          leave(`${library} icon this cannot draw`, `${library} icons this cannot draw`);
          return `${indent}<div class="${classesOf(css)}"${named} data-missing="pen"></div>`;
        }
        part = free(slug(`icon ${icon}`), "parts/").slice("parts/".length, -".html".length);
        used.add(`parts/${part}.html`);
        icons.set(key, part);
        files.push({
          file: `parts/${part}.html`,
          text: `<template>\n  ${drawing.replace(/^<svg/u, `<svg class="size-full" ${BROUGHT_ATTRIBUTE}`)}\n</template>\n`,
        });
      }
      return `${indent}<x-${part} class="${classesOf(css)}"${named}></x-${part}>`;
    }
    if (type === "note" || type === "browser" || type === "script") {
      leave(`${type} inside a screen`, `${type}s inside a screen`);
      return "";
    }
    if (
      type === "path" ||
      type === "polygon" ||
      (type === "ellipse" && (node.innerRadius || node.sweepAngle !== undefined))
    ) {
      const fill = fillsOf(node.fill).at(-1);
      const stroke = fillsOf(node.stroke).at(-1);
      const paint = fill?.type === "color" ? valueCss(fill.color, "color") : null;
      const line = stroke?.type === "color" ? valueCss(stroke.color, "color") : null;
      const width = typeof node.width === "number" ? node.width : 0;
      const height = typeof node.height === "number" ? node.height : 0;
      let shape = "";
      let box = `0 0 ${round(width)} ${round(height)}`;
      if (type === "path") {
        if (typeof node.geometry !== "string" || node.geometry === "") return "";
        if (Array.isArray(node.viewBox) && node.viewBox.length === 4)
          box = node.viewBox.map((n) => round(Number(n))).join(" ");
        shape = `<path d="${escapeAttribute(node.geometry)}" fill-rule="${node.fillRule === "evenodd" ? "evenodd" : "nonzero"}"`;
      } else if (type === "polygon") {
        const count =
          typeof node.polygonCount === "number" ? Math.max(3, Math.round(node.polygonCount)) : 0;
        if (count === 0) return "";
        const points = Array.from({ length: count }, (_, at) => {
          const angle = -Math.PI / 2 + (at * 2 * Math.PI) / count;
          return `${round(width / 2 + (width / 2) * Math.cos(angle))},${round(height / 2 + (height / 2) * Math.sin(angle))}`;
        });
        shape = `<polygon points="${points.join(" ")}"`;
      } else {
        // A ring or an arc: drawn as its outline.
        const start = ((typeof node.startAngle === "number" ? node.startAngle : 0) * Math.PI) / 180;
        const sweep =
          ((typeof node.sweepAngle === "number" ? node.sweepAngle : 360) * Math.PI) / 180;
        const inner = typeof node.innerRadius === "number" ? node.innerRadius : 0;
        const rx = width / 2;
        const ry = height / 2;
        const at = (angle: number, scale: number) =>
          `${round(rx + rx * scale * Math.cos(angle))} ${round(ry - ry * scale * Math.sin(angle))}`;
        const large = Math.abs(sweep) > Math.PI ? 1 : 0;
        const sweepFlag = sweep > 0 ? 0 : 1;
        const end = start + Math.min(Math.abs(sweep), 2 * Math.PI - 0.0001) * Math.sign(sweep || 1);
        const outer = `M${at(start, 1)} A${round(rx)} ${round(ry)} 0 ${large} ${sweepFlag} ${at(end, 1)}`;
        const back =
          inner > 0
            ? ` L${at(end, inner)} A${round(rx * inner)} ${round(ry * inner)} 0 ${large} ${1 - sweepFlag} ${at(start, inner)} Z`
            : ` L${round(rx)} ${round(ry)} Z`;
        shape = `<path d="${outer}${back}"`;
      }
      const colour = (attribute: string, value: string | null) =>
        value === null
          ? ` ${attribute}="none"`
          : /^var\(--color-([\w-]+)\)$/u.test(value)
            ? ` class="${attribute}-${/^var\(--color-([\w-]+)\)$/u.exec(value)![1]}"`
            : ` ${attribute}="${escapeAttribute(value)}"`;
      const strokeWidth = typeof node.strokeWidth === "number" ? node.strokeWidth : 0;
      shape += `${colour("fill", paint)}${line && strokeWidth > 0 ? `${colour("stroke", line)} stroke-width="${round(strokeWidth)}" stroke-linecap="${String(node.strokeLinecap ?? "butt")}" stroke-linejoin="${String(node.strokeLinejoin ?? "miter")}" vector-effect="non-scaling-stroke"` : ""} />`;
      effectsOf(node, css);
      return `${indent}<svg class="${classesOf(css)}" viewBox="${box}" preserveAspectRatio="none" overflow="visible"${named}>${shape}</svg>`;
    }
    // A box: a frame, its variants, a group, a rectangle or a plain ellipse.
    if (!["frame", "variants", "group", "rectangle", "ellipse"].includes(type)) {
      leave(`${type || "unknown"} layer`, `${type || "unknown"} layers`);
      return "";
    }
    // Half of each side: an ellipse on any box, where a full radius makes a wide one a pill.
    if (type === "ellipse") css.push(["border-radius", "50%"]);
    else cornersOf(node, css);
    groundOf(node, css);
    strokeOf(node, css);
    effectsOf(node, css);
    if (node.clip === true) css.push(["overflow", "hidden"]);
    const layout = layoutOf(node);
    const children = (Array.isArray(node.children) ? node.children : []).filter(isObject);
    let kids = children;
    if (type === "group") {
      // A group's box is its children's bounds, placed at its own x and y.
      const boxes = children.map((child) => ({
        x: typeof child.x === "number" ? child.x : 0,
        y: typeof child.y === "number" ? child.y : 0,
        w: typeof child.width === "number" ? child.width : 0,
        h: typeof child.height === "number" ? child.height : 0,
      }));
      if (boxes.length > 0) {
        const minX = Math.min(...boxes.map((each) => each.x));
        const minY = Math.min(...boxes.map((each) => each.y));
        css.push(
          ["width", px(Math.max(...boxes.map((each) => each.x + each.w)) - minX)],
          ["height", px(Math.max(...boxes.map((each) => each.y + each.h)) - minY)],
        );
        const at = css.findIndex(([property]) => property === "left");
        if (at >= 0) {
          css[at] = ["left", px((typeof node.x === "number" ? node.x : 0) + minX)];
          css[css.findIndex(([property]) => property === "top")] = [
            "top",
            px((typeof node.y === "number" ? node.y : 0) + minY),
          ];
        }
        kids = children.map((child) => ({
          ...child,
          x: (typeof child.x === "number" ? child.x : 0) - minX,
          y: (typeof child.y === "number" ? child.y : 0) - minY,
        }));
      }
    }
    if (layout !== "none") {
      css.push(["display", "flex"], ["flex-direction", layout === "horizontal" ? "row" : "column"]);
      if (node.gap !== undefined && node.gap !== 0) {
        const gap = valueCss(node.gap, "length");
        if (gap) css.push(["gap", gap]);
      }
      const padding = node.padding;
      const sides = Array.isArray(padding)
        ? padding.length === 2
          ? [padding[0], padding[1], padding[0], padding[1]]
          : padding
        : padding !== undefined
          ? [padding, padding, padding, padding]
          : [];
      if (sides.length === 4 && sides.some((side) => side !== 0)) {
        const lengths = sides.map((side) => valueCss(side, "length") ?? "0px");
        css.push(["padding", lengths.join(" ")]);
      }
      const justify: Record<string, string> = {
        center: "center",
        end: "flex-end",
        space_between: "space-between",
        space_around: "space-around",
      };
      if (typeof node.justifyContent === "string" && justify[node.justifyContent])
        css.push(["justify-content", justify[node.justifyContent]!]);
      const align: Record<string, string> = { center: "center", end: "flex-end" };
      css.push(["align-items", align[String(node.alignItems)] ?? "flex-start"]);
    }
    if (
      kids.some((child) => layout === "none" || child.layoutPosition === "absolute") &&
      !css.some(([property]) => property === "position")
    )
      css.push(["position", "relative"]);
    const placedFreely =
      layout !== "none" && kids.some((child) => child.layoutPosition === "absolute");
    const drawn = kids
      .map((child) => layer(child, layout, `${indent}  `, false, placedFreely))
      .filter(Boolean);
    const tag = root && !inPart ? "body" : "div";
    const classes = classesOf(css);
    const open = `${indent}<${tag}${classes ? ` class="${classes}"` : ""}${named}${themed}${brought}>`;
    return drawn.length === 0
      ? `${open}</${tag}>`
      : `${open}\n${drawn.join("\n")}\n${indent}</${tag}>`;
  };

  // Parts: each component once; a set of variants one part whose root holds each axis's choice.
  for (const [id, part] of partNames) {
    const node = byId.get(id)!;
    inPart = true;
    if (node.type === "variants" && isObject(node.reusable)) {
      const axes = Object.entries(node.reusable as Json).filter(([, values]) =>
        Array.isArray(values),
      );
      const props = axes
        .map(
          ([axis, values]) =>
            ` ${slug(axis)}="${(values as unknown[]).map((value) => slug(String(value))).join(" | ")}"`,
        )
        .join("");
      const data = axes.map(([axis]) => ` data-${slug(axis)}="{${slug(axis)}}"`).join("");
      const variants = (Array.isArray(node.children) ? node.children : [])
        .filter(isObject)
        .filter((child) => isObject(child.reusable));
      const shown = variants.map((variant) => {
        const choice = Object.entries(variant.reusable as Json)
          .map(([axis, value]) => `[data-${slug(axis)}=${slug(String(value))}]`)
          .join("");
        const html = layer({ ...variant, reusable: false, x: 0, y: 0 }, "none", "    ", true);
        return html.replace(
          /^(\s*)<div class="/u,
          `$1<div class="hidden in-[${choice}]:${layoutOf(variant) === "none" ? "block" : "flex"} `,
        );
      });
      files.push({
        file: `parts/${part}.html`,
        text: `<template${props}>\n  <div class="contents"${data} ${BROUGHT_ATTRIBUTE}>\n${shown.join("\n")}\n  </div>\n</template>\n`,
      });
    } else {
      files.push({
        file: `parts/${part}.html`,
        text: `<template>\n${layer({ ...node, x: 0, y: 0 }, "none", "  ", true)}\n</template>\n`,
      });
    }
    inPart = false;
  }

  // Screens, in the canvas's order, each where it stood.
  const chosen = placed.filter(
    (screen) => options.pick === undefined || options.pick.has(String(screen.node.id)),
  );
  const places: Record<string, { x: number; y: number }> = {};
  const written: Array<PenScreen & { file: string }> = [];
  const pages = new Map<string, string[]>();
  chosen.forEach((screen, done) => {
    const title = String(screen.node.name ?? "Screen");
    const file = free(slug(title));
    const fixed = typeof screen.node.height === "number";
    const body = layer({ ...screen.node, x: 0, y: 0 }, "none", "", true);
    files.push({
      file,
      text: `<!doctype html>\n<title>${escapeText(title)}</title>\n<meta name="viewport" content="width=${Math.round(screen.width)}${fixed ? `, height=${Math.round(screen.height)}` : ""}" />\n${body}\n`,
    });
    places[file] = { x: Math.round(screen.x), y: Math.round(screen.y) };
    written.push({
      id: String(screen.node.id),
      name: title,
      page: screen.page,
      width: screen.width,
      height: screen.height,
      file,
    });
    if (screen.page !== null) pages.set(screen.page, [...(pages.get(screen.page) ?? []), file]);
    options.progress?.(done + 1, chosen.length);
  });

  // The canvas's own: its notes where they stood; any other loose layer is counted.
  const notes: Array<{ text: string; x: number; y: number }> = [];
  for (const { node } of tops) {
    const x = typeof node.x === "number" ? node.x : 0;
    const y = typeof node.y === "number" ? node.y : 0;
    if (node.type === "note" && typeof node.content === "string")
      notes.push({ text: node.content, x, y });
    // A live page of pen.dev's is any address; the design's live pages are its app's own.
    else if (node.type !== "frame" && node.type !== "text" && !node.reusable)
      leave(
        `${String(node.type)} standing on the canvas`,
        `${String(node.type)}s standing on the canvas`,
      );
  }

  // The theme: its variables, each axis's other choices, the faces its words use.
  const imports = [...families]
    .filter(
      ([family]) =>
        !/^(SF Pro|SF Mono|New York|Helvetica|Arial|Times|Georgia|system-ui)/iu.test(family),
    )
    .map(([family, weights]) =>
      family.startsWith("Material Symbols")
        ? `@import url("https://fonts.googleapis.com/css2?family=${family.replaceAll(" ", "+")}:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&display=swap");`
        : `@import url("https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replaceAll("%20", "+")}:wght@${[
            ...weights,
          ]
            .map(Number)
            .filter(Number.isFinite)
            .sort((a, b) => a - b)
            .join(";")}&display=swap");`,
    );
  const base = themeLines.get("") ?? [];
  const blocks = [...themeLines].filter(([block]) => block !== "");
  if (base.length > 0 || blocks.length > 0 || imports.length > 0) {
    files.push({
      file: "theme.css",
      text:
        [
          ...imports,
          ...(base.length > 0 ? [`@theme {\n${base.join("\n")}\n}`] : []),
          ...blocks.map(([block, lines]) => `${block} {\n${lines.join("\n")}\n}`),
        ].join("\n\n") + "\n",
    });
  }
  return {
    files,
    places,
    pages: pages.size > 1 ? [...pages].map(([name, screens]) => ({ name, screens })) : [],
    notes,
    screens: written,
    left,
  };
}
