/**
 * What kind of thing a layer is, as the one small mark before its name: in the layers, and in the
 * inspector's head. Read from the element itself; nothing is stored.
 */
import {
  AppWindowIcon,
  ComponentIcon,
  FrameIcon,
  ImageIcon,
  SquareIcon,
  TypeIcon,
} from "lucide-react";

import type { ScreenNode } from "@t3tools/shared/design/model";
import { partNameOf } from "@t3tools/shared/design/parts";

export type LayerKind = "screen" | "component" | "picture" | "text" | "frame" | "shape";

const PICTURES = new Set(["img", "picture", "svg", "video", "canvas"]);

/** null: the screen itself. */
export function layerKindOf(node: ScreenNode | null): LayerKind {
  if (node === null) return "screen";
  if (partNameOf(node.tag) !== null) return "component";
  if (PICTURES.has(node.tag)) return "picture";
  // An element with nothing in it is typable too, and is a shape until words stand in it.
  const empty = node.children.length === 0 && (node.text ?? "").trim() === "";
  if (empty) return "shape";
  if (node.text !== null || node.typable) return "text";
  return "frame";
}

const ICONS = {
  screen: AppWindowIcon,
  component: ComponentIcon,
  picture: ImageIcon,
  text: TypeIcon,
  frame: FrameIcon,
  shape: SquareIcon,
} as const;

/** A component's mark wears the canvas's blue, as its instances do everywhere a design tool lists them. */
export function KindMark({ kind }: { readonly kind: LayerKind }) {
  const Icon = ICONS[kind];
  return (
    <Icon
      aria-hidden
      className={`size-3.5 shrink-0 ${kind === "component" ? "text-info" : "text-muted-foreground"}`}
    />
  );
}
