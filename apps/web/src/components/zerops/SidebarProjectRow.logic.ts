/**
 * The menu's unit is the project (the owner, 2026-10-12: "the unit would be project, but one mate =
 * project would look like a mate named with project and name and when more it would be project
 * and it would expand instead of going to detail (or expanding and going to detail if only one of
 * the mates is yours)").
 *
 * A project with one visible Mate is that Mate's row, "Project · Mate". With several, one row
 * shares their faces and opens their rows. With no visible Mate, including under Mine, the
 * project stands alone. The project page button ends its row in each case.
 * What needs the viewer rises to the project's row: the asking face leads and the line says the ask.
 *
 * Pure: no React, no store, no clock.
 */

import { onlyOwnMate } from "@t3tools/client-runtime/data";

import { movedBefore } from "../../zerops/projectOrderPreference";

/** What a project is in the menu: one Mate's row, a group of Mates, or the project alone. */
type ProjectRowKind = "solo" | "group" | "bare";

/** `mates`: its Mates the menu lists, those being created included. */
export function projectRowKind(input: { readonly mates: number }): ProjectRowKind {
  if (input.mates === 0) return "bare";
  return input.mates === 1 ? "solo" : "group";
}

interface GroupMate {
  readonly projectId: string;
  /** The viewer's own, as the menu's Mine holds it. */
  readonly mine: boolean;
  /** When it was made; unknown sorts after the dated ones, by name. */
  readonly createdAt: string | undefined;
  readonly name: string;
}

function madeAt(mate: GroupMate): number {
  const at = mate.createdAt === undefined ? Number.NaN : Date.parse(mate.createdAt);
  return Number.isFinite(at) ? at : Number.POSITIVE_INFINITY;
}

/**
 * A group's Mates in the order its open rows stand: the viewer's first, then colleagues', each in
 * the order they were made — never by what they did, so nothing under an open project moves for
 * work.
 */
export function groupMateOrder<M extends GroupMate>(mates: ReadonlyArray<M>): ReadonlyArray<M> {
  return mates.toSorted(
    (left, right) =>
      Number(right.mine) - Number(left.mine) ||
      madeAt(left) - madeAt(right) ||
      left.name.localeCompare(right.name, "en") ||
      left.projectId.localeCompare(right.projectId, "en"),
  );
}

/**
 * The rows' order as drawn, `drawn` the last: while `held` — the pointer over the list — a row
 * keeps its place, so a press lands on the row it was aimed at (the owner, 2026-10-27: aiming at Jago
 * opened Dara). A row that leaves still leaves, and one that comes in stands after the row it
 * follows in `next`; only a new ranking waits, until nothing is held.
 */
export function heldOrder(
  drawn: ReadonlyArray<string>,
  next: ReadonlyArray<string>,
  held: boolean,
): ReadonlyArray<string> {
  if (!held || drawn.length === 0) return next;
  const coming = new Set(next);
  const shown = drawn.filter((key) => coming.has(key));
  const placed = new Set(shown);
  next.forEach((key, at) => {
    if (placed.has(key)) return;
    const after = at === 0 ? undefined : next[at - 1];
    shown.splice(after === undefined ? 0 : shown.indexOf(after) + 1, 0, key);
    placed.add(key);
  });
  return shown.length === next.length && shown.every((key, at) => key === next[at]) ? next : shown;
}

/** For menu ordering and presses, an unknown owner and every coming Mate count as the viewer's. */
export function viewerMates(
  members: ReadonlyArray<{
    readonly projectId: string;
    readonly owner: { readonly isViewer: boolean } | undefined;
  }>,
  personFacts: Readonly<Record<string, { readonly mine?: boolean | undefined }>>,
  coming: ReadonlyArray<{ readonly projectId: string }>,
): ReadonlyArray<string> {
  return [
    ...members
      .filter(({ projectId, owner }) => personFacts[projectId]?.mine ?? owner?.isViewer ?? true)
      .map(({ projectId }) => projectId),
    ...coming.map(({ projectId }) => projectId),
  ];
}

