/**
 * When a press of a prototype goes on, when an element of it shows, and what a played design
 * remembers from screen to screen: in the page's own HTML, over what the page itself holds.
 *
 * - `data-if="email"` on a press: it goes on only when the field named `email` is filled in (a
 *   box ticked, an option chosen, a button of that name pressed); `data-if="plan=pro"` only when
 *   it holds that value; `data-if-not` the opposite; `data-if="form"` only when the press's form
 *   is complete by its own rules (`required`, `type`, `pattern`).
 * - `data-else="cart-empty.html"` (a screen, or `back`): where it goes otherwise;
 *   `data-else-open="sign-in.html"`: the screen it opens over this one otherwise, where the
 *   element's `data-place` says and kept by its `data-keep`, as a press of its own would; none, it
 *   stays.
 * - `data-if` on an element that is no press: it shows only when the condition holds. The canvas
 *   always draws it; only a played page hides it.
 *
 * The names are HTML's own (`<input name>`, `<select name>`, `<button name value>`): what a form
 * would send. A played design remembers them as a page is left and a named button pressed, and
 * fills the fields of the same name on the next page (`<output name>` shows the value); never a
 * password, a file or a card's number. A page or browser that knows none of this goes on always.
 *
 * Play, the folder and a public link decide by the same code: the decisions here, each written
 * to stand alone, go into the played page as they are (`conditionsRuntime.ts`).
 */
import type { NodeId, ScreenEdit, ScreenNode, ScreenTree } from "../model.ts";

/** The attributes that say when a press goes on, beside the press's own. */
export const CONDITION_ATTRIBUTES = [
  "data-if",
  "data-if-not",
  "data-else",
  "data-else-open",
] as const;

/** The condition's name for the press's form being complete. */
export const FORM_CONDITION = "form";

/** What a played page remembers: each name's values, as a form would send them. */
export type PlayMemory = Readonly<Record<string, ReadonlyArray<string>>>;

export interface PlayCondition {
  readonly name: string;
  /** The value it holds; null: any (filled in, ticked, pressed). */
  readonly value: string | null;
  /** It holds when that is not so (`data-if-not`). */
  readonly not: boolean;
}

/** An element's condition by its attributes, null when it has none. `data-if` wins. */
export function readCondition(get: (name: string) => string | null): PlayCondition | null {
  const said = get("data-if");
  const written = (said ?? get("data-if-not"))?.trim();
  if (!written) return null;
  const at = written.indexOf("=");
  const name = (at === -1 ? written : written.slice(0, at)).trim();
  const value = at === -1 ? "" : written.slice(at + 1).trim();
  return name === "" ? null : { name, value: value === "" ? null : value, not: said === null };
}

export const conditionOf = (attributes: ReadonlyMap<string, string>): PlayCondition | null =>
  readCondition((name) => attributes.get(name) ?? null);

/** Whether a condition holds over its name's values now: any value, or the one it names. */
export function conditionHolds(condition: PlayCondition, values: ReadonlyArray<string>): boolean {
  const wanted = condition.value?.toLowerCase() ?? null;
  const met = values.some((value) =>
    wanted === null ? value.trim() !== "" : value.trim().toLowerCase() === wanted,
  );
  return met !== condition.not;
}

/**
 * The attributes of the press that happens: its own, without its condition, when it holds; else
 * a way to its otherwise (`data-else`), moving as it would, or the screen it opens over this one
 * (`data-else-open`), where the press says; null: it stays.
 */
export function pressTaken(
  attributes: Readonly<Record<string, string>>,
  met: boolean,
): Record<string, string> | null {
  const own: Record<string, string> = {};
  for (const [name, value] of Object.entries(attributes)) {
    if (name !== "data-if" && name !== "data-if-not" && !name.startsWith("data-else"))
      own[name] = value;
  }
  if (met) return own;
  const opens = attributes["data-else-open"]?.trim();
  const otherwise = attributes["data-else"]?.trim();
  if (!opens && !otherwise) return null;
  const taken: Record<string, string> = opens ? { "data-open": opens } : { "data-go": otherwise! };
  // It starts as the press does (`starts.ts`): one opened on hover closes as the pointer leaves.
  const carried = opens
    ? ["data-motion", "data-place", "data-keep", "data-on"]
    : ["data-motion", "data-on"];
  for (const name of carried) {
    const value = attributes[name];
    if (value !== undefined) taken[name] = value;
  }
  return taken;
}

