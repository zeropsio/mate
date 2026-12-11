/**
 * One application's flow as `groupFlow` reads it (`applicationFlow`), its places' lines
 * (`placeLine`) and its places tag (`projectSites`), bound to the organization the mounted account
 * shows and the HQ this build names: the one answer each surface draws an application's flow, its
 * places' chips and its menu row's places tag from.
 */
import {
  accountReadsAtom,
  applicationFlow,
  applicationsReads,
  demandOf,
  shownHqNavigationAtom,
  UNREAD_APPLICATION_FLOW,
  type AccountReads,
  type ApplicationFlow,
  type ApplicationFlowKey,
  type Projection,
} from "@t3tools/client-runtime/data";
import {
  placeLine,
  placeRows,
  type PlaceLineRead,
  type PlaceRowsRead,
} from "@t3tools/client-runtime/data/projections/place";
import {
  projectSites,
  type ProjectSitesRead,
} from "@t3tools/client-runtime/data/projections/project";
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
 * What the menu's applications' stops name to read, held while it draws them: their services and
 * active versions each as one listing of the set (`applicationsReads`), never one per project.
 */
const shownApplicationsReadsAtom = Atom.make((get) => {
  const account = get(accountReadsAtom);
  if (account === null) return;
  const keys = (get(shownHqNavigationAtom).structure?.apps ?? []).flatMap((app) => {
    const key = keyOf(account, app.id);
    return key === null ? [] : [key];
  });
  for (const read of get(account.data.project(applicationsReads, keys)))
    get.onObserved(() => account.demandDetail(read));
}).pipe(Atom.withLabel("data:shown-applications-reads"));

/**
 * An application's answer of `projection` in the organization the mounted account shows, `unread`
 * with no account: what the projection names to read is held while a surface draws it, unless
 * `held` is false, where a surface drawing many applications holds their reads together.
 */
function applicationAtom<A>(
  projection: Projection<ApplicationFlowKey, A>,
  unread: A,
  label: string,
  held = true,
): (appId: string) => Atom.Atom<A> {
  return Atom.family((appId: string) => {
    const demand = Atom.make((get) => {
      const account = get(accountReadsAtom);
      const key = keyOf(account, appId);
      if (account === null || key === null) return;
      for (const read of get(account.data.project(demandOf(projection), key)))
        get.onObserved(() => account.demandDetail(read));
    });
    return Atom.make((get): A => {
      if (held) get(demand);
      const account = get(accountReadsAtom);
      const key = keyOf(account, appId);
      return account === null || key === null ? unread : get(account.data.project(projection, key));
    }).pipe(Atom.withLabel(`data:${label}:${appId}`));
  });
}

/**
 * One application's flow as `groupFlow` reads it (`applicationFlow`), in the organization the
 * mounted account shows: what each of its stops names to read is held while a surface draws it.
 */
export const applicationFlowAtom = applicationAtom(
  applicationFlow,
  UNREAD_APPLICATION_FLOW,
  "application-flow",
);

/** One application's flow as the menu draws it: its reads held by the menu's (`shownApplicationsReadsAtom`). */
const menuApplicationFlowAtom = applicationAtom(
  applicationFlow,
  UNREAD_APPLICATION_FLOW,
  "menu-application-flow",
  false,
);

/** Every application's flow in the organization shown, by application id (`applicationFlowAtom`). */
export const shownApplicationFlowsAtom = Atom.make((get): ReadonlyMap<string, ApplicationFlow> => {
  get(shownApplicationsReadsAtom);
  return new Map(
    (get(shownHqNavigationAtom).structure?.apps ?? []).map((app) => [
      app.id,
      get(menuApplicationFlowAtom(app.id)),
    ]),
  );
}).pipe(Atom.withLabel("data:shown-application-flows"));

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
export const placeLineAtom = applicationAtom(placeLine, UNREAD_PLACE_LINE, "place-line");

/** The rows of an application nobody has read: reading, no row. */
const UNREAD_PLACE_ROWS: PlaceRowsRead = { read: "reading", rows: [], failed: false };

/**
 * One application's places as rows in one grammar (`placeRows`), in the organization the mounted
 * account shows: what its stops name to read is held while a surface draws them.
 */
export const placeRowsAtom = applicationAtom(placeRows, UNREAD_PLACE_ROWS, "place-rows");

/** One application's place lines as the menu draws them, its reads held by the menu's. */
const menuPlaceLineAtom = applicationAtom(placeLine, UNREAD_PLACE_LINE, "menu-place-line", false);

/** Every application's place lines in the organization shown, by application id (`placeLineAtom`). */
export const shownPlaceLinesAtom = Atom.make((get): ReadonlyMap<string, PlaceLineRead> => {
  get(shownApplicationsReadsAtom);
  return new Map(
    (get(shownHqNavigationAtom).structure?.apps ?? []).map((app) => [
      app.id,
      get(menuPlaceLineAtom(app.id)),
    ]),
  );
}).pipe(Atom.withLabel("data:shown-place-lines"));

/** The places tag of an application nobody has read: calm, with no place. */
const UNREAD_SITES: ProjectSitesRead = {
  tag: undefined,
  calm: true,
  besideWork: [],
  line: { production: undefined, stages: [] },
};

/**
 * One application's places tag (`projectSites`), in the organization the mounted account shows:
 * only the menu draws it, and holds its reads.
 */
const projectSitesAtom = applicationAtom(projectSites, UNREAD_SITES, "project-sites", false);

/**
 * The services of  places tag in the organization shown, by application id (`projectSitesAtom`). */
export const shownProjectSitesAtom = Atom.make((get): ReadonlyMap<string, ProjectSitesRead> => {
  get(shownApplicationsReadsAtom);
  return new Map(
    (get(shownHqNavigationAtom).structure?.apps ?? []).map((app) => [
      app.id,
      get(projectSitesAtom(app.id)),
    ]),
  );
}).pipe(Atom.withLabel("data:shown-project-sites"));