/**
 * A press on a group's row: a folded group opens — and where exactly one of its Mates is the
 * viewer's, that Mate opens with it, unless the group was folded around the conversation open
 * now, which stays; an open group folds, and the conversation stays.
 */
export function groupRowPress(input: {
  readonly open: boolean;
  /** The group's Mates that are the viewer's. */
  readonly mine: ReadonlyArray<string>;
  /** It is folded around the conversation open now (`groupHoldsCurrent`). */
  readonly current: boolean;
}): { readonly open: boolean; readonly select: string | undefined } {
  if (input.open) return { open: false, select: undefined };
  if (input.current) return { open: true, select: undefined };
  return { open: true, select: onlyOwnMate(input.mine) };
}

/** A folded group stands for the open conversation of one of its Mates: its row wears the mark. */
export function groupHoldsCurrent(input: {
  readonly open: boolean;
  readonly mates: ReadonlyArray<string>;
  readonly active: string | undefined;
}): boolean {
  return !input.open && input.active !== undefined && input.mates.includes(input.active);
}

/** What a key does on a row of the menu. */
type ProjectRowKeyAction = "next" | "previous" | "open" | "into" | "fold" | "out";

/**
 * The list's keys: ↓ or j to the next row, ↑ or k to the one before; on a group, → opens it and,
 * open, steps into its first Mate, ← folds it; on a Mate inside a group, ← steps out to it.
 */
export function projectRowKey(input: {
  readonly key: string;
  readonly modified: boolean;
  readonly kind: "solo" | "group" | "kid" | "bare";
  readonly open: boolean;
}): ProjectRowKeyAction | undefined {
  if (input.modified) return undefined;
  switch (input.key) {
    case "ArrowDown":
    case "j":
      return "next";
    case "ArrowUp":
    case "k":
      return "previous";
    case "ArrowRight":
      if (input.kind !== "group") return undefined;
      return input.open ? "into" : "open";
    case "ArrowLeft":
      if (input.kind === "kid") return "out";
      return input.kind === "group" && input.open ? "fold" : undefined;
    default:
      return undefined;
  }
}

/**
 * What a key on a project's row does to the project order: Alt+Shift+↑ or ↓ moves it one place
 * among the projects `drawn` and makes the order *Custom*, written from the whole `order`, so the
 * projects the scope leaves out keep their places; any other key, or a move past either end,
 * leaves the order as it is. Plain ⌥↓ stays the walk to the next Mate that waits (`waitingNextKey`), on
 * a project's row too.
 */
export function projectKeyMove(
  event: {
    readonly key: string;
    readonly altKey: boolean;
    readonly ctrlKey: boolean;
    readonly metaKey: boolean;
    readonly shiftKey: boolean;
  },
  projects: {
    /** The projects the menu draws, in its order. */
    readonly drawn: ReadonlyArray<string>;
    /** Every project in the menu's order, the drawn ones among them. */
    readonly order: ReadonlyArray<string>;
  },
  groupId: string,
): { readonly order: "custom"; readonly customOrder: ReadonlyArray<string> } | undefined {
  if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey) return undefined;
  const { drawn, order } = projects;
  const at = drawn.indexOf(groupId);
  if (at === -1) return undefined;
  // What it lands in front of: the drawn neighbour above, or whatever follows the drawn neighbour
  // below (`null`: last).
  let before: string | null;
  if (event.key === "ArrowUp") {
    if (at === 0) return undefined;
    before = drawn[at - 1] ?? null;
  } else if (event.key === "ArrowDown") {
    const below = drawn[at + 1];
    if (below === undefined) return undefined;
    before = order[order.indexOf(below) + 1] ?? null;
  } else return undefined;
  return { order: "custom", customOrder: movedBefore(order, groupId, before) };
}
