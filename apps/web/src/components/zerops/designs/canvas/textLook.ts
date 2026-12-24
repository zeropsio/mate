/**
 * The type the person last gave a text (its face, weight, size, line height, tracking): the next
 * text the Text tool makes starts in it, as Figma's does, never in the page's default. Kept per
 * design session while it is open; nothing of it is written anywhere. Before any, a new text
 * wears the face the page's own words wear most (1.7).
 */
import type { ScreenEdit } from "@t3tools/shared/design/model";
import type { DesignSession, DesignSessionStore } from "../designSession";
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

/** The most words of a page asked for their face. */
const FACE_WORDS_MAX = 80;

/**
 * The face most of a page's running words wear, as the file writes it (`var(--font-text)`), or
 * as drawn where they take it from above; null where they wear what a new text gets anyway, or
 * the page has none (a page of swatches): its body's.
 */
export async function pageTextFace(
  session: DesignSession,
  screen: string,
): Promise<Readonly<Record<string, string>> | null> {
  const tree = session.tree(screen);
  const port = await session.wake(screen);
  if (!tree || !port) return null;
  // Running words, four or more, are the page's text; labels and figures are not.
  const words = [...tree.nodes.values()]
    .filter((node) => node.typable && (node.text ?? "").trim().split(/\s+/u).length >= 4)
    .slice(0, FACE_WORDS_MAX);
  if (words.length === 0) return null;
  const looks = await port.looks([tree.body, ...words.map((node) => node.id)]);
  const body = looks.find((look) => look.node === tree.body)?.style["font-family"];
  const weight = new Map<string, number>();
  for (const look of looks) {
    if (look.node === tree.body) continue;
    const written = look.declared["font-family"];
    const face =
      written !== undefined && !/^(?:inherit|initial|unset|revert)$/u.test(written)
        ? written
        : look.style["font-family"];
    if (face === undefined || face === "") continue;
    const length = (tree.nodes.get(look.node)?.text ?? "").length;
    weight.set(face, (weight.get(face) ?? 0) + length);
  }
  const most = [...weight].toSorted((a, b) => b[1] - a[1])[0]?.[0];
  return most === undefined || most === body ? null : { "font-family": most };
}
