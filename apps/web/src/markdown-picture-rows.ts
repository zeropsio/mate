/**
 * Pictures written one after another stand on one row: paragraphs that hold nothing but pictures
 * (and the spaces or line breaks between them), one after another, become one paragraph of those
 * pictures alone, which the chat renderer lays out side by side, wrapping where they do not fit
 * (`isPictureRow`). A picture with words beside it stays in its words.
 */

interface MarkdownAstNode {
  type?: string;
  value?: unknown;
  children?: MarkdownAstNode[];
}

const isBlank = (node: MarkdownAstNode) =>
  node.type === "break" ||
  (node.type === "text" && typeof node.value === "string" && node.value.trim() === "");

/** A paragraph of pictures alone: its pictures; `null` for any other node. */
function picturesOf(node: MarkdownAstNode): MarkdownAstNode[] | null {
  if (node.type !== "paragraph" || node.children === undefined) return null;
  const pictures = node.children.filter((child) => child.type === "image");
  return pictures.length > 0 &&
    node.children.every((child) => child.type === "image" || isBlank(child))
    ? pictures
    : null;
}

export function remarkPictureRows() {
  return (tree: MarkdownAstNode) => {
    const visit = (node: MarkdownAstNode) => {
      if (node.children === undefined) return;
      node.children.forEach(visit);
      const rows: MarkdownAstNode[] = [];
      for (const child of node.children) {
        const pictures = picturesOf(child);
        const last = rows.at(-1);
        const lastPictures = last === undefined ? null : picturesOf(last);
        if (pictures === null) rows.push(child);
        else if (last !== undefined && lastPictures !== null)
          last.children = [...lastPictures, ...pictures];
        else rows.push({ ...child, children: pictures });
      }
      node.children = rows;
    };
    visit(tree);
  };
}

/** A rendered paragraph whose content is two pictures or more and nothing else: a row of them. */
export function isPictureRow(
  node: { readonly children?: ReadonlyArray<{ type?: string; tagName?: string }> } | undefined,
): boolean {
  const children = node?.children ?? [];
  return (
    children.length > 1 &&
    children.every((child) => child.type === "element" && child.tagName === "img")
  );
}
