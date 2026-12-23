/**
 * In a component's card, words that are one of its fields (`{label}`, alone or as the fallback of
 * its `<slot>`) stand for that field's default: typed in place, they set it on the component, and
 * every instance that names no words of its own follows.
 */
import type { NodeId, ScreenTree } from "@t3tools/shared/design/model";
import { nodeSource } from "@t3tools/shared/design/tree";

export interface ComponentField {
  /** The component's own element, which holds its fields' defaults. */
  readonly template: NodeId;
  readonly name: string;
  readonly value: string;
}

const OUTER = /^<[^>]*>([\s\S]*)<\/[a-z][\w-]*>$/u;
const FIELD = /^(?:<slot>\s*)?\{([\w-]+)\}(?:\s*<\/slot>)?$/u;

export function componentFieldOf(
  text: string,
  tree: ScreenTree,
  node: NodeId,
): ComponentField | null {
  const inner = OUTER.exec(nodeSource(text, tree, node).trim())?.[1];
  const name = inner === undefined ? undefined : FIELD.exec(inner.trim())?.[1];
  if (name === undefined) return null;
  const value = tree.nodes.get(tree.body)?.attributes.get(name);
  return value === undefined ? null : { template: tree.body, name, value };
}
