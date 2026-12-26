import {
  hqListNavigation,
  hqMateDirectory,
  hqListedMates,
  organizationMateListProjects,
  EMPTY_MATE_DIRECTORY,
} from "./projections/hqMateDirectory.ts";
import { mateEntryVisibility, type MateVisibility } from "../zerops/mateAccess.ts";
import { mateHealth } from "./projections/mateHealth.ts";
import { sharedBirths, UNREAD_BIRTHS, type SharedBirthState } from "./projections/birthProgress.ts";
/**
 * What a screen, and the account runtime's derivations outside React, may reach of the account's
 * data: the store's reads and the hold on a detail — never its writer. An app sets
 * {@link accountReadsAtom} in its registry while an account is mounted; atoms read through it.
 *
 * @module data/reads
 */
import { hqMateIdentities, type HqMateIdentity } from "./projections/hqMateIdentity.ts";
import { Atom, type AtomRegistry } from "effect/reactivity";

import type { ZeropsOrganization } from "../zerops/api/account.ts";
import type { OrganizationRef } from "../zerops/data/types.ts";
import type { DetailDemand } from "./demand.ts";
import { demandOf, type AccountStore } from "./store.ts";
import type { StreamState } from "./streamMachine.ts";
import { linkKeys } from "./model.ts";
import { mateVariablesScope } from "./families/mateVariables.ts";
import { mateVariables } from "./projections/mateVariables.ts";
import { projectProcesses } from "./projections/processes.ts";
import type { ProjectProcesses } from "../zerops/projectProcesses.ts";
import { ROUTE_PROJECT, type ProjectValue } from "./families/project.ts";
import { projectServicesDemand, ROUTE_SERVICES } from "./families/service.ts";
import {
  ownListingNeeded,
  projectContainers,
  projectsContainers,
} from "./projections/mate/mateContainers.ts";
import { projectServices, projectsServices } from "./projections/services.ts";
import type { ProjectContainers, ProjectServices } from "../zerops/projectServices.ts";
import { addressesOfPlace } from "./projections/place/applicationPlaces.ts";
import { NOT_READ_ADDRESSES, type PlaceAddresses } from "../zerops/placeAddresses.ts";
import {
  creditForecast,
  freeTier,
  type CreditForecast,
  type FreeTier,
} from "./projections/creditForecast.ts";
import {
  organizationBilling,
  projectsCredit,
  type OrganizationBilling,
  type ProjectCredit,
} from "./projections/billing.ts";
import { pipelineRead, type PipelineRead } from "./projections/pipeline.ts";
import type { PipelineConfigValue } from "./families/pipelineConfig.ts";
import { creditScope } from "./families/organizationCredit.ts";
import { vault } from "./projections/vault.ts";
import type { VaultView } from "./projections/vaultModel.ts";
import {
  listedProject,
  organizationProjects,
  projectGone,
  projectStanding,
  type OrganizationProjects,
  type ProjectStanding,
} from "./projections/projects.ts";
import { mateAttention, attentionProjects } from "./projections/mateAttention.ts";
import {
  hqMateOverview,
  hqMateRefusal,
  hqMateAnswered,
  hqMateLink,
  hqMateLinkRefusal,
  hqMateAddress,
  hqMatePresence,
  hqMates,
  mateWakesDevCopies,
  mateWakesPreviews,
  type HqMatesRead,
} from "./projections/hqMates.ts";
import type { MateLinkValue } from "./families/mateLink.ts";
import { mateLinks, mateOfEnvironment, type MateLinksRead } from "./projections/mateLinks.ts";
import {
  hqAppChanges,
  hqNavigation,
  hqMenuNavigation,
  hqPersonFacts,
  hqStatus,
  type HqNavigationRead,
} from "./projections/hqNavigation.ts";
import {
  placementsScope,
  type HqAppChangesValue,
  type HqPersonFacts,
  type HqStatusValue,
} from "./families/hqNavigation.ts";
import { platformMembership } from "./projections/platformCapabilities.ts";

export interface AccountReads {
  readonly viewer?: ZeropsOrganization | undefined;
  readonly data: AccountStore["data"];
  /** The organization whose navigation is observed; `null` before one is chosen. */
  readonly organization: OrganizationRef | null;
  readonly orgId: string | null;
  /** A hold on a detail while it is wanted; the release lets it go. */
  readonly demandDetail: (demand: DetailDemand) => () => void;
  /** Renews each held own row no push keeps current (a project's, naming everybody's grants). */
  readonly renewHeld: () => void;
}

type AccountReadBinding = Omit<AccountReads, "orgId" | "viewer">;
const accountReadBindingAtom = Atom.make<AccountReadBinding | null>(null);

