/**
 * What the left menu's Mate rows decide on their own: how long a Mate has been
 * at it, what a key does on its row, and what its empty place offers.
 */
import type { MenuTreeState } from "@t3tools/client-runtime/data";
import type { mateEnvironmentsEmptyReason } from "@t3tools/client-runtime/zerops";

import type { AddMateDoor } from "../../zerops/addMateDoor";
import { placeStateWord, type ProductionChip } from "./SidebarProductionChip.logic";

/** What a key does on a Mate's row: j and k move, x stops it, e marks it read or unread. */
type SidebarMateKeyAction = "next" | "previous" | "stop" | "unread";

export function sidebarMateKey(input: {
  readonly key: string;
  readonly modified: boolean;
}): SidebarMateKeyAction | undefined {
  if (input.modified) return undefined;
  switch (input.key) {
    case "j":
      return "next";
    case "k":
      return "previous";
    case "x":
    case "X":
      return "stop";
    case "e":
    case "E":
      return "unread";
    default:
      return undefined;
  }
}

/** What the menu's empty place draws: "No Mate yet", and New project under it. */
export type MenuEmptyOffer =
  | { readonly kind: "nothing" }
  | { readonly kind: "line" }
  | { readonly kind: "new-project" }
  | { readonly kind: "new-project-off"; readonly why: string };

/**
 * What a whole list that draws no Mate offers: the organization's New project, by its door. With no
 * project at all the top row's + is the one thing to do, and where HQ refuses the organization the
 * menu's head already says its refusal: there it draws nothing.
 */
export function menuEmptyOffer(input: {
  readonly reason: NonNullable<ReturnType<typeof mateEnvironmentsEmptyReason>>;
  readonly state: MenuTreeState;
  readonly door: AddMateDoor;
}): MenuEmptyOffer {
  if (input.reason === "no-projects" || input.state !== "known") return { kind: "nothing" };
  switch (input.door.kind) {
    case "offered":
      return { kind: "new-project" };
    case "off":
      return { kind: "new-project-off", why: input.door.why };
    case "none":
    case "unknown":
      return { kind: "line" };
  }
}

/** The project order shortcut belongs to a focused project. Option–Down still jumps to an ask. */
export function projectMoveKey(input: {
  readonly key: string;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
}): "up" | "down" | undefined {
  if (!input.altKey || !input.shiftKey || input.ctrlKey || input.metaKey) return undefined;
  if (input.key === "ArrowUp") return "up";
  if (input.key === "ArrowDown") return "down";
  return undefined;
}

/** An open project starts with five rows, in the same order as its full list. */
export function projectMateRows<T>(rows: ReadonlyArray<T>, expanded: boolean) {
  const overflow = Math.max(0, rows.length - 5);
  return { visible: expanded || overflow === 0 ? rows : rows.slice(0, 5), overflow };
}

/** The project row says the most urgent place trouble in words. */
export function projectPlaceTrouble(
  production: ProductionChip | undefined,
  stages: ReadonlyArray<ProductionChip | undefined>,
): string | undefined {
  for (const chip of [production, ...stages]) {
    if (chip === undefined) continue;
    const { state, label, git } = chip;
    if (git?.blocked || git?.standing === "partly" || git?.standing === "refused") {
      return "Push needs attention";
    }
    const place = label === "prod" ? "Production" : "Stage";
    if (state === "failed") {
      const word = placeStateWord(label, state);
      return label === "prod" ? word : `${place} · ${word}`;
    }
    if (state === "down" || state === "stopped") {
      return `${place} · ${placeStateWord(label, state)}`;
    }
  }
  return undefined;
}