/**
 * Where a press whose condition does not hold goes: it stays, goes back, to a screen, or opens
 * one over this one.
 */
export type PlayOtherwise =
  | { readonly kind: "stay" }
  | { readonly kind: "back" }
  | { readonly kind: "go"; readonly screen: string }
  | { readonly kind: "open"; readonly screen: string }
  /** A screen the design no longer has, gone to or opened over. */
  | { readonly kind: "gone"; readonly written: string; readonly over: boolean };

export function otherwiseOf(
  attributes: ReadonlyMap<string, string>,
  screenOf: (address: string) => string | null,
): PlayOtherwise {
  const opens = attributes.get("data-else-open")?.trim();
  if (opens) {
    const screen = screenOf(opens);
    return screen === null
      ? { kind: "gone", written: opens, over: true }
      : { kind: "open", screen };
  }
  const written = attributes.get("data-else")?.trim();
  if (!written) return { kind: "stay" };
  if (written.toLowerCase() === "back") return { kind: "back" };
  const screen = screenOf(written);
  return screen === null ? { kind: "gone", written, over: false } : { kind: "go", screen };
}

const writtenCondition = (condition: PlayCondition) =>
  condition.value === null ? condition.name : `${condition.name}=${condition.value}`;

/**
 * The edits that give an element `condition` (null: none) and, on a press, its otherwise. A
 * place and a keep that only an otherwise opened over used go with it.
 */
export function conditionEdits(
  node: { readonly id: NodeId; readonly attributes: ReadonlyMap<string, string> },
  condition: PlayCondition | null,
  otherwise: PlayOtherwise | null,
): ReadonlyArray<ScreenEdit> {
  const way = condition === null ? null : otherwise;
  const over = way?.kind === "open" || (way?.kind === "gone" && way.over);
  const written =
    way?.kind === "back"
      ? "back"
      : way?.kind === "go" || way?.kind === "open"
        ? way.screen
        : way?.kind === "gone"
          ? way.written
          : null;
  const placed = over || node.attributes.has("data-open");
  const wanted: ReadonlyArray<readonly [string, string | null]> = [
    ["data-if", condition !== null && !condition.not ? writtenCondition(condition) : null],
    ["data-if-not", condition !== null && condition.not ? writtenCondition(condition) : null],
    ["data-else", over ? null : written],
    ["data-else-open", over ? written : null],
    ...(placed
      ? []
      : ([
          ["data-place", null],
          ["data-keep", null],
        ] as const)),
  ];
  return wanted.flatMap(([name, value]): ReadonlyArray<ScreenEdit> => {
    const now = node.attributes.get(name);
    return (value === null ? now === undefined : now === value)
      ? []
      : [{ kind: "attribute", nodes: [node.id], name, value }];
  });
}

/**
 * A name for a field or button that has none, from its words (`Gift wrap` → `gift-wrap`): one no
 * other element of the design has, so two different things never share it.
 */
export function newFieldName(words: string, taken: ReadonlySet<string>): string {
  const base =
    words
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/gu, "")
      .slice(0, 32) || "field";
  const plain = base === FORM_CONDITION ? `${base}-field` : base;
  if (!taken.has(plain)) return plain;
  let count = 2;
  while (taken.has(`${plain}-${String(count)}`)) count += 1;
  return `${plain}-${String(count)}`;
}

// ── What a condition can name ───────────────────────────────────────────────────────────────────

/** A field or button of the design a condition can name, by what a person reads on it. */
export interface ConditionField {
  /** Its name; null when it has none yet (`newFieldName` gives it one as it is chosen). */
  readonly name: string | null;
  readonly kind: "text" | "check" | "choice" | "button";
  readonly words: string;
  /** A choice's options: the value each holds, as its words read. */
  readonly options: ReadonlyArray<{ readonly value: string; readonly words: string }>;
  /** Where it stands: the first screen that has it. */
  readonly screen: string;
  readonly node: NodeId;
  /**
   * Radios that stand together with no name: each takes the name as one is chosen, and the value
   * its option offers where it has none written (`written` false).
   */
  readonly group?: ReadonlyArray<{
    readonly node: NodeId;
    readonly value: string;
    readonly written: boolean;
  }>;
}