/** The mounted account's reads; `null` while no account is mounted. */
export const accountReadsAtom = Atom.writable(
  (get): AccountReads | null => {
    const account = get(accountReadBindingAtom);
    if (account === null) return null;
    const orgId = account.organization?.organizationId ?? null;
    const viewer =
      orgId === null ? undefined : get(account.data.project(platformMembership, orgId)).viewer;
    return { ...account, orgId, viewer };
  },
  (ctx, account: AccountReadBinding | null) => ctx.set(accountReadBindingAtom, account),
).pipe(Atom.keepAlive, Atom.withLabel("data:account-reads"));

/** The open births of the account's organization, as both sources prove them. */
export const sharedBirthsAtom = Atom.family((personId: string) => {
  const source = Atom.make((get): SharedBirthState => {
    const account = get(accountReadsAtom);
    if (account === null || account.orgId === null) return UNREAD_BIRTHS;
    return get(account.data.project(sharedBirths, { orgId: account.orgId, personId }));
  });
  // Status changes do not release and reacquire reads whose identities did not change.
  const details = Atom.make((get) => {
    const births = get(source).open;
    return JSON.stringify([
      [
        ...new Set(births.flatMap(({ projectId }) => (projectId === null ? [] : [projectId]))),
      ].sort(),
      [
        ...new Set(
          births.flatMap(({ importProcessId }) =>
            importProcessId === null ? [] : [importProcessId],
          ),
        ),
      ].sort(),
    ]);
  }).pipe(Atom.withEquality(Object.is));
  const demand = Atom.make((get) => {
    const account = get(accountReadsAtom);
    if (account === null || account.orgId === null) return;
    const [projects, imports] = JSON.parse(get(details)) as [string[], string[]];
    for (const projectId of projects)
      get.onObserved(() =>
        account.demandDetail({ family: "process", listing: "history", ownerId: projectId }),
      );
    for (const importId of imports)
      get.onObserved(() =>
        account.demandDetail({ family: "process", listing: "process", ownerId: importId }),
      );
  });
  return Atom.make((get): SharedBirthState => {
    get(demand);
    return get(source);
  }).pipe(Atom.withLabel(`data:shared-births:${personId}`));
});

export const NOT_READ_PROCESSES: ProjectProcesses = {
  retained: undefined,
  processes: undefined,
  running: [],
  live: false,
  reconnecting: false,
  history: "unread",
};

/** One project's processes as the mounted account holds them; not read without one. */
export const projectProcessesAtom = Atom.family((projectId: string) =>
  Atom.make((get): ProjectProcesses => {
    const account = get(accountReadsAtom);
    if (account === null || account.orgId === null) return NOT_READ_PROCESSES;
    return get(account.data.project(projectProcesses, { orgId: account.orgId, projectId }));
  }).pipe(Atom.withLabel(`data:project-processes:${projectId}`)),
);

const PIPELINE_READING: PipelineRead = { kind: "reading" };

/**
 * One pipeline read by id under the organization the mounted account observes (`pipelineRead`);
 * still reading without one.
 */
export const pipelineReadAtom = Atom.family((versionId: string) =>
  Atom.make((get): PipelineRead => {
    const account = get(accountReadsAtom);
    if (account === null || account.orgId === null) return PIPELINE_READING;
    return get(account.data.project(pipelineRead, { orgId: account.orgId, versionId }));
  }).pipe(Atom.withLabel(`data:pipeline:${versionId}`)),
);

/**
 * What one pipeline ran — its name and zerops.yaml (`pipelineConfig`) — once the organization the
 * mounted account observes answered it; `null` before, or where it answered none.
 */
export const pipelineConfigAtom = Atom.family((versionId: string) =>
  Atom.make((get): PipelineConfigValue | null => {
    const account = get(accountReadsAtom);
    if (account === null || account.orgId === null) return null;
    const fact = get(account.data.fact("pipelineConfig", versionId));
    return fact.kind === "known" ? fact.value : null;
  }).pipe(Atom.withLabel(`data:pipeline-config:${versionId}`)),
);

export const NOT_READ_SERVICES: ProjectServices = {
  services: undefined,
  live: false,
  reconnecting: false,
};

/** Holds one project's own services listing while a reader of it is observed. */
const projectServicesDemandAtom = Atom.family((projectId: string) =>
  Atom.make((get) => {
    const account = get(accountReadsAtom);
    if (account !== null && account.orgId !== null)
      get.onObserved(() => account.demandDetail(projectServicesDemand(projectId)));
  }),
);

/**
 * One project's services, every kind, as the mounted account holds them; not read without one.
 * Observing it reads the project's own listing.
 */
export const projectServicesAtom = Atom.family((projectId: string) =>
  Atom.make((get): ProjectServices => {
    get(projectServicesDemandAtom(projectId));
    const account = get(accountReadsAtom);
    if (account === null || account.orgId === null) return NOT_READ_SERVICES;
    return get(account.data.project(projectServices, { orgId: account.orgId, projectId }));
  }).pipe(Atom.withLabel(`data:project-services:${projectId}`)),
);

