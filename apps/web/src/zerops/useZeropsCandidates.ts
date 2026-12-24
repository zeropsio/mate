/** Web projection over the active organization's shared project/service records. */
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts";
import type {
  EnvironmentConnectionPhase,
  EnvironmentConnectionPresentation,
} from "@t3tools/client-runtime/connection";
import { useCallback, useMemo } from "react";

import {
  summarizeEnvironmentServices,
  type ZeropsEnvironmentServices,
} from "@t3tools/client-runtime/zerops";
import { normalizeOrigin } from "@t3tools/client-runtime/zerops/candidates";
import type { Shown } from "@t3tools/client-runtime/zerops/knowledge";
import {
  presentCandidates,
  heldCandidates,
  keepCandidates,
  type CandidateRow,
  type TakenBotNames,
} from "@t3tools/client-runtime/zerops/projections";
import type { PublicAddress } from "@t3tools/client-runtime/data/projections/place";
import {
  heldProjectServicesAtom,
  projectAddressesAtom,
  shownHqMateDirectoryAtom,
  shownMateVisibilityAtom,
  isListedMateProject,
  projectGoneAtom,
} from "@t3tools/client-runtime/data";
import * as Option from "effect/Option";
import { Atom } from "effect/reactivity";

import {
  mateRowsAtom,
  candidateListingWholeAtom,
  hqPlacementsAtom,
  projectMateRowAtom,
  takenBotNamesAtom,
  zeropsEnvironmentsAtom,
  type ZeropsEnvironmentEntry,
} from "../state/zerops";
import { sameValue } from "@t3tools/client-runtime/data/projections/equal";
import { shareEqual } from "@t3tools/shared/structuralSharing";
import { invalidateZerops } from "./accountInvalidations";
import { useAccountDataOptional } from "./ZeropsAccountData";
import { useInventoryRead } from "./inventoryContext";
import { useZeropsSession } from "./ZeropsSessionProvider";

export interface ZeropsCandidatePresentation extends CandidateRow {
  readonly connection?: EnvironmentConnectionPresentation;
}

/**
 * What a candidate's project holds, read per project (`candidateHoldingAtom`) and never joined
 * into the listing: each project's services answer arrives on its own, and joined into the listing
 * it made a new listing for every surface that draws one, 66 times as an overview opened.
 */
export interface CandidateHolding {
  /**
   * Its project's addresses by the one rule (`applicationPlaces`), each live, pending or off.
   * Absent while its services or routings are unread, so a row can tell "unknown" from "none".
   */
  readonly addresses?: ReadonlyArray<PublicAddress>;
  /**
   * What the environment holds — the developer's services and when its code
   * last landed — read off the same list. Absent while it is unread, like
   * `addresses`.
   */
  readonly services?: ZeropsEnvironmentServices;
}

/** A project that is not up holds nothing anyone deployed. */
const NOTHING_HELD: CandidateHolding = {
  addresses: [],
  services: {
    hostnames: [],
    deployedAt: undefined,
    deployable: [],
    statuses: [],
    pools: [],
  },
};

/** One candidate project's public access and services, as the account's projections hold them. */
export const candidateHoldingAtom = Atom.family((projectId: string) =>
  Atom.make((get): CandidateHolding => {
    const row = heldCandidates(get(mateRowsAtom)).rows.find(
      (candidate) => candidate.project.id === projectId,
    );
    if (row !== undefined && row.project.status !== "ACTIVE") return NOTHING_HELD;
    const resolved = get(heldProjectServicesAtom(projectId)).services ?? null;
    if (resolved === null) return {};
    const place = get(projectAddressesAtom(projectId));
    return {
      ...(place.state === "ready" || place.addresses.length > 0
        ? { addresses: place.addresses }
        : {}),
      services: summarizeEnvironmentServices(resolved),
    };
  }).pipe(Atom.withEquality(sameValue)),
);

/** What one candidate's project holds (`candidateHoldingAtom`). */
export function useCandidateHolding(projectId: string | undefined): CandidateHolding {
  return useAtomValue(candidateHoldingAtom(projectId ?? ""));
}

/** Several candidates' holdings, in the order asked, keyed by their ids one per line. */
const candidateHoldingsAtom = Atom.family((ids: string) =>
  Atom.make((get): ReadonlyArray<CandidateHolding> =>
    ids === "" ? [] : ids.split("\n").map((id) => get(candidateHoldingAtom(id))),
  ).pipe(Atom.withEquality(sameValue)),
);