const TEXT_TYPES = /^(?:|text|email|tel|url|search|number|date|time|datetime-local|month|week)$/u;

/** A field never remembered: a password, a file, a card's details. */
export const isSecretField = (attributes: ReadonlyMap<string, string>): boolean =>
  /^(?:password|file)$/iu.test(attributes.get("type") ?? "") ||
  /\bcc-/iu.test(attributes.get("autocomplete") ?? "");

/** An element's words as a person reads them. */
const wordsOf = (node: ScreenNode) => node.text?.trim() || node.label;

/** Whether an element holds a field, a choice or a button. */
const holdsField = (tree: ScreenTree, node: ScreenNode): boolean =>
  /^(?:input|select|textarea|button)$/u.test(node.tag) ||
  node.children.some((child) => {
    const inner = tree.nodes.get(child);
    return inner !== undefined && holdsField(tree, inner);
  });

/**
 * Where a choice's options stand together: the fieldset or radio group that holds it, else what
 * holds it (past its own label).
 */
function choiceHolder(tree: ScreenTree, node: ScreenNode): ScreenNode | null {
  let holder = node.parent === null ? undefined : tree.nodes.get(node.parent);
  if (holder?.tag === "label")
    holder = holder.parent === null ? undefined : tree.nodes.get(holder.parent);
  for (let at: ScreenNode | undefined = holder; at !== undefined;) {
    if (at.tag === "fieldset" || at.attributes.get("role") === "radiogroup") return at;
    at = at.parent === null ? undefined : tree.nodes.get(at.parent);
  }
  return holder ?? null;
}

/**
 * The question a choice answers ("Which boat?"): its fieldset's legend, its group's own name
 * (`aria-label`, `aria-labelledby`), else the words that stand just before it where it stands.
 */
function questionOf(tree: ScreenTree, holder: ScreenNode | null, first: ScreenNode): string | null {
  if (holder === null) return null;
  const said = holder.attributes.get("aria-label")?.trim();
  if (said) return said;
  const by = holder.attributes.get("aria-labelledby")?.trim();
  if (by) {
    for (const other of tree.nodes.values())
      if (other.attributes.get("id") === by) return wordsOf(other);
  }
  const children = holder.children.flatMap((child) => tree.nodes.get(child) ?? []);
  if (holder.tag === "fieldset") {
    const legend = children.find((child) => child.tag === "legend");
    if (legend) return wordsOf(legend);
  }
  // The child of the holder the choice stands in, and the words before it.
  let top: ScreenNode | undefined = first;
  while (top !== undefined && top.parent !== holder.id)
    top = top.parent === null ? undefined : tree.nodes.get(top.parent);
  const at = top === undefined ? -1 : children.indexOf(top);
  for (let index = at - 1; index >= 0; index -= 1) {
    const before = children[index]!;
    if (holdsField(tree, before)) break;
    const words = wordsOf(before);
    if (before.text?.trim() || /^(?:h[1-6]|p|span|strong|label|legend)$/u.test(before.tag))
      return words;
  }
  // A choice that stands alone in its holder: the words before the holder.
  return holder.tag === "label" || holder.parent === null
    ? null
    : questionOf(tree, tree.nodes.get(holder.parent) ?? null, holder);
}

/** What a person reads for a field: its label's words, its own name for itself, its hint. */
function fieldWords(tree: ScreenTree, node: ScreenNode): string {
  const id = node.attributes.get("id");
  for (let at = node.parent; at !== null; at = tree.nodes.get(at)?.parent ?? null) {
    const holder = tree.nodes.get(at);
    if (holder?.tag === "label") return holder.label;
  }
  if (id !== undefined) {
    for (const other of tree.nodes.values()) {
      if (other.tag === "label" && other.attributes.get("for") === id) return other.label;
    }
  }
  return (
    node.attributes.get("aria-label")?.trim() ||
    node.attributes.get("placeholder")?.trim() ||
    (node.tag === "select" ? questionOf(tree, choiceHolder(tree, node), node) : null) ||
    node.label
  );
}