/** One project's Mate containers, by HQ or by a listing already held; reads nothing more. */
export const projectContainersAtom = Atom.family((projectId: string) =>
  Atom.make((get): ProjectContainers => {
    const account = get(accountReadsAtom);
    if (account === null || account.orgId === null) return NOT_READ_SERVICES;
    return get(account.data.project(projectContainers, { orgId: account.orgId, projectId }));
  }).pipe(Atom.withLabel(`data:project-containers:${projectId}`)),
);

/** Whether an opened project's own listing must say its Mate containers (`ownListingNeeded`). */
export const ownListingNeededAtom = Atom.family((projectId: string) =>
  Atom.make((get): boolean => {
    const account = get(accountReadsAtom);
    if (account === null || account.orgId === null) return false;
    return get(account.data.project(ownListingNeeded, { orgId: account.orgId, projectId }));
  }).pipe(Atom.withLabel(`data:own-listing-needed:${projectId}`)),
);

/** One project's services as already held, demanding none: a listing of every Mate reads them so. */
export const heldProjectServicesAtom = Atom.family((projectId: string) =>
  Atom.make((get): ProjectServices => {
    const account = get(accountReadsAtom);
    if (account === null || account.orgId === null) return NOT_READ_SERVICES;
    return get(account.data.project(projectServices, { orgId: account.orgId, projectId }));
  }).pipe(Atom.withLabel(`data:held-project-services:${projectId}`)),
);

/**
 * One project's addresses, with what they are read from held while a consumer reads them: its
 * services, and its own routings where the viewer reads them so (`addressesOfPlace`'s demand).
 */
export const projectAddressesAtom = Atom.family((projectId: string) => {
  const demand = Atom.make((get) => {
    const account = get(accountReadsAtom);
    if (account === null || account.orgId === null) return;
    const key = { orgId: account.orgId, projectId };
    for (const read of get(account.data.project(demandOf(addressesOfPlace), key)))
      get.onObserved(() => account.demandDetail(read));
  });
  return Atom.make((get): PlaceAddresses => {
    get(demand);
    const account = get(accountReadsAtom);
    if (account === null || account.orgId === null) return NOT_READ_ADDRESSES;
    return get(account.data.project(addressesOfPlace, { orgId: account.orgId, projectId }));
  });
});

/**
 * The organization's credit read as far as it went: its generation, which a create dialog holds
 * at its opening (`creditForecast`'s `openedAt`); `0` without the mounted account's organization.
 */
export const creditReadGenerationAtom = Atom.family((orgId: string) =>
  Atom.make((get): number => {
    const account = get(accountReadsAtom);
    if (account === null || account.orgId !== orgId) return 0;
    return get(account.data.stream(creditScope(orgId))).generation;
  }).pipe(Atom.withLabel(`data:credit-read-generation:${orgId}`)),
);

/**
 * The organization's balance is read while anything showing it is observed: billing answers it once,
 * and again on each word of its change, which Zerops is heard for meanwhile.
 */
const balanceDemandAtom = Atom.family((orgId: string) =>
  Atom.make((get) => {
    const account = get(accountReadsAtom);
    if (account === null || account.orgId !== orgId) return;
    get.onObserved(() => account.demandDetail({ family: "organizationBalance", ownerId: orgId }));
    get.onObserved(() => account.demandDetail({ family: "clientStatus", ownerId: orgId }));
  }),
);

/** How long the organization's projects last on its credit, observed while a reader shows it. */
const projectStatusDemandAtom = Atom.family((orgId: string) =>
  Atom.make((get) => {
    const account = get(accountReadsAtom);
    if (account === null || account.orgId !== orgId) return;
    get.onObserved(() => account.demandDetail({ family: "projectStatus", ownerId: orgId }));
  }),
);

const BILLING_READING: OrganizationBilling = {
  kind: "reading",
  balance: null,
  live: false,
  readAt: null,
  total: null,
  spending: { kind: "reading" },
  daysLeft: null,
  soonest: null,
  refillDue: false,
  verification: "unread",
  lastsShort: false,
  tone: "quiet",
};

/** The organization's money as the mounted account observes it (`organizationBilling`). */
export const organizationBillingAtom = Atom.family((orgId: string) =>
  Atom.make((get): OrganizationBilling => {
    const account = get(accountReadsAtom);
    if (account === null || account.orgId !== orgId) return BILLING_READING;
    get(balanceDemandAtom(orgId));
    get(projectStatusDemandAtom(orgId));
    return get(account.data.project(organizationBilling, orgId));
  }).pipe(Atom.withLabel(`data:organization-billing:${orgId}`)),
);

const NO_PROJECT_CREDIT: ProjectCredit = { stop: null, tone: "quiet" };

