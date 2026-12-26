/**
 * How this browser likes its projects ordered — the menu's order press
 * (`SidebarOrderButton`), Settings' *Mates by*, the `/zerops` projects page and
 * the left sidebar tree read the same value, live, so switching it in one place turns every surface around
 * together.
 *
 * A per-viewer convenience, not product state: it lives in this browser's
 * `localStorage` alone, under the signed-in account's key, is never sent
 * anywhere. Unavailable storage uses the default.
 *
 * *Custom* is the viewer's own arrangement of their projects: the group ids in
 * the order they put them, kept beside the mode. Choosing it keeps the order
 * on screen as its starting point, and moving a project from any other order
 * chooses it — the person asked for that project to stand somewhere else, and
 * no other order would keep it there.
 *
 * *Last activity* puts the project whose Mates last did something first. It
 * moves projects as their Mates work, so a list under the pointer holds still
 * until the pointer leaves it: nothing jumps out from under a click.
 */
import { ForwardCompatibleArray } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import type { ZeropsProjectOrder } from "@t3tools/client-runtime/zerops";
import { useCallback, useMemo } from "react";

import { storedValue } from "../lib/storedState";
import { onAccountLifetimeClose } from "./accountLifetime";

export const PROJECT_ORDER_STORAGE_KEY = "mate:zerops:project-order";
const PROJECT_CUSTOM_ORDER_STORAGE_KEY = "mate:zerops:project-custom-order";

/** Newest first unless the viewer chose otherwise (the owner, 2026-09-24). */
export const DEFAULT_PROJECT_ORDER: ZeropsProjectOrder = "newest";
const NO_CUSTOM_ORDER: ReadonlyArray<string> = [];

export const ProjectOrderSchema = Schema.Literals(["newest", "name", "activity", "custom"]);
const projectOrderPreference = storedValue(
  PROJECT_ORDER_STORAGE_KEY,
  ProjectOrderSchema,
  DEFAULT_PROJECT_ORDER,
);
const projectCustomOrderPreference = storedValue(
  PROJECT_CUSTOM_ORDER_STORAGE_KEY,
  ForwardCompatibleArray(Schema.String),
  NO_CUSTOM_ORDER,
);

/** The four orders, in the words every surface that offers them says them. */
const PROJECT_ORDER_CHOICES: ReadonlyArray<{
  readonly value: ZeropsProjectOrder;
  readonly label: string;
}> = [
  { value: "activity", label: "Last activity" },
  { value: "name", label: "Name" },
  { value: "newest", label: "Created" },
  { value: "custom", label: "Your order" },
];

/**
 * The one order both surfaces read and the page's sort control writes —
 * `storedValue`'s `storage` and same-tab change events keep every reader
 * in the same state without any one of them owning it. A stored value that
 * no longer decodes (the removed *Next step first*) reads as the default.
 */
function useProjectOrderPreference(): readonly [
  ZeropsProjectOrder,
  (next: ZeropsProjectOrder) => void,
] {
  return projectOrderPreference.useValue();
}

/** What `buildCanonicalGroupTree` is given: the order, and in *Custom* the arrangement. */
export interface ProjectOrderOptions {
  readonly order: ZeropsProjectOrder;
  readonly customOrder?: ReadonlyArray<string>;
}

function projectOrderOptionsOf(
  order: ZeropsProjectOrder,
  customOrder: ReadonlyArray<string>,
): ProjectOrderOptions {
  return order === "custom" ? { order, customOrder } : { order };
}

/**
 * `order` with `id` taken out and put back at `to` — clamped to the list, so
 * a place past either end is that end. An id the order does not hold leaves
 * it as it is: there is nothing of it to move.
 */
function movedInOrder(order: ReadonlyArray<string>, id: string, to: number): ReadonlyArray<string> {
  const from = order.indexOf(id);
  if (from === -1) return order;
  const rest = order.filter((entry) => entry !== id);
  const at = Math.max(0, Math.min(rest.length, to));
  return [...rest.slice(0, at), id, ...rest.slice(at)];
}

/**
 * `order` with `id` put in front of `beforeId`, or last where `beforeId` is
 * `null` or not in the order. The surfaces move a project among the ones
 * they draw, so the place is named by a neighbour, never by an index into a
 * list that holds projects nobody sees.
 */
export function movedBefore(
  order: ReadonlyArray<string>,
  id: string,
  beforeId: string | null,
): ReadonlyArray<string> {
  if (beforeId === id) return order;
  const rest = order.filter((entry) => entry !== id);
  const at = beforeId === null ? -1 : rest.indexOf(beforeId);
  return movedInOrder(order, id, at === -1 ? rest.length : at);
}

/** Every reader of the order, and the two ways it changes. */
interface ProjectOrderControl extends ProjectOrderOptions {
  /**
   * Chooses an order. *Custom* starts from `onScreen` — the order the viewer
   * is looking at — whatever arrangement was kept from before.
   */
  readonly choose: (next: ZeropsProjectOrder, onScreen: ReadonlyArray<string>) => void;
  /**
   * Puts one project in front of `beforeId` (last for `null`) in `onScreen`,
   * which makes the order *Custom*.
   */
  readonly move: (
    groupId: string,
    beforeId: string | null,
    onScreen: ReadonlyArray<string>,
  ) => void;
}

export function useProjectOrder(): ProjectOrderControl {
  const [order, setOrder] = useProjectOrderPreference();
  const [customOrder, setCustomOrder] = projectCustomOrderPreference.useValue();
  const choose = useCallback(
    (next: ZeropsProjectOrder, onScreen: ReadonlyArray<string>) => {
      if (next === "custom") setCustomOrder([...onScreen]);
      setOrder(next);
    },
    [setCustomOrder, setOrder],
  );
  const move = useCallback(
    (groupId: string, beforeId: string | null, onScreen: ReadonlyArray<string>) => {
      setCustomOrder([...movedBefore(onScreen, groupId, beforeId)]);
      if (order !== "custom") setOrder("custom");
    },
    [order, setCustomOrder, setOrder],
  );
  return { ...projectOrderOptionsOf(order, customOrder), choose, move };
}

/** What a surface builds its group tree with, and nothing it would have to memoize. */
export function useProjectOrderOptions(): ProjectOrderOptions {
  const { order, customOrder } = useProjectOrder();
  return useMemo(
    () => (customOrder === undefined ? { order } : { order, customOrder }),
    [order, customOrder],
  );
}

/**
 * The order the left menu last stood its projects in, by group id, those its
 * scope leaves out among them — what choosing *Custom* starts from, since what
 * offers the choice draws no projects of its own. The tree writes it on every render that changes it; nothing else does.
 */
let menuProjectOrder: ReadonlyArray<string> = NO_CUSTOM_ORDER;
onAccountLifetimeClose(() => {
  menuProjectOrder = NO_CUSTOM_ORDER;
});

export function rememberMenuProjectOrder(groupIds: ReadonlyArray<string>): void {
  menuProjectOrder = groupIds;
}

/**
 * *Mates by*, as every surface that offers it reads and changes it (the menu's head, Settings): the
 * order chosen, the orders there are, and the choice of one, which starts *Custom* from the order
 * the menu stands in.
 */
export function useMatesBy() {
  const { order, choose: chooseFrom } = useProjectOrder();
  const choose = useCallback(
    (next: ZeropsProjectOrder) => chooseFrom(next, menuProjectOrder),
    [chooseFrom],
  );
  return { value: order, options: PROJECT_ORDER_CHOICES, choose };
}
