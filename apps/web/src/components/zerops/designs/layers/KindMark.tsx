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
  CircleIcon,
  HexagonIcon,
  RectangleHorizontalIcon,
  SplineIcon,
  SquaresExcludeIcon,
  SquaresIntersectIcon,
  SquaresSubtractIcon,
  SquaresUniteIcon,
  StarIcon,
  type LucideIcon,
} from "lucide-react";

import type { DrawnMark, LayerKind } from "@t3tools/shared/design/model";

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

/** A drawn thing's own: a joined shape by the way it joins (as Join shows it), a shape by its own. */
const DRAWN_ICONS: Readonly<Record<DrawnMark, LucideIcon>> = {
  unite: SquaresUniteIcon,
  subtract: SquaresSubtractIcon,
  intersect: SquaresIntersectIcon,
  exclude: SquaresExcludeIcon,
  rectangle: RectangleHorizontalIcon,
  ellipse: CircleIcon,
  polygon: HexagonIcon,
  star: StarIcon,
  path: SplineIcon,
};

/** A component's mark wears its own violet, as its name does: an instance is no plain frame. */
export function KindMark({
  kind,
  drawn = null,
}: {
  readonly kind: MarkKind;
  readonly drawn?: DrawnMark | null;
}) {
  const Icon = drawn === null ? ICONS[kind] : DRAWN_ICONS[drawn];
  return (
    <Icon
      aria-hidden
      className={`size-3.5 shrink-0 ${kind === "component" ? "text-component" : "text-icon-muted"}`}
    />
  );
}