/**
 * Whether Zerops stopped, or will soon stop, any of some projects (`projectsCredit`),
 * keyed by their ids joined with commas, in any order.
 */
export const projectsCreditAtom = Atom.family((projectIds: string) =>
  Atom.make((get): ProjectCredit => {
    const account = get(accountReadsAtom);
    if (account === null || account.orgId === null || projectIds === "") return NO_PROJECT_CREDIT;
    get(projectStatusDemandAtom(account.orgId));
    const ids = projectIds.split(",").sort();
    return get(account.data.project(projectsCredit, { orgId: account.orgId, projectIds: ids }));
  }).pipe(Atom.withLabel(`data:projects-credit:${projectIds}`)),
);

/**
 * Whether Zerops verified the organization is read while anything showing it is observed, and again
 * on each word that its balance moved: a top-up is what verifies it.
 */
const creditDemandAtom = Atom.family((orgId: string) =>
  Atom.make((get) => {
    const account = get(accountReadsAtom);
    if (account === null || account.orgId !== orgId) return;
    for (const family of ["organizationCredit", "clientStatus"] as const)
      get.onObserved(() => account.demandDetail({ family, ownerId: orgId }));
  }),
);

const creditForecastFamily = Atom.family((key: string) =>
  Atom.make((get): CreditForecast | null => {
    const [credit = "", ...org] = key.split(":");
    const openedAt = Number(credit);
    const orgId = org.join(":");
    const account = get(accountReadsAtom);
    if (account === null || account.orgId !== orgId) return null;
    get(creditDemandAtom(orgId));
    return get(account.data.project(creditForecast, { orgId, openedAt }));
  }).pipe(Atom.withLabel(`data:credit-forecast:${key}`)),
);

/**
 * The organization the mounted account observes, where Zerops has not verified it, with the
 * projects it holds, as read since a dialog opened at `openedAt` (its credit read)
 * (`creditForecast`); `null` where verified, unread, or for another organization.
 */
export const creditForecastAtom = (orgId: string, openedAt: number) =>
  creditForecastFamily(`${String(openedAt)}:${orgId}`);

/**
 * The mounted account's organization on the free tier, with the projects it holds of its limit
 * (`freeTier`); `null` on the paid tier, unread, or for another organization.
 */
export const freeTierAtom = Atom.family((orgId: string) =>
  Atom.make((get): FreeTier | null => {
    const account = get(accountReadsAtom);
    if (account === null || account.orgId !== orgId) return null;
    get(creditDemandAtom(orgId));
    return get(account.data.project(freeTier, orgId));
  }).pipe(Atom.withLabel(`data:free-tier:${orgId}`)),
);

export const NOT_READ_VAULT: VaultView = {
  status: "unread",
  complete: false,
  scopes: [],
  notLive: [],
};

/**
 * One project's vault, in the shown organization, as the mounted account holds it; not read
 * without one. Read only while a screen demands the project's `projectVariables` and
 * `serviceVariable` details and its process `history` (when services started, when it deployed).
 */
export const vaultAtom = Atom.family((projectId: string) =>
  Atom.make((get): VaultView => {
    // Its services place each service's values.
    get(projectServicesDemandAtom(projectId));
    const account = get(accountReadsAtom);
    if (account === null || account.orgId === null) return NOT_READ_VAULT;
    return get(account.data.project(vault, { orgId: account.orgId, projectId }));
  }).pipe(Atom.withLabel(`data:vault:${projectId}`)),
);

const NO_PROJECTS_SERVICES: Readonly<Record<string, ProjectServices>> = {};

/** The set's demand: one listing of the projects together, held while a reader is observed. */
const projectsServicesDemandAtom = Atom.family((projectIds: string) =>
  Atom.make((get) => {
    const account = get(accountReadsAtom);
    if (account === null || account.orgId === null || projectIds === "") return;
    const key = { orgId: account.orgId, projectIds: projectIds.split(",") };
    for (const read of get(account.data.project(demandOf(projectsServices), key)))
      get.onObserved(() => account.demandDetail(read));
  }),
);

const projectsServicesFamily = (held: boolean, label: string) =>
  Atom.family((projectIds: string) =>
    Atom.make((get): Readonly<Record<string, ProjectServices>> => {
      const sorted = projectIds === "" ? "" : projectIds.split(",").sort().join(",");
      if (held) get(projectsServicesDemandAtom(sorted));
      const account = get(accountReadsAtom);
      if (account === null || account.orgId === null || sorted === "") return NO_PROJECTS_SERVICES;
      return get(
        account.data.project(projectsServices, {
          orgId: account.orgId,
          projectIds: sorted.split(","),
        }),
      );
    }).pipe(Atom.withLabel(`data:${label}:${projectIds}`)),
  );

/**
 * Several projects' services at once, as the mounted account holds them, by project id; nothing
 * without one. Keyed by the ids joined with `,`, in any order. Observing it reads them as one
 * listing of the sorted set (`PROJECTS_SERVICES`), never one per project.
 */
