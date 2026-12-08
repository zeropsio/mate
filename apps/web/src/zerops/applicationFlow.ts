/**
 * One application's flow as `groupFlow` reads it (`applicationFlow`), bound to the organization the
 * mounted account shows and the HQ this build names: the one answer the menu and the projects page
 * draw each application's flow from.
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
import { Atom } from "effect/reactivity";

import { configuredHq } from "./accountHq";

/**
 * One application's flow as `groupFlow` reads it (`applicationFlow`), in the organization the
 * mounted account shows: what each of its stops names to read is held while a surface draws it.
 */
export const applicationFlowAtom = Atom.family((appId: string) => {
  const keyOf = (account: AccountReads | null): ApplicationFlowKey | null =>
    account === null || account.organization === null
      ? null
      : {
          organization: account.organization,
          appId,
          hqAddress: configuredHq().address,
          viewer: account.viewer,
        };
  const demand = Atom.make((get) => {
    const account = get(accountReadsAtom);
    const key = keyOf(account);
    if (account === null || key === null) return;
    for (const read of get(account.data.project(demandOf(applicationFlow), key)))
      get.onObserved(() => account.demandDetail(read));
  });
  return Atom.make((get): ApplicationFlow => {
    get(demand);
    const account = get(accountReadsAtom);
    const key = keyOf(account);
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
