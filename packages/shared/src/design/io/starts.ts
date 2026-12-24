/**
 * What starts a press of a prototype, in the page's own HTML: one attribute beside the press's own
 * (`play.ts`), `data-on`.
 *
 * - none: a click or a tap;
 * - `data-on="hover"`: the pointer coming onto it. A screen it opens over this one stands while the
 *   pointer stays on the element and closes as it leaves (it lets the pointer through to the page
 *   beneath meanwhile), unless `data-keep` holds it open: then a press beside it closes it. Where
 *   nothing hovers (a finger), a tap does it;
 * - `data-on="after 2s"` (or `800ms`): that long after its page is shown; leaving the page first
 *   stops it. Wherever it is written it counts from the page: written on the page's `<body>`, it
 *   is the page's own;
 * - `data-on="key ArrowRight"`: that key pressed while its page is shown, never while words are
 *   typed and never with ⌘, Ctrl or Alt (`Space` names the space bar; a letter is either case).
 *
 * Each starts the press as a press would, so it waits on its condition (`conditions.ts`) alike.
 * Play, the folder and a public link start them by the same code: the decisions here, each written
 * to stand alone, go into the played page as they are (`conditionsRuntime.ts`).
 */
import type { NodeId, ScreenEdit } from "../model.ts";

export const START_ATTRIBUTE = "data-on";

export type PlayStart =
  | { readonly kind: "press" }
  | { readonly kind: "hover" }
  | { readonly kind: "delay"; readonly ms: number }
  | { readonly kind: "key"; readonly key: string };

/** What a delay starts as, chosen: a splash's. */
export const START_DELAY_MS = 2000;

/** The longest a press waits, as written: a minute. */
const MOST_DELAY_MS = 60_000;

/**
 * A press's start by its attributes; anything unread is a press. A delay without a time waits as
 * long as a chosen one; a key without a key is a press.
 */
export function readStart(get: (name: string) => string | null): PlayStart {
  const written = (get("data-on") ?? "").trim();
  const [word = "", ...rest] = written.split(/\s+/u);
  const said = rest.join(" ");
  switch (word.toLowerCase()) {
    case "hover":
      return { kind: "hover" };
    case "after": {
      const time = /^(\d+(?:\.\d+)?)\s*(ms|s)?$/iu.exec(said);
      const ms =
        time === null
          ? 2000
          : Number(time[1]) * (time[2]?.toLowerCase() === "ms" || time[2] === undefined ? 1 : 1000);
      return { kind: "delay", ms: Math.min(Math.max(0, Math.round(ms)), 60_000) };
    }
    case "key":
      return said === "" ? { kind: "press" } : { kind: "key", key: said };
    default:
      return { kind: "press" };
  }
}

export const startOf = (attributes: ReadonlyMap<string, string>): PlayStart =>
  readStart((name) => attributes.get(name) ?? null);

/** A start as the page writes it; null for a press, which writes nothing. */
export function writtenStart(start: PlayStart): string | null {
  switch (start.kind) {
    case "press":
      return null;
    case "hover":
      return "hover";
    case "delay": {
      const ms = Math.min(Math.max(0, Math.round(start.ms)), MOST_DELAY_MS);
      return `after ${ms % 1000 === 0 ? `${String(ms / 1000)}s` : `${String(ms)}ms`}`;
    }
    case "key":
      return `key ${start.key}`;
  }
}

/** The edits that make a press start as `start`. */
export function startEdits(
  node: { readonly id: NodeId; readonly attributes: ReadonlyMap<string, string> },
  start: PlayStart,
): ReadonlyArray<ScreenEdit> {
  const value = writtenStart(start);
  const now = node.attributes.get(START_ATTRIBUTE);
  return (value === null ? now === undefined : now === value)
    ? []
    : [{ kind: "attribute", nodes: [node.id], name: START_ATTRIBUTE, value }];
}

/**
 * A key as a start names it, from a key pressed (`KeyboardEvent.key`): the space bar is `Space`,
 * a letter its small one; null for a key that is never a start: Escape and Tab are the way out
 * and the way along, a modifier alone starts nothing.
 */
export function keyName(pressed: string): string | null {
  if (
    /^(?:Escape|Tab|Shift|Control|Alt|Meta|CapsLock|Fn|Dead|Unidentified|Process)$/u.test(pressed)
  )
    return null;
  if (pressed === " ") return "Space";
  return [...pressed].length === 1 ? pressed.toLowerCase() : pressed;
}

/** Whether a key pressed (`KeyboardEvent.key`) is the start's key: a letter in either case. */
export function keyMatches(key: string, pressed: string): boolean {
  const named = pressed === " " ? "space" : pressed.toLowerCase();
  return key.trim().toLowerCase() === named;
}

/** A key as it is printed on a keyboard: arrows and Enter by their signs, a letter large. */
export function keySign(key: string): string {
  const signs: Readonly<Record<string, string>> = {
    arrowleft: "←",
    arrowright: "→",
    arrowup: "↑",
    arrowdown: "↓",
    enter: "↵",
    backspace: "⌫",
    delete: "⌦",
    space: "␣",
    pageup: "PgUp",
    pagedown: "PgDn",
  };
  return signs[key.toLowerCase()] ?? ([...key].length === 1 ? key.toUpperCase() : key);
}

/**
 * Whether a click presses an element that starts so: a press always; one on hover only where the
 * pointer that clicked does not hover (a finger, a pen, the keys' Enter), as hovering already did
 * it. `pointer` is the clicking pointer's kind, "" for none.
 */
export function clickPresses(start: PlayStart, pointer: string): boolean {
  return start.kind === "press" || (start.kind === "hover" && pointer !== "mouse");
}

/**
 * How a screen opened over this one by a press that starts so closes: `passes` stands while the
 * pointer is on its element, the pointer going through it to the page beneath, and closes as it
 * leaves; `stays` stays after (`kept`: its `data-keep`), closed by a press beside it; null: as a
 * press opened it.
 */
export function hoverOver(start: PlayStart, kept: boolean): "passes" | "stays" | null {
  return start.kind !== "hover" ? null : kept ? "stays" : "passes";
}