export const projectsServicesAtom = projectsServicesFamily(true, "projects-services");

/**
 * Several projects' services as a surface drawing many applications reads them (the overview's
 * cards): it holds nothing, the listing of the applications near the view (`applicationsReads`)
 * does.
 */
export const shownProjectsServicesAtom = projectsServicesFamily(false, "shown-projects-services");

/**
 * Several projects' Mate containers at once, as the mounted account holds them, by project id;
 * nothing without one. Keyed by the ids joined with `,`.
 */
export const projectsContainersAtom = Atom.family((projectIds: string) =>
  Atom.make((get): Readonly<Record<string, ProjectContainers>> => {
    const account = get(accountReadsAtom);
    if (account === null || account.orgId === null || projectIds === "")
      return NO_PROJECTS_SERVICES;
    return get(
      account.data.project(projectsContainers, {
        orgId: account.orgId,
        projectIds: projectIds.split(","),
      }),
    );
  }).pipe(Atom.withLabel(`data:projects-containers:${projectIds}`)),
);

export const NOT_READ_PROJECTS: OrganizationProjects = {
  projects: [],
  read: "unread",
  complete: false,
  live: false,
  reconnecting: false,
};

/**
 * The organization's projects as the mounted account observes them — the organization it shows;
 * not read without one.
 */
export const shownProjectsAtom = Atom.make(
  (get): OrganizationProjects & { readonly orgId: string | null } => {
    const account = get(accountReadsAtom);
    if (account === null || account.orgId === null) return { ...NOT_READ_PROJECTS, orgId: null };
    return {
      ...get(account.data.project(organizationProjects, account.orgId)),
      orgId: account.orgId,
    };
  },
).pipe(Atom.withLabel("data:shown-projects"));

/** One project as the mounted account holds it; `null` without one, or while it holds none. */
export const listedProjectAtom = Atom.family((projectId: string) =>
  Atom.make((get): ProjectValue | null => {
    const account = get(accountReadsAtom);
    if (account === null || account.orgId === null) return null;
    return get(account.data.project(listedProject, { orgId: account.orgId, projectId }));
  }).pipe(Atom.withLabel(`data:listed-project:${projectId}`)),
);

/** Whether a Mate opens for the person, as HQ says it (`person.entry`). */
export const shownMateVisibilityAtom = Atom.family((projectId: string) =>
  Atom.make((get): MateVisibility | "unknown" =>
    mateEntryVisibility(get(shownHqPersonFactsAtom)[projectId]?.entry),
  ).pipe(Atom.withLabel(`data:mate-visibility:${projectId}`)),
);

/**
 * Several Mates' visibility for the person at once, by project id, as HQ says it (`person.entry`);
 * a Mate not judged yet (`unknown`) is absent: nothing is hidden on a guess.
 * Keyed by the ids joined with `,`.
 */
export const shownMateVisibilitiesAtom = Atom.family((projectIds: string) =>
  Atom.make((get): Readonly<Record<string, MateVisibility>> => {
    const judged: Record<string, MateVisibility> = {};
    if (projectIds === "") return judged;
    for (const projectId of projectIds.split(",")) {
      const visibility = get(shownMateVisibilityAtom(projectId));
      if (visibility !== "unknown") judged[projectId] = visibility;
    }
    return judged;
  }).pipe(Atom.withLabel(`data:mate-visibilities:${projectIds}`)),
);

/** Whether the mounted account's owner proved a project deleted; `false` without an account. */
export const projectGoneAtom = Atom.family((projectId: string) =>
  Atom.make((get): boolean => {
    const account = get(accountReadsAtom);
    if (account === null || account.orgId === null) return false;
    return get(account.data.project(projectGone, { orgId: account.orgId, projectId }));
  }).pipe(Atom.withLabel(`data:project-gone:${projectId}`)),
);

const NOT_KNOWN: ProjectStanding = { kind: "unknown" };

/** Where one project stands with the viewer as the mounted account holds it; not known without one. */
export const projectStandingAtom = Atom.family((projectId: string) =>
  Atom.make((get): ProjectStanding => {
    const account = get(accountReadsAtom);
    if (account === null || account.orgId === null) return NOT_KNOWN;
    return get(account.data.project(projectStanding, { orgId: account.orgId, projectId }));
  }).pipe(Atom.withLabel(`data:project-standing:${projectId}`)),
);

/**
 * Holds a project's newest process history from outside React, through whichever account is
 * mounted in `registry`: moved to a newly mounted one, let go on release.
 */
