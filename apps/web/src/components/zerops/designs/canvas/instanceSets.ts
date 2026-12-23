/**
 * What an instance changes inside it, one `<x-set name="…">` per element of the component
 * (`parts.ts`). An element inside an instance is named on the canvas as `instance/partNode`. A
 * name means one element: an element the component names twice, or not at all, gets a name of
 * its own in the component first, in the same change. A thing that is one of the component's props
 * changes as that prop, never by a set.
 */
import { applyEdit } from "@t3tools/shared/design/edit";
import { bindingEdits, withEdits } from "@t3tools/shared/design/props";
import { partFileOf, partNameOf, partWords, SET_TAG } from "@t3tools/shared/design/parts";
import type { NodeId, ScreenEdit, ScreenTree, WordRun } from "@t3tools/shared/design/model";
import { nodeSource, readScreen, writesWords } from "@t3tools/shared/design/tree";

import type { DesignSession, DesignSessionStore, FileChange } from "../designSession";

/** An element inside an instance, as the canvas finds it again in its component and its sets. */
export interface InnerElement {
  readonly instance: NodeId;
  readonly part: string;
  readonly partNode: NodeId;
  /** Its name in the component; null when it has none that is its own. */
  readonly name: string | null;
  /** The prop its words are (`{label}`), changed as the prop. */
  readonly prop: string | null;
  /**
   * Its words are the use's own content, which the component shows in this place (a button's
   * words between its tags): they are written there, in the screen.
   */
  readonly own: boolean;
  /** The instance's set for it, when it has one. */
  readonly set: NodeId | null;
  /** Its words as the instance shows them. */
  readonly words: string;
  /**
   * Where those words stand as written, marks and all: the instance's set for it in the screen's
   * text, else the element in the component's. Null for a prop's words, which are plain.
   */
  readonly wordsAt: {
    readonly text: string;
    readonly tree: ScreenTree;
    readonly node: NodeId;
  } | null;
  /** Whether a person can write in it: it holds words, and nothing but words and their marks. */
  readonly writable: boolean;
}

/**
 * The element inside an instance that a press on `partNode` means when it is words: the whole
 * line the node stands in. A slanted word, a link or a line break is part of its text, never a
 * text of its own.
 */
export function innerLine(
  session: Pick<DesignSession, "tree" | "files">,
  screen: string,
  instance: NodeId,
  partNode: NodeId,
): NodeId {
  const tag = session.tree(screen)?.nodes.get(instance)?.tag;
  const name = tag === undefined ? null : partNameOf(tag);
  const partText = name === null ? undefined : session.files.get(partFileOf(name))?.text;
  if (partText === undefined) return `${instance}/${partNode}`;
  const partTree = readScreen(partText);
  let line = partNode;
  for (;;) {
    const parent = partTree.nodes.get(line)?.parent;
    const holder = parent == null ? undefined : partTree.nodes.get(parent);
    if (parent == null || !(holder?.typable === true || holder?.mixed === true)) break;
    line = parent;
  }
  return `${instance}/${line}`;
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
  session: Pick<DesignSession, "tree" | "files">,
  screen: string,
  node: NodeId,
): InnerElement | null {
  const ids = splitInner(node);
  if (!ids) return null;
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
  // The component shows the use's own content here (`<slot>`), and the use has words of its own.
  const place = /^<[^>]*>\s*<slot>[\s\S]*<\/slot>\s*<\/[a-z][\w-]*>$/u.test(source.trim());
  const kept = instance.children.filter((child) => tree.nodes.get(child)?.tag !== SET_TAG);
  const ownWords = textOf(
    nodeSource(session.files.get(screen)!.text, tree, ids.instance).replace(
      /^<[^>]*>|<\/[^>]*>$/gu,
      "",
    ),
  );
  if (
    place &&
    kept.length === instance.children.length &&
    ownWords !== "" &&
    writesWords(tree, ids.instance)
  ) {
    return {
      instance: ids.instance,
      part,
      partNode: ids.inner,
      name: unique ? own : null,
      prop: null,
      own: true,
      set: null,
      words: ownWords,
      wordsAt: { text: session.files.get(screen)!.text, tree, node: ids.instance },
      writable: true,
    };
  }
  const setWords =
    set !== null &&
    (tree.nodes.get(set)?.children.length !== 0 || (tree.nodes.get(set)?.text ?? "").trim() !== "");
  return {
    instance: ids.instance,
    part,
    partNode: ids.inner,
    name: unique ? own : null,
    prop,
    own: false,
    set,
    words: shownWords,
    wordsAt:
      prop !== null
        ? null
        : set !== null && setWords
          ? { text: session.files.get(screen)!.text, tree, node: set }
          : { text: partText, tree: partTree, node: ids.inner },
    // A use inside the component (its button) holds its words as its own content.
    writable: prop !== null || (writesWords(partTree, ids.inner) && shownWords !== ""),
  };
}