/** What each of these candidates' projects holds, by project id (`candidateHoldingAtom`). */
export function useCandidateHoldings(
  projectIds: ReadonlyArray<string>,
): ReadonlyMap<string, CandidateHolding> {
  const key = projectIds.join("\n");
  const holdings = useAtomValue(candidateHoldingsAtom(key));
  return useMemo(
    () =>
      new Map(
        key === ""
          ? []
          : key.split("\n").flatMap((id, index) => {
              const holding = holdings[index];
              return holding === undefined ? [] : [[id, holding] as const];
            }),
      ),
    [holdings, key],
  );
}

/**
 * Connected environments, keyed the two ways a candidate row can meet one: by the Zerops project
 * its own descriptor names (one Mate per project), and by origin for one whose descriptor is not
 * read yet.
 */
export interface ZeropsConnections {
  /** Projects exactly one connected environment names; two naming one leave it to the origin. */
  readonly byProject: ReadonlyMap<string, EnvironmentId>;
  /** Origins of connected environments whose descriptor names no project, or one claimed twice. */
  readonly byOrigin: ReadonlyMap<string, EnvironmentId>;
}

/** Authenticated environments by project and by origin, so a candidate row can be matched. */
function authenticatedZeropsOrigins(
  environments: ReadonlyArray<{
    readonly environmentId: EnvironmentId;
    readonly displayUrl: string | null;
    readonly zeropsProjectId?: string | null | undefined;
    readonly connection: { readonly phase: EnvironmentConnectionPhase };
  }>,
): ZeropsConnections {
  const connected = environments.filter(
    (environment) => environment.connection.phase === "connected",
  );
  const claims = new Map<string, number>();
  for (const { zeropsProjectId } of connected)
    if (typeof zeropsProjectId === "string")
      claims.set(zeropsProjectId, (claims.get(zeropsProjectId) ?? 0) + 1);
  const byProject = new Map<string, EnvironmentId>();
  const byOrigin = new Map<string, EnvironmentId>();
  for (const environment of connected) {
    // The project its descriptor names is the match, unless two claim it: then its origin decides.
    const projectId = environment.zeropsProjectId;
    if (typeof projectId === "string" && claims.get(projectId) === 1) {
      byProject.set(projectId, environment.environmentId);
      continue;
    }
    const origin = environment.displayUrl ? normalizeOrigin(environment.displayUrl) : null;
    if (origin) byOrigin.set(origin, environment.environmentId);
  }
  return { byProject, byOrigin };
}

/**
 * A ready candidate a connected environment serves is connected to it: the one whose descriptor
 * names its project, else the one at its container's origin while no descriptor says. Milo's
 * conversation found it by its environment while /zerops, matching by origin alone, called it
 * unconnected (2026-10-10). `selectCandidates` mixes no socket phase in; this is the join.
 */
function withZeropsConnection(row: CandidateRow, connections: ZeropsConnections): CandidateRow {
  if (row.group !== "ready") return row;
  const origin =
    row.containerOrigin === undefined
      ? undefined
      : (normalizeOrigin(row.containerOrigin) ?? row.containerOrigin);
  const environmentId =
    connections.byProject.get(row.project.id) ??
    (origin === undefined ? undefined : connections.byOrigin.get(origin));
  return environmentId === undefined ? row : { ...row, group: "connected", environmentId };
}

function zeropsConnectionsByOrigin(
  environments: ReadonlyArray<{
    readonly displayUrl: string | null;
    readonly connection: EnvironmentConnectionPresentation;
  }>,
): ReadonlyMap<string, EnvironmentConnectionPresentation> {
  const byOrigin = new Map<string, EnvironmentConnectionPresentation>();
  for (const environment of environments) {
    if (!environment.displayUrl) continue;
    const origin = normalizeOrigin(environment.displayUrl);
    if (origin) byOrigin.set(origin, environment.connection);
  }
  return byOrigin;
}

/** Each row joined with the environment it is connected to, and that connection. */
function withConnectionsOf(
  environments: ReadonlyArray<ZeropsEnvironmentEntry>,
): (row: CandidateRow) => ZeropsCandidatePresentation {
  const connectedOrigins = authenticatedZeropsOrigins(environments);
  const connectionsByOrigin = zeropsConnectionsByOrigin(environments);
  return (row) => {
    const candidate = withZeropsConnection(row, connectedOrigins);
    const origin = candidate.containerOrigin ? normalizeOrigin(candidate.containerOrigin) : null;
    // The environment it is connected to speaks for its connection; else the one at its origin.
    const connection =
      (candidate.environmentId === undefined
        ? undefined
        : environments.find((entry) => entry.environmentId === candidate.environmentId)
            ?.connection) ?? (origin === null ? undefined : connectionsByOrigin.get(origin));
    return connection === undefined ? candidate : { ...candidate, connection };
  };
}

