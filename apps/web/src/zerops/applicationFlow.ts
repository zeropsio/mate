/**
 * One application's flow as `groupFlow` reads it (`applicationFlow`), and its places' lines
 * (`placeLine`), bound to the organization the mounted account shows and the HQ this build names:
 * the one answer each surface draws an application's flow and its places' chips from.
 */
import {
  accountReadsAtom,
  applicationFlow,
  demandOf,
  shownHqNavigationAtom,
  UNREAD_APPLICATION_FLOW,
  type AccountReads,
  type ApplicationFlow,
  type ApplicationFlowKey,
} from "@t3tools/client-runtime/data";
import { placeLine, type PlaceLineRead } from "@t3tools/client-runtime/data/projections/place";
import { Atom } from "effect/reactivity";

import { configuredHq } from "./accountHq";

const keyOf = (account: AccountReads | null, appId: string): ApplicationFlowKey | null =>
  account === null || account.organization === null
    ? null
    : {
        organization: account.organization,
        appId,
        hqAddress: configuredHq().address,
        viewer: account.viewer,
      };

/**
 * One application's flow as `groupFlow` reads it (`applicationFlow`), in the organization the
 * mounted account shows: what each of its stops names to read is held while a surface draws it.
 */
export const applicationFlowAtom = Atom.family((appId: string) => {
  const demand = Atom.make((get) => {
    const account = get(accountReadsAtom);
    const key = keyOf(account, appId);
    if (account === null || key === null) return;
    for (const read of get(account.data.project(demandOf(applicationFlow), key)))
      get.onObserved(() => account.demandDetail(read));
  });
  return Atom.make((get): ApplicationFlow => {
    get(demand);
    const account = get(accountReadsAtom);
    const key = keyOf(account, appId);
    return account === null || key === null
      ? UNREAD_APPLICATION_FLOW
      : get(account.data.project(applicationFlow, key));
  }).pipe(Atom.withLabel(`data:application-flow:${appId}`));
});

/** Every application's flow in the organization shown, by application id (`applicationFlowAtom`). */
export const shownApplicationFlowsAtom = Atom.make(
  (get): ReadonlyMap<string, ApplicationFlow> =>
    new Map(
      (get(shownHqNavigationAtom).structure?.apps ?? []).map((app) => [
        app.id,
        get(applicationFlowAtom(app.id)),
      ]),
    ),
).pipe(Atom.withLabel("data:shown-application-flows"));

/** The lines of an application nobody has read: no place, no chip, HQ's releases not answered. */
export const UNREAD_PLACE_LINE: PlaceLineRead = {
  releases: { kind: "waiting" },
  production: undefined,
  stages: undefined,
  rollsBackTo: undefined,
  places: {},
};

/**
 * One application's places as their lines say them (`placeLine`), in the organization the mounted
 * account shows: what its stops name to read is held while a surface draws them.
 */
export const placeLineAtom = Atom.family((appId: string) => {
  const demand = Atom.make((get) => {
    const account = get(accountReadsAtom);
    const key = keyOf(account, appId);
    if (account === null || key === null) return;
    for (const read of get(account.data.project(demandOf(placeLine), key)))
      get.onObserved(() => account.demandDetail(read));
  });
  return Atom.make((get): PlaceLineRead => {
    get(demand);
    const account = get(accountReadsAtom);
    const key = keyOf(account, appId);
    return account === null || key === null
      ? UNREAD_PLACE_LINE
      : get(account.data.project(placeLine, key));
  }).pipe(Atom.withLabel(`data:place-line:${appId}`));
});

/** Every application's place lines in the organization shown, by application id (`placeLineAtom`). */
export const shownPlaceLinesAtom = Atom.make(
  (get): ReadonlyMap<string, PlaceLineRead> =>
    new Map(
      (get(shownHqNavigationAtom).structure?.apps ?? []).map((app) => [
        app.id,
        get(placeLineAtom(app.id)),
      ]),
    ),
).pipe(Atom.withLabel("data:shown-place-lines"));
