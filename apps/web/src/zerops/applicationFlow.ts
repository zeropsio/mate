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
  failingApplications,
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
  type PlaceAsker,
  type PlaceLineRead,
  type PlaceRowsKey,
  type PlaceRowsRead,
} from "@t3tools/client-runtime/data/projections/place";
import {
  projectSites,
  type ProjectSitesRead,
} from "@t3tools/client-runtime/data/projections/project";
import { Atom } from "effect/reactivity";

import { configuredHq } from "./accountHq";
import { nearApplicationsAtom } from "./nearApplications";

const keyOf = (account: AccountReads | null, appId: string): ApplicationFlowKey | null =>
  account === null || account.organization === null
    ? null
    : {
        organization: account.organization,
        appId,
        hqAddress: configuredHq().address,
        viewer: account.viewer,
      };

/** The applications of the organization shown, as the projections of all of them key them. */
const shownApplicationKeysAtom = Atom.make((get): ReadonlyArray<ApplicationFlowKey> => {
  const account = get(accountReadsAtom);
  return (get(shownHqNavigationAtom).structure?.apps ?? []).flatMap((app) => {
    const key = keyOf(account, app.id);
    return key === null ? [] : [key];
  });
});

/**
 * What one batch of applications' stops name to read, their ids joined with `,`, held while it is
 * observed: their services as one listing of the set (`applicationsReads`), never one per project.
 */
const batchReadsAtom = Atom.family((appIds: string) =>
  Atom.make((get) => {
    const account = get(accountReadsAtom);
    if (account === null) return;
    const batch = new Set(appIds.split(","));
    const keys = get(shownApplicationKeysAtom).filter(({ appId }) => batch.has(appId));
    for (const read of get(account.data.project(applicationsReads, keys)))
      get.onObserved(() => account.demandDetail(read));
  }).pipe(Atom.withLabel(`data:applications-reads:${appIds}`)),
);

/** The applications a place may be down in wherever they stand (`failingApplications`). */
const shownFailingApplicationsAtom = Atom.make((get) => {
  const account = get(accountReadsAtom);
  if (account === null) return { answered: false, appIds: [], every: false };
  const keys = get(shownApplicationKeysAtom);
  for (const read of get(account.data.project(demandOf(failingApplications), keys)))
    get.onObserved(() => account.demandDetail(read));
  return get(account.data.project(failingApplications, keys));
}).pipe(Atom.withLabel("data:shown-failing-applications"));

/**
 * Whether how every application's places serve is known where one could be down: until then nobody
 * says that all of them run.
 */
export const shownPlacesServeKnownAtom = Atom.make(
  (get) => get(shownFailingApplicationsAtom).answered,
);

/**
 * What the menu and the overview read of their applications' stops: those near the view
 * (`nearApplicationsAtom`), and those a place may be down in, wherever they stand.
 */
const shownApplicationsReadsAtom = Atom.make((get) => {
  const failing = get(shownFailingApplicationsAtom);
  if (failing.every) {
    // One listing of them all, as nothing tells which to leave out.
    get(batchReadsAtom(failing.appIds.join(",")));
    return;
  }
  const near = get(nearApplicationsAtom);
  const nearIds = new Set(near.flat());
  for (const batch of near) get(batchReadsAtom(batch.join(",")));
  for (const id of failing.appIds) if (!nearIds.has(id)) get(batchReadsAtom(id));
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
  return keyedApplicationAtom(projection, unread, label, held, (appId) => ({
    appId,
    key: (base) => base,
  }));
}

/**
 * `applicationAtom` for a projection whose key adds to the application's: `keyed` reads the
 * application and the key from the family's one string id.
 */
function keyedApplicationAtom<A, K>(
  projection: Projection<K, A>,
  unread: A,
  label: string,
  held: boolean,
  keyed: (id: string) => {
    readonly appId: string;
    readonly key: (base: ApplicationFlowKey) => K;
  },
): (id: string) => Atom.Atom<A> {
  return Atom.family((id: string) => {
    const { appId, key: keyFor } = keyed(id);
    const keyIn = (account: AccountReads | null) => {
      const base = keyOf(account, appId);
      return base === null ? null : keyFor(base);
    };
    const demand = Atom.make((get) => {
      const account = get(accountReadsAtom);
      const key = keyIn(account);
      if (account === null || key === null) return;
      for (const read of get(account.data.project(demandOf(projection), key)))
        get.onObserved(() => account.demandDetail(read));
    });
    return Atom.make((get): A => {
      if (held) get(demand);
      const account = get(accountReadsAtom);
      const key = keyIn(account);
      return account === null || key === null ? unread : get(account.data.project(projection, key));
    }).pipe(Atom.withLabel(`data:${label}:${id}`));
  });
}

/**
 * One application's flow as a surface drawing many applications draws it (the menu, the overview's
 * cards): it holds nothing; `shownApplicationsReadsAtom` holds the reads of the applications near
 * the view, or a surface of one application its `placeLineAtom`.
 */
export const applicationFlowAtom = applicationAtom(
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
      get(applicationFlowAtom(app.id)),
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

/** The family's id of one application's rows for one reader's Mate: both, in one string. */
const placeRowsId = (appId: string, asker: PlaceAsker) => JSON.stringify([appId, asker]);

const placeRowsFamily = keyedApplicationAtom(
  placeRows,
  UNREAD_PLACE_ROWS,
  "place-rows",
  true,
  (id) => {
    const [appId, asker] = JSON.parse(id) as [string, PlaceAsker];
    return { appId, key: (base): PlaceRowsKey => ({ ...base, asker }) };
  },
);

/**
 * One application's places as rows in one grammar (`placeRows`), in the organization the mounted
 * account shows, with the ask a place's row offers written to `asker`, the reader's own Mate in
 * the project (`useFrontDoorAsk`): what its stops name to read is held while a surface draws them.
 */
export const placeRowsAtom = (appId: string, asker: PlaceAsker) =>
  placeRowsFamily(placeRowsId(appId, asker));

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

/** Every application's places tag in the organization shown, by application id (`projectSitesAtom`). */
export const shownProjectSitesAtom = Atom.make((get): ReadonlyMap<string, ProjectSitesRead> => {
  get(shownApplicationsReadsAtom);
  return new Map(
    (get(shownHqNavigationAtom).structure?.apps ?? []).map((app) => [
      app.id,
      get(projectSitesAtom(app.id)),
    ]),
  );
}).pipe(Atom.withLabel("data:shown-project-sites"));