const nameWords = (name: string) => {
  const words = name.replace(/[-_]+/gu, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/**
 * The fields and buttons of the design a condition can name, `here`'s first in its order: every
 * named one, by name, once (where `here` has it, as `here` reads it), and the unnamed ones of
 * `here` and of every screen that leads to it (`before`), named as one is chosen. A button that
 * leads somewhere is a way, never a thing pressed to remember, unless it was named.
 */
export function conditionFields(
  trees: ReadonlyArray<{ readonly screen: string; readonly tree: ScreenTree }>,
  here: string,
  isPress: (node: ScreenNode) => boolean,
  before: ReadonlySet<string> = new Set(),
): ReadonlyArray<ConditionField> {
  const ordered = [
    ...trees.filter((each) => each.screen === here),
    ...trees.filter((each) => each.screen !== here),
  ];
  const out: ConditionField[] = [];
  const groupsSeen = new Set<string>();
  const optionsOf = new Map<string, Array<{ value: string; words: string }>>();
  for (const { screen, tree } of ordered) {
    for (const node of tree.nodes.values()) {
      const name = node.attributes.get("name")?.trim() || null;
      const type = (node.attributes.get("type") ?? "").toLowerCase();
      let kind: ConditionField["kind"] | null = null;
      if (node.tag === "textarea") kind = "text";
      else if (node.tag === "select") kind = "choice";
      else if (node.tag === "input") {
        if (isSecretField(node.attributes) || type === "hidden") kind = null;
        else if (type === "checkbox") kind = "check";
        else if (type === "radio") kind = "choice";
        else if (/^(?:submit|button|image)$/u.test(type)) kind = "button";
        else if (TEXT_TYPES.test(type)) kind = "text";
      } else if (node.tag === "button") kind = "button";
      if (kind === null) continue;
      if (kind === "button" && name === null && (isPress(node) || inForm(tree, node))) continue;
      if (name === null && screen !== here && !before.has(screen)) continue;
      // Radios with no name that stand together are one choice: offered once, by its first.
      if (type === "radio" && name === null) {
        const holder = choiceHolder(tree, node);
        const key = `${screen}:${holder?.id ?? ""}`;
        if (groupsSeen.has(key)) continue;
        groupsSeen.add(key);
        const radios = [...tree.nodes.values()].filter(
          (each) =>
            each.tag === "input" &&
            (each.attributes.get("type") ?? "").toLowerCase() === "radio" &&
            !each.attributes.get("name")?.trim() &&
            choiceHolder(tree, each)?.id === holder?.id,
        );
        const values = new Set<string>();
        const group = radios.map((radio) => {
          const own = radio.attributes.get("value");
          const value = own ?? newFieldName(fieldWords(tree, radio), values);
          values.add(value);
          return {
            node: radio.id,
            value,
            words: fieldWords(tree, radio),
            written: own !== undefined,
          };
        });
        out.push({
          name: null,
          kind: "choice",
          words: questionOf(tree, holder, node) ?? "Choice",
          options: group.map(({ value, words }) => ({ value, words })),
          screen,
          node: node.id,
          group: group.map(({ node: id, value, written }) => ({ node: id, value, written })),
        });
        continue;
      }
      // A radio is one option of the group its name makes; a select's options are its own.
      const options: Array<{ value: string; words: string }> =
        node.tag === "select"
          ? node.children.flatMap((child) => {
              const option = tree.nodes.get(child);
              if (option?.tag !== "option") return [];
              const words = option.text?.trim() ?? option.label;
              return [{ value: option.attributes.get("value") ?? words, words }];
            })
          : type === "radio"
            ? [{ value: node.attributes.get("value") ?? "on", words: fieldWords(tree, node) }]
            : [];
      if (name !== null) {
        const known = optionsOf.get(name);
        if (known !== undefined) {
          for (const option of options)
            if (!known.some((each) => each.value === option.value)) known.push(option);
          continue;
        }
        optionsOf.set(name, options);
        out.push({
          name,
          kind,
          words:
            type === "radio"
              ? (questionOf(tree, choiceHolder(tree, node), node) ?? nameWords(name))
              : fieldWords(tree, node),
          options,
          screen,
          node: node.id,
        });
      } else {
        out.push({ name, kind, words: fieldWords(tree, node), options, screen, node: node.id });
      }
    }
  }
  return out;
}

const inForm = (tree: ScreenTree, node: ScreenNode) => {
  if (node.attributes.get("type") === "button") return false;
  for (let at = node.parent; at !== null; at = tree.nodes.get(at)?.parent ?? null) {
    if (tree.nodes.get(at)?.tag === "form") return true;
  }
  return false;
};

/** The condition as a person reads it: "Email is filled in", "Add to cart was pressed". */
export function conditionPhrase(condition: PlayCondition, field: ConditionField | null): string {
  const { not } = condition;
  if (condition.name === FORM_CONDITION)
    return not ? "The form is not filled in" : "The form is filled in";
  if (field === null) return `“${nameWords(condition.name)}” is no longer in the design`;
  const words = field.words;
  switch (field.kind) {
    case "text":
      return `${words} is ${not ? "empty" : "filled in"}`;
    case "check":
      return `${words} is ${not ? "not ticked" : "ticked"}`;
    case "button":
      return `${words} was ${not ? "not pressed" : "pressed"}`;
    case "choice": {
      if (condition.value === null) return `${words} is ${not ? "not chosen" : "chosen"}`;
      const option = field.options.find(
        (each) => each.value.toLowerCase() === condition.value!.toLowerCase(),
      );
      return `${words} is ${not ? "not " : ""}${option?.words ?? condition.value}`;
    }
  }
}

/**
 * Whether a press that stays when its condition does not hold is explained by the browser
 * itself: its message on the form's or the field's first wrong value. Anything else that stays
 * would look broken, so it needs an otherwise.
 */
export const staysExplained = (condition: PlayCondition, field: ConditionField | null): boolean =>
  !condition.not &&
  (condition.name === FORM_CONDITION ||
    (condition.value === null && (field?.kind === "text" || field?.kind === "check")));

// ── Between the pages of a folder or a link ─────────────────────────────────────────────────────

/**
 * How a page of the folder or a link hands what it remembers to the next: in the name of its
 * window for the step alone, the one place that outlives a page where storage is refused (a
 * link's frame, sandboxed without its origin); the next page reads it and takes it away. The
 * name carries the design's mark; a page opened over another says so too. A name without the
 * mark, or not read as a memory, is somebody else's: never read, never written over.
 */
export const MEMORY_NAME = { page: "design-memory", over: "design-over" } as const;

export function readMemoryName(
  name: string,
  mark: string,
): { readonly over: boolean; readonly memory: PlayMemory } | null {
  for (const over of [false, true]) {
    const prefix = `${over ? "design-over" : "design-memory"}:${mark}:`;
    if (!name.startsWith(prefix)) continue;
    try {
      const memory: unknown = JSON.parse(name.slice(prefix.length));
      if (typeof memory !== "object" || memory === null || Array.isArray(memory)) return null;
      for (const values of Object.values(memory)) {
        if (!Array.isArray(values) || values.some((value) => typeof value !== "string"))
          return null;
      }
      return { over, memory: memory as PlayMemory };
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Whether a way out of a page keeps what was typed: to another page of the design, or to a place
 * on this one; back only when the page came by a press of the design (else back may leave it).
 * Anything else (another site, an address of the host, the canvas's own index, mail) forgets it
 * first, so no other page ever reads it.
 */
export function keepsMemory(
  way: string,
  screens: ReadonlyArray<string>,
  cameByPress: boolean,
): boolean {
  const written = way.trim();
  if (written.toLowerCase() === "back") return cameByPress;
  if (written.startsWith("#")) return true;
  const plain = written.split(/[?#]/u)[0]!.replace(/^\.\//u, "");
  let decoded = plain;
  try {
    decoded = decodeURIComponent(plain);
  } catch {
    // Written escaped wrongly: read as it stands.
  }
  return screens.includes(decoded) || screens.includes(`${decoded}.html`);
}