/**
 * The active organization's candidates as knowledge (DESIGN §3): the rows
 * (`mateRowsAtom`), each ready one joined with the environment connected
 * at its origin; withheld as the rows are. What each project holds is read beside it, per project
 * (`candidateHoldingAtom`), never joined in. Derived, with no writer: it reads the
 * account's registry, which starts over when the account closes.
 */
export const allCandidateListingAtom = Atom.make(
  (get): Shown<ReadonlyArray<ZeropsCandidatePresentation>> =>
    // Joined anew on every Mate's connection step: the rows of the others stay the rows they were.
    shareEqual(
      Option.getOrUndefined(get.self<Shown<ReadonlyArray<ZeropsCandidatePresentation>>>()),
      presentCandidates(get(mateRowsAtom), withConnectionsOf(get(zeropsEnvironmentsAtom))),
    ),
).pipe(Atom.withLabel("zerops:candidate-listing"));

/** Ordinary Mates and the personal header read the same presentation, partitioned by the data layer. */
const candidateListingAtom = Atom.make((get) => {
  const directory = get(shownHqMateDirectoryAtom);
  return shareEqual(
    Option.getOrUndefined(get.self<Shown<ReadonlyArray<ZeropsCandidatePresentation>>>()),
    keepCandidates(get(allCandidateListingAtom), (candidate) =>
      isListedMateProject(directory, candidate.project),
    ),
  );
});

/** Known-ID detail readers may read ordinary Mates and the Chief HQ identifies as this person's. */
const detailCandidateListingAtom = Atom.make((get) => {
  const directory = get(shownHqMateDirectoryAtom);
  return keepCandidates(
    get(allCandidateListingAtom),
    (candidate) =>
      isListedMateProject(directory, candidate.project) ||
      (directory.myChief.kind === "present" &&
        directory.myChief.projectId === candidate.project.id),
  );
});

export const ownChiefCandidateAtom = Atom.make((get) => {
  const { myChief } = get(shownHqMateDirectoryAtom);
  return myChief.kind === "present"
    ? heldCandidates(get(allCandidateListingAtom)).rows.find(
        (row) => row.project.id === myChief.projectId,
      )
    : undefined;
});

const heldCandidateRowsAtom = Atom.make(
  (get) => heldCandidates(get(candidateListingAtom)).rows,
).pipe(Atom.withEquality(sameValue));

/** Held rows for readers that draw content, without claiming the listing is fresh or complete. */
export function useHeldZeropsCandidates() {
  return useAtomValue(heldCandidateRowsAtom);
}

const heldDetailCandidateRowsAtom = Atom.make(
  (get) => heldCandidates(get(detailCandidateListingAtom)).rows,
).pipe(Atom.withEquality(sameValue));

/** A detail route keeps its own Chief available without adding it to any picker. */
export function useHeldZeropsDetailCandidates(
  /** The Mate a page is about, which the listing may not have read yet. */
  pageProjectId?: string,
) {
  return useAtomValue(
    pageProjectId === undefined
      ? heldDetailCandidateRowsAtom
      : pageCandidateRowsAtom(pageProjectId),
  );
}

/**
 * One Mate's row for a page that names its project: the listing's once it has read the project,
 * else the project's own reads' (`projectMateRowAtom`), so the page never waits for every project
 * of the organization.
 */
const detailCandidateAtom = Atom.family((projectId: string) =>
  Atom.make((get): ZeropsCandidatePresentation | undefined => {
    const listed = get(heldDetailCandidateRowsAtom).find((row) => row.project.id === projectId);
    if (listed?.presence === "known") return listed;
    const row = get(projectMateRowAtom(projectId));
    return row === undefined ? listed : withConnectionsOf(get(zeropsEnvironmentsAtom))(row);
  }).pipe(Atom.withEquality(sameValue)),
);

/**
 * A Mate as HQ alone holds it, while no Zerops read of its project has answered: the shape the
 * listing gives a project whose services are unread, its status unknown too. What HQ decides of the
 * Mate can be offered on it; what its container or its project decides cannot (`presence`).
 */
const hqMateRowAtom = Atom.family((projectId: string) =>
  Atom.make((get): ZeropsCandidatePresentation | undefined => {
    const hq = get(hqPlacementsAtom)?.get(projectId);
    // A project proven deleted has no answer to wait for.
    if (hq?.mate == null || get(projectGoneAtom(projectId))) return undefined;
    return {
      key: projectId,
      project: { id: projectId, name: hq.mateName ?? "", status: { unknown: "unread" }, hq },
      group: "unavailable",
      presence: "unknown",
    };
  }).pipe(Atom.withEquality(sameValue)),
);

