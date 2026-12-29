/**
 * What a corner's or a turning handle on the canvas writes: as the panel's rows write it, and as a
 * person who writes HTML would, the page's own classes (`rounded-*`, `rotate-*`) by the edit layer.
 */
import type { NodeId, ScreenEdit } from "@t3tools/shared/design/model";
import { readTokens } from "@t3tools/shared/design/tokens";

import type { Corner, HeldRadius } from "./geometry";

/** The theme's radii (`--radius-*`) in pixels, as a corner's pull catches them. */
export function themeRadii(
  theme: string | null,
): ReadonlyArray<{ readonly name: string; readonly px: number }> {
  return (theme === null ? [] : readTokens(theme).tokens).flatMap((token) => {
    if (!token.name.startsWith("--radius-")) return [];
    const length = /^(-?[\d.]+)(px|rem)$/u.exec(token.value.trim());
    if (length === null) return [];
    const px = Number(length[1]) * (length[2] === "rem" ? 16 : 1);
    return Number.isFinite(px) ? [{ name: token.name, px }] : [];
  });
}

const CORNER_PROPERTY: Readonly<Record<Corner, string>> = {
  nw: "border-top-left-radius",
  ne: "border-top-right-radius",
  se: "border-bottom-right-radius",
  sw: "border-bottom-left-radius",
};

/**
 * A corner's pull as the panel's corners write it: all four as one radius (none, where it is 0),
 * or with ⌥ that corner alone; a theme's radius by its name, full as Tailwind's round value.
 */
export function cornerEdit(
  nodes: ReadonlyArray<NodeId>,
  corner: Corner,
  alone: boolean,
  radius: HeldRadius,
): ScreenEdit {
  const value =
    radius.kind === "token"
      ? `var(${radius.name})`
      : radius.kind === "full"
        ? "9999px"
        : `${String(radius.px)}px`;
  if (alone) return { kind: "style", nodes, set: { [CORNER_PROPERTY[corner]]: value } };
  const cleared = Object.values(CORNER_PROPERTY).map((one) => [one, null] as const);
  const all = [
    "border-radius",
    radius.kind === "length" && radius.px === 0 ? null : value,
  ] as const;
  // The corners cleared first, then the four as one: a preview writes them in this order, and a
  // corner unset after the shorthand would hold the box square while it is pulled.
  return { kind: "style", nodes, set: Object.fromEntries([...cleared, all]) };
}

/** A turn as the panel's Rotation writes it: none where it is straight. */
export const turnEdit = (nodes: ReadonlyArray<NodeId>, angle: number): ScreenEdit => ({
  kind: "style",
  nodes,
  set: { rotate: angle === 0 ? null : `${String(angle)}deg` },
});
