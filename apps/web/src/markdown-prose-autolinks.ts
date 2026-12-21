/**
 * GFM links an address written bare in prose (`www.…`, `https://…`, an e-mail). Its parser
 * accepts one after any punctuation and `www.` with no host after it, so `/var/www.` drew a link
 * to `http://www` on `www`. This puts each bare address it found back into the words unless it
 * is one by the prose rule (`isProseAddress`). A link written as `[words](…)` or `<…>` is the
 * writer's and stays.
 *
 * GFM finds no address written without its scheme or `www.`, which is how people write one
 * (`github.com/acme/app, postav ji`); the prose rule's `bareHostAddresses` finds those in the
 * words outside a link.
 */
import { bareHostAddresses, isProseAddress } from "@t3tools/shared/proseWord";

interface MarkdownAstNode {
  type: string;
  value?: string;
  url?: string;
  position?: { start: { offset?: number } };
  children?: MarkdownAstNode[];
}

const textOf = (node: MarkdownAstNode | undefined): string =>
  node?.type === "text" ? (node.value ?? "") : "";

/** A bare address carries no position (GFM's transform) or does not start with `[` or `<`. */
function isBareAddress(node: MarkdownAstNode, source: string): boolean {
  if (node.type !== "link") return false;
  const offset = node.position?.start.offset;
  return offset === undefined || !/[[<]/u.test(source[offset] ?? "");
}

function holdToProse(parent: MarkdownAstNode, source: string): void {
  const children = parent.children;
  if (!children) return;
  for (let index = 0; index < children.length; index += 1) {
    const node = children[index]!;
    if (!isBareAddress(node, source)) {
      holdToProse(node, source);
      continue;
    }
    const before = textOf(children[index - 1]);
    const words = (node.children ?? []).map(textOf).join("");
    const around = before + words + textOf(children[index + 1]);
    if (isProseAddress(around, before.length, before.length + words.length)) continue;
    // Back into the words: one text with its neighbours, so later readers see the whole run.
    const start = children[index - 1]?.type === "text" ? index - 1 : index;
    const end = children[index + 1]?.type === "text" ? index + 1 : index;
    children.splice(start, end - start + 1, { type: "text", value: around });
    index = start;
  }
}

/** Words with each address written without its scheme as a link to it. */
function linkedWords(value: string): MarkdownAstNode[] | null {
  const addresses = bareHostAddresses(value);
  if (addresses.length === 0) return null;
  const nodes: MarkdownAstNode[] = [];
  let cursor = 0;
  for (const { start, end, href } of addresses) {
    if (start > cursor) nodes.push({ type: "text", value: value.slice(cursor, start) });
    nodes.push({
      type: "link",
      url: href,
      children: [{ type: "text", value: value.slice(start, end) }],
    });
    cursor = end;
  }
  if (cursor < value.length) nodes.push({ type: "text", value: value.slice(cursor) });
  return nodes;
}

function linkBareHosts(parent: MarkdownAstNode): void {
  const children = parent.children;
  if (!children || parent.type === "link" || parent.type === "linkReference") return;
  for (let index = 0; index < children.length; index += 1) {
    const node = children[index]!;
    const linked = node.type === "text" ? linkedWords(node.value ?? "") : null;
    if (linked === null) {
      linkBareHosts(node);
      continue;
    }
    children.splice(index, 1, ...linked);
    index += linked.length - 1;
  }
}

export function remarkProseAutolinks() {
  return (tree: MarkdownAstNode, file: { value: unknown }) => {
    holdToProse(tree, String(file.value));
    linkBareHosts(tree);
  };
}
