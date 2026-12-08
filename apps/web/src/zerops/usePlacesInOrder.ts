import {
  projectPlaces,
  type ProjectPlacesRead,
} from "@t3tools/client-runtime/data/projections/project";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { useAccountOrgId, useProjection } from "./ZeropsAccountData";

const UNREAD_PLACES = Atom.make<ProjectPlacesRead>({ read: "unread", places: [], delivered: [] });

/**
 * Puts an application's place rows (keyed by HQ's environment id) in the project's one order of
 * places (`projectPlaces`): each Stage, then Production. A row HQ does not list to this reader
 * (hidden, unfinished, not live yet) stands after the Stages if it is one, else last. Dev is no row.
 */
export function usePlacesInOrder<Row extends { readonly kind: string }>(
  appId: string,
  rows: ReadonlyArray<Row>,
  idOf: (row: Row) => string | undefined,
): ReadonlyArray<Row> {
  const orgId = useAccountOrgId();
  const key = useMemo(
    () => (orgId === null || appId === "" ? null : { orgId, appId }),
    [orgId, appId],
  );
  const { places } = useProjection(projectPlaces, key, UNREAD_PLACES);
  return useMemo(() => {
    const production = places.findIndex((place) => place.kind === "production");
    const rank = (row: Row) => {
      const id = idOf(row);
      const at = places.findIndex((place) => place.kind !== "dev" && place.environmentId === id);
      if (at >= 0) return at;
      return row.kind === "stage"
        ? (production < 0 ? places.length : production) - 0.5
        : places.length;
    };
    return rows.toSorted((left, right) => rank(left) - rank(right));
  }, [places, rows, idOf]);
}