export function holdProjectHistory(
  registry: AtomRegistry.AtomRegistry,
  projectId: string,
): () => void {
  let release: (() => void) | null = null;
  const hold = (account: AccountReads | null) => {
    release?.();
    release =
      account?.demandDetail({ family: "process", listing: "history", ownerId: projectId }) ?? null;
  };
  const unsubscribe = registry.subscribe(accountReadsAtom, hold, { immediate: true });
  return () => {
    unsubscribe();
    release?.();
    release = null;
  };
}

export const NOT_READ_HQ: HqNavigationRead = {
  updateRequired: false,
  coreBuild: undefined,
  structure: null,
  organization: null,
  people: {},
  read: "unread",
  refusal: null,
  link: { kind: "unreachable", since: null },
  writesHeld: false,
  retrying: false,
  capped: false,
  unreachable: false,
  slow: false,
};

/** HQ's navigation of the organization the mounted account shows; not read without one. */
export const shownHqNavigationAtom = Atom.make(
  (get): HqNavigationRead & { readonly orgId: string | null } => {
    const account = get(accountReadsAtom);
    if (account === null || account.orgId === null) return { ...NOT_READ_HQ, orgId: null };
    return { ...get(account.data.project(hqNavigation, account.orgId)), orgId: account.orgId };
  },
).pipe(Atom.withLabel("data:shown-hq-navigation"));

const NO_MATES: HqMatesRead = { mates: {} };

/** The Mates HQ relays for the organization the mounted account shows; none without one. */
export const shownHqMatesAtom = Atom.make((get): HqMatesRead => {
  const account = get(accountReadsAtom);
  if (account === null || account.orgId === null) return NO_MATES;
  return get(account.data.project(hqMates, account.orgId));
}).pipe(Atom.withLabel("data:shown-hq-mates"));

const NO_PERSON_FACTS: Readonly<Record<string, HqPersonFacts>> = {};

/** What HQ computed of the reader for each project it places, in the organization shown. */
export const shownHqPersonFactsAtom = Atom.make((get): Readonly<Record<string, HqPersonFacts>> => {
  const account = get(accountReadsAtom);
  if (account === null || account.orgId === null) return NO_PERSON_FACTS;
  return get(account.data.project(hqPersonFacts, account.orgId));
}).pipe(Atom.withLabel("data:shown-hq-person-facts"));

/** How the organization shown's HQ stands, as its navigation says it; `null` before it said. */
export const shownHqStatusAtom = Atom.make((get): HqStatusValue | null => {
  const account = get(accountReadsAtom);
  if (account === null || account.orgId === null) return null;
  return get(account.data.project(hqStatus, account.orgId));
}).pipe(Atom.withLabel("data:shown-hq-status"));
const NO_MATE_LINKS: MateLinksRead = {
  targets: new Map(),
  machines: new Map(),
  containers: new Map(),
};

/** The Mates shown, as this tab read them from each Mate; none without an account. */
export const shownMateLinksAtom = Atom.make((get): MateLinksRead => {
  const account = get(accountReadsAtom);
  if (account === null) return NO_MATE_LINKS;
  return get(account.data.project(mateLinks, null));
}).pipe(Atom.withLabel("data:shown-mate-links"));

/** The Mate an environment is served by, as this tab read it; null while none read names it. */
export const mateOfEnvironmentAtom = Atom.family((environmentId: string) =>
  Atom.make((get): MateLinkValue | null => {
    const account = get(accountReadsAtom);
    if (account === null) return null;
    return get(account.data.project(mateOfEnvironment, environmentId));
  }).pipe(Atom.withLabel(`data:mate-of-environment:${environmentId}`)),
);

/**
 * Holds one service's own read from outside React, through whichever account is mounted in
 * `registry`: moved to a newly mounted one, let go on release.
 */
export function holdServiceRead(
  registry: AtomRegistry.AtomRegistry,
  serviceId: string,
): () => void {
  let release: (() => void) | null = null;
  const hold = (account: AccountReads | null) => {
    release?.();
    release =
      account?.demandDetail({ family: "service", listing: "service", ownerId: serviceId }) ?? null;
  };
  const unsubscribe = registry.subscribe(accountReadsAtom, hold, { immediate: true });
  return () => {
    unsubscribe();
    release?.();
    release = null;
  };
}

/** The service HQ names for this project's Mate in the organization shown. */
export const hqMateServiceIdAtom = Atom.family((projectId: string) =>
  Atom.make((get): string | null => {
    const account = get(accountReadsAtom);
    if (account?.orgId == null) return null;
    const placement = get(account.data.fact("placement", projectId));
    return placement.kind === "known" && placement.scope === placementsScope(account.orgId)
      ? (placement.value.mate?.serviceId ?? null)
      : null;
  }).pipe(Atom.withLabel(`data:hq-mate-service-id:${projectId}`)),
);

/**
 * Holds the project's own row and its services, the Mate's among them, ahead of the
 * organization's listings.
 */