/** A set's or an element's own opening tag, as written. */
const openingOf = (source: string) => /^\s*<[^>]*>/u.exec(source)?.[0].trim() ?? "";

/** Typed words as markup: each mark that stood around words stands around them again, as written. */
export function wordsMarkup(runs: ReadonlyArray<WordRun>, text: string, tree: ScreenTree): string {
  return runs
    .map((run) => {
      if (typeof run === "string") return escapeWords(run).replaceAll("\n", "<br />");
      if ("break" in run) return "<br />";
      const element = tree.nodes.get(run.node);
      if (!element) return wordsMarkup(run.runs, text, tree);
      // A thing among the words (an icon, a picture, a component) is written whole.
      if (run.kept === true) return nodeSource(text, tree, run.node).trim();
      const opening = openingOf(nodeSource(text, tree, run.node));
      return element.tag === "br"
        ? opening
        : `${opening}${wordsMarkup(run.runs, text, tree)}</${element.tag}>`;
    })
    .join("");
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
            : tag.startsWith("x-")
              ? // A component used inside: by its own name, as the layers call it.
                partWords(tag.slice(2))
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

/**
 * A line of plain words in no set yet, written in a use: it becomes a choice of every use (the
 * component keeps its words as the default) and this use sets its own. Null for a line with marks
 * in it, or one a set already holds: those stay the use's own set.
 */
export function wordsAsProp(
  partText: string,
  inner: InnerElement,
  words: string,
  runs: ReadonlyArray<WordRun>,
): { readonly edit: ScreenEdit; readonly part: ReadonlyArray<ScreenEdit> } | null {
  if (inner.set !== null || !runs.every((run) => typeof run === "string")) return null;
  const current = readScreen(partText).nodes.get(inner.partNode)?.text ?? "";
  const bound = bindingEdits(partText, inner.partNode, "words", current);
  if (bound === null) return null;
  return {
    edit: { kind: "attribute", nodes: [inner.instance], name: bound.name, value: words },
    part: bound.edits,
  };
}

/** The words typed into an element inside an instance, written where they belong; one change. */
export function writeInnerWords(
  store: DesignSessionStore,
  screen: string,
  inner: InnerElement,
  words: string,
  /** The words with the marks that stand around them, as the editor holds them (`inner.wordsAt`'s nodes). */
  runs: ReadonlyArray<WordRun> = [words],
) {
  if (words === inner.words) return;
  const session = store.getState();
  // The use's own words: written where they stand, in the screen.
  if (inner.own) {
    session.edit(screen, { kind: "words", node: inner.instance, runs });
    return;
  }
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
  const partText = session.files.get(inner.part)?.text;
  const asProp = partText === undefined ? null : wordsAsProp(partText, inner, words, runs);
  if (asProp !== null) {
    session.changeDesign({
      screen: { file: screen, edits: [asProp.edit] },
      files: [
        {
          file: inner.part,
          apply: (text) => (text === null ? undefined : withEdits(text, asProp.part)),
          refused: "The component changed meanwhile, so the words were not written.",
        },
      ],
    });
    return;
  }
  const files: FileChange[] = [];
  let name = inner.name;
  if (name === null) {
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
  // The marks around the words are written as they stood: only the words change.
  const wordsAt = inner.wordsAt;
  const html =
    wordsAt === null ? escapeWords(words) : wordsMarkup(runs, wordsAt.text, wordsAt.tree);
  const edits: ScreenEdit[] =
    inner.set !== null && wordsAt?.node === inner.set
      ? [{ kind: "words", node: inner.set, runs }]
      : inner.set !== null
        ? [{ kind: "words", node: inner.set, runs: [words] }]
        : [
            {
              kind: "insert",
              parent: inner.instance,
              index: session.tree(screen)?.nodes.get(inner.instance)?.children.length ?? 0,
              html: `<${SET_TAG} name="${name.replaceAll('"', "&quot;")}">${html}</${SET_TAG}>`,
            },
          ];
  session.changeDesign({ screen: { file: screen, edits }, files });
}

/**
 * Whether a line inside a use reads differently there than the component writes it: this use set
 * a prop for it, or holds words of its own for it. Then "Change it everywhere" has something to do.
 */
export function wordsChangedHere(
  session: Pick<DesignSession, "tree" | "files">,
  screen: string,
  node: NodeId,
): boolean {
  const inner = innerElement(session, screen, node);
  if (!inner || inner.own) return false;
  if (inner.prop !== null) {
    return session.tree(screen)?.nodes.get(inner.instance)?.attributes.has(inner.prop) === true;
  }
  return inner.set !== null && inner.wordsAt?.node === inner.set;
}

/**
 * The component's text with one of its elements holding what a use's set holds for it: the set's
 * words and marks as written, in the element's own tags. Null when the element is not found once.
 */
export function partWithSetWords(
  partText: string,
  partTree: ScreenTree,
  partNode: NodeId,
  setSource: string,
): string | null {
  const element = partTree.nodes.get(partNode);
  if (!element) return null;
  const source = nodeSource(partText, partTree, partNode);
  const inside = /^\s*<[^>]*>([\s\S]*)<\/[^>]*>\s*$/u.exec(setSource)?.[1];
  if (inside === undefined || partText.split(source).length !== 2) return null;
  // The element's own place in its file (the white space around it) stays.
  const [lead, trail] = [/^\s*/u.exec(source)![0], /\s*$/u.exec(source)![0]];
  const written = `${openingOf(source)}${inside.trim()}</${element.tag}>`;
  return partText.replace(source, () => `${lead}${written}${trail}`);
}

/**
 * "Change it everywhere": what one use says of a line becomes what the component says, for every
 * use, and this use stops saying it. One change, one undo step.
 */
export function wordsEverywhere(store: DesignSessionStore, screen: string, node: NodeId) {
  const session = store.getState();
  const inner = innerElement(session, screen, node);
  const tree = session.tree(screen);
  const text = session.files.get(screen)?.text;
  if (!inner || !tree || text === undefined || !wordsChangedHere(session, screen, node)) return;
  const refused = "The component changed meanwhile, so nothing was changed everywhere.";
  if (inner.prop !== null) {
    const prop = inner.prop;
    const words = inner.words;
    session.changeDesign({
      screen: {
        file: screen,
        edits: [{ kind: "attribute", nodes: [inner.instance], name: prop, value: null }],
      },
      files: [
        {
          file: inner.part,
          apply: (part) => {
            if (part === null) return undefined;
            const template = readScreen(part).body;
            return (
              applyEdit(part, { kind: "attribute", nodes: [template], name: prop, value: words })
                ?.text ?? undefined
            );
          },
          refused,
        },
      ],
    });
    return;
  }
  const set = inner.set === null ? undefined : tree.nodes.get(inner.set);
  if (!set) return;
  const setSource = nodeSource(text, tree, set.id);
  // A set that says more than words (a colour of this use's own) stays, without its words.
  const wordsOnly = set.attributes.size <= 1;
  session.changeDesign({
    screen: {
      file: screen,
      edits: [
        wordsOnly ? { kind: "remove", nodes: [set.id] } : { kind: "words", node: set.id, runs: [] },
      ],
    },
    files: [
      {
        file: inner.part,
        apply: (part) =>
          part === null
            ? undefined
            : (partWithSetWords(part, readScreen(part), inner.partNode, setSource) ?? undefined),
        refused,
      },
    ],
  });
}

/** Whether an edit names an element inside an instance. */
const namesInner = (edit: ScreenEdit): boolean =>
  ("nodes" in edit && edit.nodes.some((node) => node.includes("/"))) ||
  ("node" in edit && typeof edit.node === "string" && edit.node.includes("/"));

/**
 * Edits as the file takes them: those naming an element inside an instance (its look, its
 * attributes, its words; the rest belong to the component) become that
 * instance's `x-set` for it (its classes, attributes and words), the rest stand as they are.
 * Null when an edit asks inside an instance for what only the component can do (move it, take it
 * away): the person is told so.
 */
export function innerEdits(
  store: DesignSessionStore,
  screen: string,
  edits: ReadonlyArray<ScreenEdit>,
): { readonly edits: ReadonlyArray<ScreenEdit>; readonly files: ReadonlyArray<FileChange> } | null {
  if (!edits.some(namesInner)) return { edits, files: [] };
  const session = store.getState();
  const text = session.files.get(screen)?.text;
  const tree = session.tree(screen);
  if (text === undefined || !tree) return null;
  const theme = session.files.get("theme.css")?.text ?? null;
  // Each inner element's set as it will stand: its name, its attributes, its classes, its words.
  const sets = new Map<
    NodeId,
    { inner: InnerElement; name: string; attrs: Map<string, string>; words: string | null }
  >();
  const files: FileChange[] = [];
  const plain: ScreenEdit[] = [];
  const setOf = (node: NodeId) => {
    const known = sets.get(node);
    if (known) return known;
    const inner = innerElement(store.getState(), screen, node);
    if (!inner) return null;
    let name = inner.name;
    if (name === null) {
      const named = nameInComponent(store, inner);
      if (!named) return null;
      name = named.name;
      files.push(named.change);
    }
    const attrs = new Map<string, string>();
    let words: string | null = null;
    if (inner.set !== null) {
      const set = tree.nodes.get(inner.set);
      for (const [key, value] of set?.attributes ?? []) if (key !== "name") attrs.set(key, value);
      const own = textOf(nodeSource(text, tree, inner.set));
      words = own === "" ? null : own;
    }
    const made = { inner, name, attrs, words };
    sets.set(node, made);
    return made;
  };
  for (const edit of edits) {
    if (!namesInner(edit)) {
      plain.push(edit);
      continue;
    }
    if (edit.kind === "words") {
      const made = setOf(edit.node);
      if (!made) return null;
      const said = edit.runs.map((run) => (typeof run === "string" ? run : "")).join("");
      if (made.inner.prop !== null) {
        plain.push({
          kind: "attribute",
          nodes: [made.inner.instance],
          name: made.inner.prop,
          value: said,
        });
      } else made.words = said;
      continue;
    }
    if (edit.kind !== "style" && edit.kind !== "attribute") return null;
    for (const node of edit.nodes) {
      const made = setOf(node);
      if (!made) return null;
      if (edit.kind === "attribute") {
        if (edit.value === null) made.attrs.delete(edit.name);
        else made.attrs.set(edit.name, edit.value);
        continue;
      }
      // Its look: what the engine writes for it (classes, else its own style) on a stand-in
      // carrying the set's.
      const quoted = (name: string) => (made.attrs.get(name) ?? "").replaceAll('"', "&quot;");
      const stand = `<body><div class="${quoted("class")}" style="${quoted("style")}"></div></body>`;
      const written = applyEdit(stand, { ...edit, nodes: ["n1"] }, theme);
      if (!written) return null;
      for (const name of ["class", "style"]) {
        const value = new RegExp(`${name}="([^"]*)"`, "u").exec(written.text)?.[1]?.trim() ?? "";
        if (value === "") made.attrs.delete(name);
        else made.attrs.set(name, value.replaceAll("&quot;", '"'));
      }
    }
  }
  const out: ScreenEdit[] = [...plain];
  for (const { inner, name, attrs, words } of sets.values()) {
    const attributes = [...attrs]
      .map(([key, value]) =>
        value === "" && key === "hidden"
          ? ` ${key}`
          : ` ${key}="${value.replaceAll('"', "&quot;")}"`,
      )
      .join("");
    const html = `<${SET_TAG} name="${name.replaceAll('"', "&quot;")}"${attributes}>${words === null ? "" : escapeWords(words)}</${SET_TAG}>`;
    const instance = tree.nodes.get(inner.instance);
    const at =
      inner.set === null
        ? (instance?.children.length ?? 0)
        : (instance?.children.indexOf(inner.set) ?? 0);
    if (inner.set !== null) out.push({ kind: "remove", nodes: [inner.set] });
    // A set that changes nothing any more goes.
    if (attrs.size > 0 || words !== null)
      out.push({ kind: "insert", parent: inner.instance, index: at, html });
  }
  return { edits: out, files };
}

/** A name of its own for an element of a component, written into the component; null when it cannot. */
function nameInComponent(
  store: DesignSessionStore,
  inner: InnerElement,
): { readonly name: string; readonly change: FileChange } | null {
  const partText = store.getState().files.get(inner.part)?.text;
  if (partText === undefined) return null;
  const partTree = readScreen(partText);
  const name = freeName(partTree, nameForTag(partTree.nodes.get(inner.partNode)?.tag ?? ""));
  return {
    name,
    change: {
      file: inner.part,
      apply: (text) =>
        text === null
          ? undefined
          : (applyEdit(text, {
              kind: "attribute",
              nodes: [inner.partNode],
              name: "data-name",
              value: name,
            })?.text ?? undefined),
      refused: "The component changed meanwhile, so the change was not written.",
    },
  };
}

/** Every change an instance makes inside it taken away: it draws as its component does again. */
export function resetEdits(tree: ScreenTree, instance: NodeId): ReadonlyArray<ScreenEdit> {
  const sets = (tree.nodes.get(instance)?.children ?? []).filter(
    (child) => tree.nodes.get(child)?.tag === SET_TAG,
  );
  return sets.length === 0 ? [] : [{ kind: "remove", nodes: sets }];
}

/**
 * The screen's tree with the selected elements inside instances added, as their components draw
 * them (its words as the instance shows them), so every surface that reads a node reads these.
 */
export function withInnerNodes(
  store: DesignSessionStore,
  screen: string,
  tree: ScreenTree,
  nodes: ReadonlyArray<NodeId>,
): ScreenTree {
  const inners = nodes.filter((node) => node.includes("/") && !tree.nodes.has(node));
  if (inners.length === 0) return tree;
  const all = new Map(tree.nodes);
  for (const node of inners) {
    const inner = innerElement(store.getState(), screen, node);
    const own = inner ? store.getState().tree(inner.part)?.nodes.get(inner.partNode) : undefined;
    if (!inner || !own) continue;
    all.set(node, {
      ...own,
      id: node,
      parent: inner.instance,
      children: [],
      text: own.text === null ? null : inner.words,
    });
  }
  return { ...tree, nodes: all };
}