/**
 * The listing's rows, and while Zerops has not listed the organization yet each Mate HQ names: the
 * Board's faces wait for HQ alone and fill in as the listing arrives. The Overview draws the menu's
 * rows (`useMenuRows`).
 */
const namedCandidateRowsAtom = Atom.make((get): ReadonlyArray<ZeropsCandidatePresentation> => {
  const listing = get(candidateListingAtom);
  const { rows } = heldCandidates(listing);
  if (listing.state === "known") return rows;
  const directory = get(shownHqMateDirectoryAtom);
  const listed = new Set(rows.map((row) => row.project.id));
  const named = [...(get(hqPlacementsAtom)?.keys() ?? [])].flatMap((projectId) => {
    // One HQ opens to the reader alone: it does so for a reader of its Zerops project, so the
    // listing brings it too, and no card is taken back.
    if (listed.has(projectId) || get(shownMateVisibilityAtom(projectId)) !== "open") return [];
    const row = get(hqMateRowAtom(projectId));
    return row !== undefined && isListedMateProject(directory, row.project) ? [row] : [];
  });
  return named.length === 0 ? rows : [...rows, ...named];
}).pipe(Atom.withEquality(sameValue));

const NO_CANDIDATE = Atom.make<ZeropsCandidatePresentation | undefined>(undefined);

/** The Mate a page is about: its row once a read answered, and until then what HQ alone holds. */
export function usePageMate(projectId: string | undefined) {
  const candidate = useAtomValue(
    projectId === undefined ? NO_CANDIDATE : detailCandidateAtom(projectId),
  );
  const held = useAtomValue(projectId === undefined ? NO_CANDIDATE : hqMateRowAtom(projectId));
  return { candidate, mate: candidate ?? held };
}

/** The listing's held detail rows, with a page's own Mate among them before the listing has it. */
const pageCandidateRowsAtom = Atom.family((projectId: string) =>
  Atom.make((get): ReadonlyArray<ZeropsCandidatePresentation> => {
    const rows = get(heldDetailCandidateRowsAtom);
    if (rows.some((row) => row.project.id === projectId)) return rows;
    const own = get(detailCandidateAtom(projectId)) ?? get(hqMateRowAtom(projectId));
    return own === undefined ? rows : [...rows, own];
  }),
);

export function useZeropsCandidates() {
  const read = useCandidateRead(candidateListingAtom);
  /** The rows to draw as soon as HQ names them (`namedCandidateRowsAtom`). */
  const named = useAtomValue(namedCandidateRowsAtom);
  return { ...read, named };
}

export function useZeropsDetailCandidates() {
  return useCandidateRead(detailCandidateListingAtom);
}

function useCandidateRead(
  listingAtom: Atom.Atom<Shown<ReadonlyArray<ZeropsCandidatePresentation>>>,
): {
  /**
   * The active organization's candidates as knowledge (DESIGN §3), and the
   * only way they are handed out: a surface reads it through the
   * `projections` selectors (`heldCandidates`, `findCandidate`,
   * `takenBotNames`, `candidatesNotice`), so "no projects" is only ever read
   * off a known, complete listing. A re-read keeps the list already read up
   * while the fresh baseline lands.
   */
  readonly listing: Shown<ReadonlyArray<ZeropsCandidatePresentation>>;
  /** A read is in flight: the header's spinner, never a reason to paint less. */
  readonly isLoading: boolean;
  /** Every project this person can see is accounted for, even while containers are unread. */
  readonly wholeForPerson: boolean;
  readonly error: string | null;
  readonly refresh: () => void;
} {
  const { organizationStatus, status } = useZeropsSession();
  const account = useAccountDataOptional();
  const inventory = useInventoryRead();
  const listing = useAtomValue(listingAtom);
  const wholeForPerson = useAtomValue(candidateListingWholeAtom);
  const canLoad = status === "signed-in" && organizationStatus === "selected";
  const isLoading = inventory?.isLoading !== false || !canLoad;
  const activeOrganizationRef = account?.organization ?? null;

  // The header's reload, and a refused listing's Try again: the account's store asks again — a
  // refusal it holds revives only so — and the active organization's inventory is read again
  // (DESIGN §6.2).
  const retryAccount = account?.retry;
  const refresh = useCallback(() => {
    retryAccount?.();
    if (activeOrganizationRef === null) return;
    invalidateZerops({ topic: "inventory", organization: activeOrganizationRef });
  }, [activeOrganizationRef, retryAccount]);

  return { listing, wholeForPerson, isLoading, error: inventory?.error ?? null, refresh };
}

/** The names the active organization's Mates go by, known with HQ's structure (`takenBotNamesAtom`). */
export function useTakenBotNames(): TakenBotNames {
  return useAtomValue(takenBotNamesAtom);
}
