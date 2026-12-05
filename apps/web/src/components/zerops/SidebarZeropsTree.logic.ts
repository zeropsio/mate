/**
 * What the left menu's Mate rows decide on their own: how long a Mate has been
 * at it, what a key does on its row, and what its empty place offers.
 */
import type { MenuTreeState } from "@t3tools/client-runtime/data";
import type { mateEnvironmentsEmptyReason } from "@t3tools/client-runtime/zerops";

import type { AddMateDoor } from "../../zerops/addMateDoor";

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

/** One entry of a project heading's ···: an item, or the line between two groups. */
export type HeadingMenuEntry =
  | {
      readonly kind: "item";
      readonly label: string;
      readonly disabled: boolean;
      /** Why an item stands off, said on it. */
      readonly why?: string | undefined;
      /** It deletes: in red. */
      readonly destructive?: boolean;
      readonly act: () => void;
    }
  | { readonly kind: "separator" };

/**
 * The place a project's Addresses opens: its production, else its first stage, else its first
 * Mate's own project; `undefined` while it has none.
 */
export function addressesPlace(input: {
  readonly production: string | undefined;
  readonly stages: ReadonlyArray<string | undefined>;
  readonly mates: ReadonlyArray<string>;
}): string | undefined {
  return [input.production, ...input.stages, ...input.mates].find((id) => id !== undefined);
}

/**
 * A project heading's ··· (round 5): Fold, Add a Mate, Open project and its Board first — the
 * heading's own verbs, none of them on it at rest — then its Addresses where it has a place, Invite people for
 * someone who may bring people in (the project picked in the invitation), then moving it
 * among the others, then adding a stage or a production it lacks, and where projects are added.
 * The New Mate dialog opens over the view on screen: Add a Mate goes nowhere. A project without a
 * Mate starts one, and offers its Delete last of all, a line apart, in red (app-lifecycle.md).
 */
export function projectHeadingMenu(input: {
  readonly collapsed: boolean;
  /** Absent where the heading does not fold. */
  readonly onToggle: (() => void) | undefined;
  readonly onAddMate: (() => void) | undefined;
  /** The project has no Mate: adding one starts it (*Start a Mate*). */
  readonly startMate?: boolean;
  /** Opens the project's Delete dialog; absent where it has a Mate or the person may not delete. */
  readonly onDelete?: { readonly name: string; readonly act: () => void } | undefined;
  /** Opens *Add automated Mates* for the project; absent where HQ makes none or none may be added. */
  readonly onAddAutomatedMates?: (() => void) | undefined;
  /** Why the project takes no Mate now, known before the press (`newMateGate`); Add stands off. */
  readonly addMateWhy?: string | null | undefined;
  readonly onOpen: () => void;
  /** Opens the project's Board, on its own page (`/group/$groupId/board`). */
  readonly onBoard: () => void;
  /** Opens the addresses sheet for its place (`addressesPlace`); absent while it has none. */
  readonly onAddresses?: (() => void) | undefined;
  /** Opens the invitation with this project picked; absent for someone who may not invite. */
  readonly onInvite?: (() => void) | undefined;
  readonly reorder:
    | {
        readonly canMoveUp: boolean;
        readonly canMoveDown: boolean;
        readonly onMove: (direction: "up" | "down") => void;
      }
    | undefined;
  /** "Add stage", "Put it live": what the project lacks, each opening its form or its sheet. */
  readonly setUp: ReadonlyArray<{
    readonly label: string;
    readonly act: () => void;
    readonly disabled?: boolean;
  }>;
  readonly onBrowseProjects: () => void;
}): ReadonlyArray<HeadingMenuEntry> {
  const item = (label: string, act: () => void, disabled = false): HeadingMenuEntry => ({
    kind: "item",
    label,
    disabled,
    act,
  });
  const separator: HeadingMenuEntry = { kind: "separator" };
  const { reorder, onDelete } = input;
  const addLabel = input.startMate === true ? "Start a Mate" : "Add a project Mate";
  return [
    ...(input.onToggle === undefined
      ? []
      : [item(input.collapsed ? "Unfold" : "Fold", input.onToggle)]),
    ...(input.onAddMate === undefined
      ? []
      : input.addMateWhy == null
        ? [item(addLabel, input.onAddMate)]
        : [
            {
              kind: "item" as const,
              label: addLabel,
              disabled: true,
              why: input.addMateWhy,
              act: input.onAddMate,
            },
          ]),
    ...(input.onAddAutomatedMates === undefined
      ? []
      : input.addMateWhy == null
        ? [item("Add automated Mates…", input.onAddAutomatedMates)]
        : [
            {
              kind: "item" as const,
              label: "Add automated Mates…",
              disabled: true,
              why: input.addMateWhy,
              act: input.onAddAutomatedMates,
            },
          ]),
    item("Open project", input.onOpen),
    item("Board", input.onBoard),
    ...(input.onAddresses === undefined ? [] : [item("Addresses", input.onAddresses)]),
    ...(input.onInvite === undefined ? [] : [item("Invite people", input.onInvite)]),
    separator,
    // Only the moves its place allows: the top project has no Move up, an only one neither.
    ...(reorder === undefined || (!reorder.canMoveUp && !reorder.canMoveDown)
      ? []
      : [
          ...(reorder.canMoveUp ? [item("Move up", () => reorder.onMove("up"))] : []),
          ...(reorder.canMoveDown ? [item("Move down", () => reorder.onMove("down"))] : []),
          separator,
        ]),
    ...input.setUp.map(({ label, act, disabled }) => item(label, act, disabled)),
    item("All projects", input.onBrowseProjects),
    ...(onDelete === undefined
      ? []
      : [
          separator,
          {
            kind: "item" as const,
            label: `Delete ${onDelete.name}…`,
            disabled: false,
            destructive: true,
            act: onDelete.act,
          },
        ]),
  ];
}
