/**
 * The type the person last gave a text (its face, weight, size, line height, tracking): the next
 * text the Text tool makes starts in it, as Figma's does, never in the page's default. Kept per
 * design session while it is open; nothing of it is written anywhere.
 */
import type { ScreenEdit } from "@t3tools/shared/design/model";
import type { DesignSessionStore } from "../designSession";
import type { InspectedElement } from "../inspector/inspector.logic";

const TYPE_PROPERTIES = [
  "font-family",
  "font-weight",
  "font-size",
  "line-height",
  "letter-spacing",
] as const;

const looks = new WeakMap<DesignSessionStore, Readonly<Record<string, string>>>();

/**
 * After a Type edit of `element`: its type as the file sets it, with the edit's values over it.
 * An edit that sets no type (a colour, an alignment) changes nothing.
 */
export function keepTextLook(
  store: DesignSessionStore,
  element: InspectedElement | undefined,
  edits: ScreenEdit | ReadonlyArray<ScreenEdit>,
) {
  if (element === undefined) return;
  const set: Record<string, string | null> = {};
  for (const edit of Array.isArray(edits) ? edits : [edits as ScreenEdit]) {
    if (edit.kind !== "style" || edit.when !== undefined) continue;
    for (const property of TYPE_PROPERTIES) {
      if (property in edit.set) set[property] = edit.set[property] ?? null;
    }
  }
  if (Object.keys(set).length === 0) return;
  const look: Record<string, string> = {};
  for (const property of TYPE_PROPERTIES) {
    const value = property in set ? set[property] : element.declared[property];
    // A value that only takes the parent's (`inherit`) is no type of its own.
    if (
      value !== null &&
      value !== undefined &&
      !/^(?:|inherit|initial|unset|revert)$/u.test(value)
    ) {
      look[property] = value;
    }
  }
  looks.set(store, look);
}

/** The type a new text starts in; null until the person set one in this design. */
export function textLookOf(store: DesignSessionStore): Readonly<Record<string, string>> | null {
  return looks.get(store) ?? null;
}
