/**
 * What an instance changes inside it, one `<x-set name="…">` per element of the component
 * (`parts.ts`). An element inside an instance is named on the canvas as `instance/partNode`. A
 * name means one element: an element the component names twice, or not at all, gets a name of
 * its own in the component first, in the same change. A thing that is one of the component's props
 * changes as that prop, never by a set.
 */
import { applyEdit } from "@t3tools/shared/design/edit";
import { partFileOf, partNameOf, SET_TAG } from "@t3tools/shared/design/parts";
import type { NodeId, ScreenEdit, ScreenTree } from "@t3tools/shared/design/model";
import { nodeSource, readScreen } from "@t3tools/shared/design/tree";

import type { DesignSessionStore, FileChange } from "../designSession";

/** An element inside an instance, as the canvas finds it again in its component and its sets. */
export interface InnerElement {
  readonly instance: NodeId;
  readonly part: string;
  readonly partNode: NodeId;
  /** Its name in the component; null when it has none that is its own. */
  readonly name: string | null;
  /** The prop its words are (`{label}`), changed as the prop. */
  readonly prop: string | null;
  /** The instance's set for it, when it has one. */
  readonly set: NodeId | null;
  /** Its words as the instance shows them. */
  readonly words: string;
}

/** `n3/n2` → the instance and the component's node. */
export const splitInner = (node: NodeId): { instance: NodeId; inner: NodeId } | null => {
  const [instance, inner] = node.split("/");
  return instance !== undefined && inner !== undefined ? { instance, inner } : null;
};

const textOf = (html: string) =>
  html
    .replace(/<[^>]*>/gu, "")
    .replace(/\s+/gu, " ")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&")
    .trim();

export function innerElement(
  store: DesignSessionStore,
  screen: string,
  node: NodeId,
): InnerElement | null {
  const ids = splitInner(node);
  if (!ids) return null;
  const session = store.getState();
  const tree = session.tree(screen);
  const instance = tree?.nodes.get(ids.instance);
  const name = instance ? partNameOf(instance.tag) : null;
  const part = name === null ? null : partFileOf(name);
  const partText = part === null ? undefined : session.files.get(part)?.text;
  if (!tree || !instance || part === null || partText === undefined) return null;
  const partTree = readScreen(partText);
  const element = partTree.nodes.get(ids.inner);
  if (!element) return null;
  const own = element.attributes.get("data-name") ?? null;
  const named = [...partTree.nodes.values()].filter(
    (each) => own !== null && each.attributes.get("data-name") === own,
  );
  const unique = own !== null && named.length === 1;
  const source = nodeSource(partText, partTree, ids.inner);
  const field = /^<[^>]*>\s*(?:<slot>\s*)?\{([\w-]+)\}(?:\s*<\/slot>)?\s*<\/[a-z][\w-]*>$/u.exec(
    source.trim(),
  )?.[1];
  const prop =
    field !== undefined && partTree.nodes.get(partTree.body)?.attributes.has(field) ? field : null;
  const set = unique
    ? (instance.children.find((child) => {
        const each = tree.nodes.get(child);
        return each?.tag === SET_TAG && each.attributes.get("name") === own;
      }) ?? null)
    : null;
  const shownWords =
    prop !== null
      ? (instance.attributes.get(prop) ??
        partTree.nodes.get(partTree.body)?.attributes.get(prop) ??
        "")
      : set !== null
        ? textOf(nodeSource(session.files.get(screen)!.text, tree, set))
        : textOf(source);
  return {
    instance: ids.instance,
    part,
    partNode: ids.inner,
    name: unique ? own : null,
    prop,
    set,
    words: shownWords,
  };
}

/** What a person calls an element by its tag, as the layers do. */
const nameForTag = (tag: string) =>
  /^h[1-6]$|^p$|^span$|^small$|^strong$|^em$|^label$/u.test(tag)
    ? "Text"
    : tag === "a"
      ? "Link"
      : tag === "img" || tag === "picture"
        ? "Picture"
        : tag === "button"
          ? "Button"
          : tag === "li"
            ? "Item"
            : "Box";

/** A name the component does not use yet, after the element's kind: `Text 2`. */
const freeName = (tree: ScreenTree, base: string) => {
  const taken = new Set(
    [...tree.nodes.values()].flatMap((each) => each.attributes.get("data-name") ?? []),
  );
  for (let n = 1; ; n += 1) {
    const name = n === 1 ? base : `${base} ${String(n)}`;
    if (!taken.has(name)) return name;
  }
};

const escapeWords = (words: string) =>
  words.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** The words typed into an element inside an instance, written where they belong; one change. */
export function writeInnerWords(
  store: DesignSessionStore,
  screen: string,
  inner: InnerElement,
  words: string,
) {
  if (words === inner.words) return;
  const session = store.getState();
  // The component's own prop: the instance sets it, as the inspector's field does.
  if (inner.prop !== null) {
    session.edit(screen, {
      kind: "attribute",
      nodes: [inner.instance],
      name: inner.prop,
      value: words,
    });
    return;
  }
  const files: FileChange[] = [];
  let name = inner.name;
  if (name === null) {
    const partText = session.files.get(inner.part)?.text;
    if (partText === undefined) return;
    const partTree = readScreen(partText);
    const tag = partTree.nodes.get(inner.partNode)?.tag ?? "element";
    name = freeName(partTree, nameForTag(tag));
    const given = name;
    files.push({
      file: inner.part,
      apply: (text) =>
        text === null
          ? undefined
          : (applyEdit(text, {
              kind: "attribute",
              nodes: [inner.partNode],
              name: "data-name",
              value: given,
            })?.text ?? undefined),
      refused: "The component changed meanwhile, so the words were not written.",
    });
  }
  const edits: ScreenEdit[] =
    inner.set !== null
      ? [{ kind: "words", node: inner.set, runs: [words] }]
      : [
          {
            kind: "insert",
            parent: inner.instance,
            index: session.tree(screen)?.nodes.get(inner.instance)?.children.length ?? 0,
            html: `<${SET_TAG} name="${name.replaceAll('"', "&quot;")}">${escapeWords(words)}</${SET_TAG}>`,
          },
        ];
  session.changeDesign({ screen: { file: screen, edits }, files });
}
