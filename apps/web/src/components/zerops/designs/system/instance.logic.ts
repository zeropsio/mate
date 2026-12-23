/**
 * What an instance changes of its component: props set away from their default, and its own look
 * (its `class` and `style` land on the component's root). Each can be taken back alone, all at
 * once, or pushed into the component, which every instance then shows.
 */
import type { DesignPart, NodeId, ScreenEdit, ScreenNode } from "@t3tools/shared/design/model";
import { classReplaces, classSets, partWords } from "@t3tools/shared/design/parts";
import { readScreen } from "@t3tools/shared/design/tree";

import type { FileChange } from "../designSession";

/** The looks an instance may change, in the inspector's words, each with the properties it covers. */
const LOOKS: ReadonlyArray<{ readonly word: string; readonly properties: ReadonlyArray<string> }> =
  [
    {
      word: "Size",
      properties: ["width", "height", "min-width", "max-width", "min-height", "max-height"],
    },
    {
      word: "Place",
      properties: [
        "margin",
        "margin-top",
        "margin-right",
        "margin-bottom",
        "margin-left",
        "left",
        "top",
        "position",
        "rotate",
      ],
    },
    {
      word: "Padding",
      properties: ["padding", "padding-top", "padding-right", "padding-bottom", "padding-left"],
    },
    {
      word: "Layout",
      properties: [
        "display",
        "flex-direction",
        "flex-wrap",
        "gap",
        "justify-content",
        "align-items",
        "grid-template-columns",
      ],
    },
    {
      word: "Type",
      properties: [
        "font-family",
        "font-size",
        "font-weight",
        "line-height",
        "letter-spacing",
        "text-align",
        "text-transform",
        "text-decoration-line",
      ],
    },
    { word: "Text colour", properties: ["color"] },
    { word: "Fill", properties: ["background-color", "background-image"] },
    { word: "Stroke", properties: ["border-width", "border-color", "border-style"] },
    {
      word: "Corners",
      properties: [
        "border-radius",
        "border-top-left-radius",
        "border-top-right-radius",
        "border-bottom-right-radius",
        "border-bottom-left-radius",
      ],
    },
    { word: "Effects", properties: ["box-shadow", "filter", "backdrop-filter"] },
    { word: "Layer", properties: ["opacity", "mix-blend-mode"] },
  ];

export type InstanceChange =
  | {
      readonly kind: "prop";
      readonly name: string;
      readonly value: string;
      readonly fallback: string;
    }
  | {
      readonly kind: "look";
      readonly word: string;
      /** The CSS properties it covers: taking it back takes these away from the instance. */
      readonly properties: ReadonlyArray<string>;
      /** The instance's own classes and declarations that make it. */
      readonly classes: ReadonlyArray<string>;
      readonly styles: ReadonlyArray<string>;
    }
  | {
      /** Something inside the instance it changes alone (an `x-set`), by the element's name. */
      readonly kind: "inside";
      readonly name: string;
      readonly words: string | null;
      /** The set itself: taking it back removes it. */
      readonly set: NodeId;
    };

const declarationsOf = (style: string) =>
  style
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.includes(":"))
    .map((part) => ({
      property: part.slice(0, part.indexOf(":")).trim().toLowerCase(),
      text: part,
    }));

/**
 * What an instance changes of its component, props first, then its looks in the inspector's order,
 * then what it changes inside (its `sets`, the `x-set` children it holds).
 */
export function instanceChanges(
  node: ScreenNode,
  part: DesignPart,
  theme: string | null,
  sets: ReadonlyArray<ScreenNode> = [],
): ReadonlyArray<InstanceChange> {
  const props = part.props.flatMap((prop): InstanceChange[] => {
    const value = node.attributes.get(prop.name);
    return value === undefined || value === prop.fallback
      ? []
      : [{ kind: "prop", name: prop.name, value, fallback: prop.fallback }];
  });
  const classes = (node.attributes.get("class") ?? "")
    .split(/\s+/u)
    .filter((token) => token !== "");
  const styles = declarationsOf(node.attributes.get("style") ?? "");
  const looks = LOOKS.flatMap((look): InstanceChange[] => {
    const own = classes.filter((token) =>
      look.properties.some((property) => classSets(theme, token, property)),
    );
    const declared = styles.filter((each) => look.properties.includes(each.property));
    return own.length === 0 && declared.length === 0
      ? []
      : [
          {
            kind: "look",
            word: look.word,
            properties: look.properties,
            classes: own,
            styles: declared.map((each) => each.text),
          },
        ];
  });
  const inside = sets.flatMap((set): InstanceChange[] => {
    const name = set.attributes.get("name");
    return name === undefined ? [] : [{ kind: "inside", name, words: set.text, set: set.id }];
  });
  return [...props, ...looks, ...inside];
}