export function holdRoutePreview(
  registry: AtomRegistry.AtomRegistry,
  projectId: string,
): () => void {
  let demandHeld: AccountReads["demandDetail"] | undefined;
  let release: (() => void) | null = null;
  const unsubscribe = registry.subscribe(
    accountReadsAtom,
    (account) => {
      if (demandHeld === account?.demandDetail) return;
      release?.();
      release = null;
      demandHeld = account?.demandDetail;
      if (account === null) return;
      // What its conversation draws of them (a turn's report) is not kept waiting for the listing.
      const project = account.demandDetail({
        family: "project",
        listing: ROUTE_PROJECT,
        ownerId: projectId,
      });
      const services = account.demandDetail({
        family: "service",
        listing: ROUTE_SERVICES,
        ownerId: projectId,
      });
      release = () => {
        project();
        services();
      };
    },
    { immediate: true },
  );
  return () => {
    unsubscribe();
    release?.();
  };
}

const NO_CHANGES: Readonly<Record<string, NonNullable<HqAppChangesValue["changes"]>>> = {};

/** Each application's open changes in the organization shown, as HQ's navigation says them. */
export const shownHqAppChangesAtom = Atom.make(
  (get): Readonly<Record<string, NonNullable<HqAppChangesValue["changes"]>>> => {
    const account = get(accountReadsAtom);
    if (account === null || account.orgId === null) return NO_CHANGES;
    return get(account.data.project(hqAppChanges, account.orgId));
  },
).pipe(Atom.withLabel("data:shown-hq-app-changes"));
/**
 * Holds one Mate's container's variables from outside React, through whichever account is mounted
 * in `registry`: read now, again each sampled interval while held, let go on release.
 */
function holdMateVariables(registry: AtomRegistry.AtomRegistry, serviceId: string): () => void {
  let release: (() => void) | null = null;
  const hold = (account: AccountReads | null) => {
    release?.();
    release =
      account === null || account.orgId === null
        ? null
        : account.demandDetail({ family: "mateVariables", ownerId: serviceId });
  };
  const unsubscribe = registry.subscribe(accountReadsAtom, hold, { immediate: true });
  return () => {
    unsubscribe();
    release?.();
    release = null;
  };
}

/** Where a read of one of a Mate's container's variables stands for one that asks now. */
const variableNow = Atom.family((serviceId: string) =>
  Atom.make((get): boolean | "unknown" | "waiting" => {
    const account = get(accountReadsAtom);
    if (account === null || account.orgId === null) return "unknown";
    const stream = get(account.data.stream(mateVariablesScope(account.orgId, serviceId)));
    if (stream.phase === "live") {
      const read = get(account.data.project(mateVariables, { orgId: account.orgId, serviceId }));
      const value = read.flag;
      return typeof value === "boolean" ? value : "unknown";
    }
    // Waits only for a read the live link will make; a link down or refused is no answer.
    const link = get(account.data.stream(linkKeys.zerops(account.orgId)));
    if (link.phase !== "live") return "unknown";
    return stream.phase === "connecting" ||
      stream.phase === "baselining" ||
      stream.phase === "stale" ||
      stream.phase === "idle"
      ? "waiting"
      : "unknown";
  }),
);

/**
 * One of a Mate's container's variables as its read says it now: one read for the asking, or the
 * last within its freshness. A read that did not succeed or could not say is `"unknown"`, never
 * `false`. Each step of the read has its own deadline in the stream machine.
 */
export function readMateFlag(
  registry: AtomRegistry.AtomRegistry,
  serviceId: string,
): Promise<boolean | "unknown"> {
  const release = holdMateVariables(registry, serviceId);
  return new Promise((resolve) => {
    let unsubscribe: (() => void) | null = null;
    let settled = false;
    const answer = (now: boolean | "unknown" | "waiting") => {
      if (settled || now === "waiting") return;
      settled = true;
      unsubscribe?.();
      release();
      resolve(now);
    };
    unsubscribe = registry.subscribe(variableNow(serviceId), answer, {
      immediate: true,
    });
    if (settled) unsubscribe();
  });
}

/** The organization's Zerops link as the mounted account holds it; null without one. */
const zeropsLinkPhase = Atom.make((get): StreamState["phase"] | null => {
  const account = get(accountReadsAtom);
  if (account === null || account.orgId === null) return null;
  return get(account.data.stream(linkKeys.zerops(account.orgId))).phase;
}).pipe(Atom.withLabel("data:zerops-link-phase"));

/**
 * `readMateFlag` for a container machine, which reads its flag once: a flag that could not be
 * said while the organization's link was not live yet — still logging in, or catching up — is
 * read again once the link is live, so a Mate found before the listing (`holdRoutePreview`) is
 * not left "unknown" for its life. A link refused, or the account gone, leaves it unknown.
 */
