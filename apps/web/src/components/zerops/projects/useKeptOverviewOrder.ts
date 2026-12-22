/**
 * The overview's cards in the order they first stood, kept for the tab's life (`keptOrder`): the
 * order is decided on what is known when the cards first draw, a wait read later marks its card in
 * place, and coming back to the overview finds every card where it was. Each organization and
 * filter keeps its own.
 */
import { useEffect, useMemo } from "react";

import { keptOrder } from "./projectsView.logic";

/** The order each organization's filter last drew, by `org/filter`: this tab's only. */
const drawnOrders = new Map<string, ReadonlyArray<string>>();

export function useKeptOverviewOrder<G>(
  /** The organization and filter the order belongs to; `null` keeps nothing. */
  key: string | null,
  /** The cards in the order the reads give now (`overviewOrder`). */
  desired: ReadonlyArray<G>,
  idOf: (group: G) => string,
): ReadonlyArray<G> {
  const ids = desired.map(idOf);
  const joined = ids.join(" ");
  const order = useMemo(
    () =>
      keptOrder(
        key === null ? undefined : drawnOrders.get(key),
        joined === "" ? [] : joined.split(" "),
      ),
    [key, joined],
  );
  useEffect(() => {
    // Nothing drawn yet decides nothing: the first cards that stand set the order.
    if (key !== null && order.length > 0) drawnOrders.set(key, order);
  }, [key, order]);
  const byId = new Map(desired.map((group) => [idOf(group), group]));
  return order.flatMap((id) => {
    const group = byId.get(id);
    return group === undefined ? [] : [group];
  });
}
