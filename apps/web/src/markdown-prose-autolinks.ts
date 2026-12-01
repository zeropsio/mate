/**
 * GFM links an address written bare in prose (`www.…`, `https://…`, an e-mail). Its parser
 * accepts one after any punctuation and `www.` with no host after it, so `/var/www.` drew a link
 * to `http://www` on `www`. This puts each bare address it found back into the words unless it
 * is one by the prose rule (`isProseAddress`). A link written as `[words](…)` or `<…>` is the
 * writer's and stays.
 */
import { isProseAddress } from "@t3tools/shared/proseWord";

interface MarkdownAstNode {
  type: string;
  value?: string;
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

export function remarkProseAutolinks() {
  return (tree: MarkdownAstNode, file: { value: unknown }) => {
    holdToProse(tree, String(file.value));
  };
}