export async function readMateFlagOnceLive(
  registry: AtomRegistry.AtomRegistry,
  serviceId: string,
): Promise<boolean | "unknown"> {
  const before = registry.get(zeropsLinkPhase);
  const flag = await readMateFlag(registry, serviceId);
  if (flag !== "unknown" || before === null || before === "live") return flag;
  const live = await new Promise<boolean>((resolve) => {
    let unsubscribe: (() => void) | null = null;
    let settled = false;
    const heard = (phase: StreamState["phase"] | null) => {
      if (settled || (phase !== null && phase !== "live" && phase !== "refused")) return;
      settled = true;
      unsubscribe?.();
      resolve(phase === "live");
    };
    unsubscribe = registry.subscribe(zeropsLinkPhase, heard, { immediate: true });
    if (settled) unsubscribe();
  });
  return live ? readMateFlag(registry, serviceId) : flag;
}

/** Account/org switching replaces dependencies; every surface shares the same project reader. */
function projectReader<Key, Value>(
  projection: import("./store.ts").Projection<Key, Value>,
  key: (orgId: string, projectId: string) => Key,
  empty: Value,
) {
  return Atom.family((projectId: string) =>
    Atom.make((get): Value => {
      const account = get(accountReadsAtom);
      return account?.orgId == null
        ? empty
        : get(account.data.project(projection, key(account.orgId, projectId)));
    }),
  );
}
const mateKey = (orgId: string, projectId: string) => ({ orgId, projectId });
export const hqMateOverviewAtom = projectReader(hqMateOverview, mateKey, null);
export const hqMateRefusalAtom = projectReader(hqMateRefusal, mateKey, null);
export const hqMateAnsweredAtom = projectReader(hqMateAnswered, mateKey, false);
export const hqMateAddressAtom = projectReader(hqMateAddress, mateKey, null);
export const hqMatePresenceAtom = projectReader(hqMatePresence, mateKey, null);
export const mateWakesPreviewsAtom = projectReader(mateWakesPreviews, mateKey, false);
export const mateWakesDevCopiesAtom = projectReader(mateWakesDevCopies, mateKey, false);
export const hqMateLinkAtom = projectReader(hqMateLink, mateKey, null);
export const hqMateLinkRefusalAtom = projectReader(hqMateLinkRefusal, mateKey, null);
export const mateHealthAtom = projectReader(mateHealth, mateKey, {
  health: null,
  live: false,
});
export const mateAttentionAtom = projectReader(mateAttention, mateKey, {
  attention: null,
  live: false,
  unseen: null,
});
export const shownAttentionProjectsAtom = Atom.make((get): ReadonlyArray<string> => {
  const account = get(accountReadsAtom);
  return account?.orgId == null ? [] : get(account.data.project(attentionProjects, account.orgId));
}).pipe(
  Atom.withEquality(
    (a: ReadonlyArray<string>, b) => a.length === b.length && a.every((id, i) => id === b[i]),
  ),
);

export const shownHqMenuNavigationAtom = Atom.make(
  (get): HqNavigationRead & { readonly orgId: string | null } => {
    const account = get(accountReadsAtom);
    return account?.orgId == null
      ? { ...NOT_READ_HQ, structure: null, orgId: null }
      : {
          ...get(account.data.project(hqMenuNavigation, account.orgId)),
          orgId: account.orgId,
        };
  },
);

/** The mounted account's HQ identities, with the roster as a fallback for unnamed Mates. */
export const shownHqMateIdentitiesAtom = Atom.make(
  (get): Readonly<Record<string, HqMateIdentity>> => {
    const account = get(accountReadsAtom);
    return account?.orgId == null ? {} : get(account.data.project(hqMateIdentities, account.orgId));
  },
).pipe(Atom.withLabel("data:shown-hq-mate-identities"));

/** Personal Chief and ordinary Mate lists share the account's single partition. */
export const shownHqMateDirectoryAtom = Atom.make((get) => {
  const account = get(accountReadsAtom);
  return account?.orgId == null
    ? EMPTY_MATE_DIRECTORY
    : get(account.data.project(hqMateDirectory, account.orgId));
});
export const shownMateListProjectsAtom = Atom.make((get) => {
  const account = get(accountReadsAtom);
  return account?.orgId == null
    ? { ...NOT_READ_PROJECTS, orgId: null }
    : {
        ...get(account.data.project(organizationMateListProjects, account.orgId)),
        orgId: account.orgId,
      };
});
export const shownHqListNavigationAtom = Atom.make((get) => {
  const account = get(accountReadsAtom);
  return account?.orgId == null
    ? { ...NOT_READ_HQ, structure: null, orgId: null }
    : {
        ...get(account.data.project(hqListNavigation, account.orgId)),
        orgId: account.orgId,
      };
});
export const shownHqListedMatesAtom = Atom.make((get): HqMatesRead => {
  const account = get(accountReadsAtom);
  return account?.orgId == null
    ? NO_MATES
    : get(account.data.project(hqListedMates, account.orgId));
});
