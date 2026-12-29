/**
 * An agent's write that says a page anew: judged at its take, where its base is known, and marked
 * on its step with what that base held, so every fold lets the later of two such writes stand
 * alone. Pure.
 */
import type { IdText, Op } from "@t3tools/shared/design/ops";
import { designFileKind } from "@t3tools/shared/design/format";
import { elementOrder, readScreen } from "@t3tools/shared/design/tree";

/** Tags that draw a picture of their own: kept, they are something of the base the write keeps. */
const PICTURES = new Set(["img", "picture", "svg", "video", "canvas", "iframe"]);

/**
 * Whether a write of `file` diffed on `base` as `ops` says the page anew: it puts something in,
 * and everything of the base it keeps unchanged holds no words and no picture (the body, empty
 * frames). A kept header with its title, or a write that edits one part, is not: those fold by id.
 */
export const saysAnew = (file: string, base: IdText | null, ops: ReadonlyArray<Op>): boolean => {
  if (base === null || designFileKind(file) !== "screen") return false;
  if (!ops.some((op) => op.op === "insert")) return false;
  const gone = new Set(ops.flatMap((op) => (op.op === "delete" ? [op.id, ...op.ids] : [])));
  const changed = new Set(
    ops.flatMap((op) =>
      op.op !== "insert" && op.op !== "delete" && "id" in op && typeof op.id === "string"
        ? [op.id]
        : [],
    ),
  );
  const tree = readScreen(base.text);
  return elementOrder(tree).every((node, at) => {
    const id = base.ids.get(at);
    if (id === undefined || gone.has(id) || changed.has(id)) return true;
    const element = tree.nodes.get(node)!;
    const words = element.mixed === true || (element.text ?? "").trim() !== "";
    return !words && !PICTURES.has(element.tag);
  });
};
