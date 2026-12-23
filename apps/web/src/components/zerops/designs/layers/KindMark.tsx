/**
 * What kind of thing a layer is, as the one small mark before its name: in the layers, and in the
 * inspector's head. A container's mark is its layout itself (a row, a column, a grid), so the list
 * says how the page is built without a word. The kind is read from the file (`naming.ts`).
 */
import {
  AppWindowIcon,
  Columns3Icon,
  ComponentIcon,
  ContrastIcon,
  FrameIcon,
  HeadingIcon,
  ImageIcon,
  LayoutGridIcon,
  LinkIcon,
  MinusIcon,
  Rows3Icon,
  ShapesIcon,
  SquareIcon,
  SquareMousePointerIcon,
  TableIcon,
  TextCursorInputIcon,
  TypeIcon,
  type LucideIcon,
} from "lucide-react";

import type { LayerKind } from "@t3tools/shared/design/model";

export type MarkKind = LayerKind | "screen";

const ICONS: Readonly<Record<MarkKind, LucideIcon>> = {
  screen: AppWindowIcon,
  component: ComponentIcon,
  picture: ImageIcon,
  icon: ShapesIcon,
  heading: HeadingIcon,
  text: TypeIcon,
  link: LinkIcon,
  button: SquareMousePointerIcon,
  field: TextCursorInputIcon,
  row: Columns3Icon,
  wrap: Columns3Icon,
  column: Rows3Icon,
  grid: LayoutGridIcon,
  table: TableIcon,
  group: FrameIcon,
  shape: SquareIcon,
  line: MinusIcon,
  mask: ContrastIcon,
};

/** A component's mark wears its own violet, as its name does: an instance is no plain frame. */
export function KindMark({ kind }: { readonly kind: MarkKind }) {
  const Icon = ICONS[kind];
  return (
    <Icon
      aria-hidden
      className={`size-3.5 shrink-0 ${kind === "component" ? "text-component" : "text-icon-muted"}`}
    />
  );
}