/** The words a change is listed with: `Tone: clay`, `Corners`. */
export const changeWords = (change: InstanceChange): string => {
  if (change.kind === "look") return change.word;
  if (change.kind === "inside")
    return change.words === null || change.words.trim() === ""
      ? change.name
      : `${change.name}: ${change.words.trim()}`;
  // A prop bound to a variable follows it: said by the variable's name, never its code.
  const followed = /^var\(\s*--([\w-]+)\s*\)$/u.exec(change.value)?.[1];
  return followed === undefined
    ? `${partWords(change.name)}: ${change.value}`
    : `${partWords(change.name)} follows ${followed.replaceAll("-", " ")}`;
};

/** One change taken back: a prop to its default, a look to the component's own. */
export function takeBackEdit(node: ScreenNode, change: InstanceChange): ScreenEdit {
  if (change.kind === "prop") {
    return { kind: "attribute", nodes: [node.id], name: change.name, value: null };
  }
  if (change.kind === "inside") return { kind: "remove", nodes: [change.set] };
  return {
    kind: "style",
    nodes: [node.id],
    set: Object.fromEntries(change.properties.map((property) => [property, null])),
  };
}

export const takeBackAllEdits = (
  node: ScreenNode,
  changes: ReadonlyArray<InstanceChange>,
): ReadonlyArray<ScreenEdit> => changes.map((change) => takeBackEdit(node, change));

/**
 * The instance's changes pushed into its component: its props' values become their defaults, its
 * looks join the component's root (replacing what the root set the same way), and the instance
 * keeps none of them, so every instance shows them. One change of both files.
 */
export function pushedIntoComponent(input: {
  readonly node: ScreenNode;
  readonly part: DesignPart;
  readonly changes: ReadonlyArray<InstanceChange>;
  readonly theme: string | null;
}): { readonly edits: ReadonlyArray<ScreenEdit>; readonly file: FileChange } {
  const { node, part, changes, theme } = input;
  const looks = changes.filter((change) => change.kind === "look");
  const props = changes.filter((change) => change.kind === "prop");
  // In the instance's own order: as it wrote them.
  const looked = new Set(looks.flatMap((look) => look.classes));
  const pushed = (node.attributes.get("class") ?? "")
    .split(/\s+/u)
    .filter((token) => looked.has(token));
  const pushedStyles = looks.flatMap((look) => look.styles);
  const into = (text: string): string | undefined => {
    let out = text;
    // The template's own props take the instance's values as their defaults.
    for (const prop of props) {
      // A choice it was set to becomes the first, the default; a free word becomes the default word.
      const choices = part.props.find((each) => each.name === prop.name)?.choices ?? null;
      const written =
        choices === null
          ? prop.value
          : [prop.value, ...choices.filter((choice) => choice !== prop.value)].join(" | ");
      out = out.replace(
        new RegExp(`(<template\\b[^>]*\\s${prop.name}\\s*=\\s*)(["'])[^"']*\\2`, "iu"),
        `$1$2${written}$2`,
      );
    }
    const tree = readScreen(out);
    const root = tree.nodes.get(tree.nodes.get(tree.body)?.children[0] ?? "");
    if (root === undefined) return looks.length === 0 ? out : undefined;
    if (looks.length === 0) return out;
    const before = (root.attributes.get("class") ?? "")
      .split(/\s+/u)
      .filter((token) => token !== "");
    const kept = before.filter((token) => !pushed.some((own) => classReplaces(theme, token, own)));
    const classes = [...kept, ...pushed].join(" ");
    const start = out.slice(root.startTag[0], root.startTag[1]);
    let tag = /\sclass\s*=/iu.test(start)
      ? start.replace(/(\sclass\s*=\s*)(["'])[^"']*\2/iu, `$1$2${classes}$2`)
      : start.replace(/^<([\w-]+)/u, `<$1 class="${classes}"`);
    if (pushedStyles.length > 0) {
      const style = pushedStyles.join("; ");
      tag = /\sstyle\s*=/iu.test(tag)
        ? tag.replace(
            /(\sstyle\s*=\s*)(["'])([^"']*)\2/iu,
            (_, head: string, quote: string, own: string) =>
              `${head}${quote}${own.replace(/;?\s*$/u, "; ")}${style}${quote}`,
          )
        : tag.replace(/^<([\w-]+)/u, `<$1 style="${style}"`);
    }
    return out.slice(0, root.startTag[0]) + tag + out.slice(root.startTag[1]);
  };
  return {
    // What it changes inside stays its own: only what went into the component is taken back.
    edits: takeBackAllEdits(
      node,
      changes.filter((change) => change.kind !== "inside"),
    ),
    file: {
      file: part.file,
      apply: (text) => (text === null ? undefined : into(text)),
      refused: `${partWords(part.name)} could not take the changes.`,
    },
  };
}
