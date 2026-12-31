/**
 * The element of a page an agent's read stands for (`ReadPlace`): the first element that starts on
 * the lines it reads (else the one those lines lie in), the one holding the first match of the
 * words it searched for, the first the look's selector matches, a component's first use, the one
 * holding the first of a running write's words that stands on the page. Null for
 * a read of the page whole, or a place the page no longer holds: nothing is guessed. Pure.
 */
import type { NodeId, ScreenNode, ScreenTree } from "@t3tools/shared/design/model";

import type { DesignHand } from "../source";

/** Where each line starts in the text, line 1 first. */
const lineStarts = (text: string): number[] => {
  const starts = [0];
  for (let at = text.indexOf("\n"); at !== -1; at = text.indexOf("\n", at + 1)) starts.push(at + 1);
  return starts;
};

/** The innermost element of the body holding the text at `offset`. */
function holding(tree: ScreenTree, offset: number): ScreenNode | null {
  let found: ScreenNode | null = null;
  for (const node of tree.nodes.values()) {
    if (node.id === tree.body || offset < node.range[0] || offset >= node.range[1]) continue;
    if (found === null || node.range[1] - node.range[0] < found.range[1] - found.range[0])
      found = node;
  }
  return found;
}

/** One simple selector, the last of a compound one: a tag, an id, classes, attributes. */
function matcher(selector: string): ((node: ScreenNode) => boolean) | null {
  // After the last combinator outside brackets: `[data-name="The hour"]` holds a space.
  let from = 0;
  let depth = 0;
  const whole = selector.trim();
  for (let at = 0; at < whole.length; at += 1) {
    const char = whole[at]!;
    if (char === "[") depth += 1;
    else if (char === "]") depth -= 1;
    else if (depth === 0 && /[\s>+~]/u.test(char)) from = at + 1;
  }
  const last = whole.slice(from);
  const parts = /^([a-z][\w-]*)?((?:#[\w-]+|\.[\w-]+|\[[^\]]+\])*)$/iu.exec(last);
  if (parts === null || last === "") return null;
  const tag = parts[1]?.toLowerCase();
  const tests: Array<(node: ScreenNode) => boolean> = [];
  if (tag !== undefined) tests.push((node) => node.tag === tag);
  for (const [whole] of (parts[2] ?? "").matchAll(/#[\w-]+|\.[\w-]+|\[[^\]]+\]/gu)) {
    if (whole.startsWith("#")) tests.push((node) => node.attributes.get("id") === whole.slice(1));
    else if (whole.startsWith("."))
      tests.push((node) =>
        (node.attributes.get("class") ?? "").split(/\s+/u).includes(whole.slice(1)),
      );
    else {
      const attribute = /^\[\s*([\w-]+)\s*(?:=\s*(['"]?)(.*?)\2)?\s*\]$/u.exec(whole);
      if (attribute === null) return null;
      const [, name, , value] = attribute;
      tests.push((node) =>
        value === undefined ? node.attributes.has(name!) : node.attributes.get(name!) === value,
      );
    }
  }
  return tests.length === 0 ? null : (node) => tests.every((test) => test(node));
}

/** The page's elements in the order they are written. */
const inOrder = (tree: ScreenTree): ScreenNode[] =>
  [...tree.nodes.values()]
    .filter((node) => node.id !== tree.body)
    .toSorted((a, b) => a.range[0] - b.range[0]);

export function readNode(
  text: string,
  tree: ScreenTree,
  place: NonNullable<DesignHand["reading"]>,
): NodeId | null {
  switch (place.kind) {
    case "whole":
      return null;
    case "lines": {
      const starts = lineStarts(text);
      const from = starts[place.first - 1];
      if (from === undefined) return null;
      const to = starts[place.last] ?? text.length;
      const first = inOrder(tree).find((node) => node.range[0] >= from && node.range[0] < to);
      return (first ?? holding(tree, from))?.id ?? null;
    }
    case "pattern": {
      let at = -1;
      try {
        at = text.search(new RegExp(place.pattern, "u"));
      } catch {
        at = text.indexOf(place.pattern);
      }
      return at < 0 ? null : (holding(tree, at)?.id ?? null);
    }
    case "selector": {
      const matches = matcher(place.selector);
      return matches === null ? null : (inOrder(tree).find(matches)?.id ?? null);
    }
    case "part":
      return inOrder(tree).find((node) => node.tag === `x-${place.part}`)?.id ?? null;
    case "near": {
      // The first of its words that stands on the page, strongest first: a section new to it
      // stands nowhere yet.
      for (const words of place.words) {
        const at = text.indexOf(words);
        const node = at < 0 ? null : holding(tree, at);
        if (node) return node.id;
      }
      return null;
    }
  }
}
