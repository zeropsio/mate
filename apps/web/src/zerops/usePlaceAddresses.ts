/**
 * A project's addresses while the surface showing them is drawn, as the place's door answers them
 * (`placePage`): no read of its own. Where the organization's routings
 * are refused to the viewer, the surface holds that project's own listing while it is drawn.
 */
import {
  addressControlOf,
  PROJECT_ROUTINGS_LISTING,
  type OperationProgress,
} from "@t3tools/client-runtime/data";
import {
  placePage,
  placeWrites,
  type AddressStop,
  type PlaceAddresses,
  type PlaceWrites,
} from "@t3tools/client-runtime/data/projections/place";
import { Atom } from "effect/reactivity";
import { useCallback, useMemo } from "react";

import { randomUUID } from "~/lib/utils";

import { useAccountOperations } from "./accountOperations";
import { addressTrouble, type AddressWrite } from "./addressWrite";
import { writeTrouble } from "./zeropsWrite";

import { useAccountDataOptional, useDetailDemand, useProjection } from "./ZeropsAccountData";

export interface PlaceAddressesView extends PlaceAddresses {
  /** Read from an account's store; outside one (a test, the hand-over page) nothing is read. */
  readonly bound: boolean;
  /** The person's try now, for what the account observes. */
  readonly again: () => void;
}

/** A project's addresses outside an account or without a project: reading, nothing listed. */
const NOT_READ_PLACE: PlaceAddresses = {
  state: "reading",
  addresses: [],
  domains: [],
  zerops: [],
  ips: { zoneHasSharedV4: false },
  portsState: "reading",
  ports: [],
  webTargets: [],
  portTargets: [],
  readsProject: false,
  nothingDeployed: false,
  open: [],
  lacksOwnDomain: false,
};

const NOT_READ = Atom.make(NOT_READ_PLACE);

const NO_WRITES = Atom.make<PlaceWrites>({
  place: NOT_READ_PLACE,
  busy: {},
  stops: [],
  unsure: [],
});

const NOTHING_TO_TRY = () => {};

/**
 * One project's addresses as `placePage` answers them, holding the project's own routings listing
 * while it is drawn where the organization's are refused to the viewer; reading without a key.
 */
export function usePlacePage(
  key: { readonly orgId: string; readonly projectId: string } | null,
): PlaceAddresses {
  const place = useProjection(placePage, key, NOT_READ);
  useDetailDemand(
    "publicRouting",
    PROJECT_ROUTINGS_LISTING,
    key !== null && place.readsProject ? key.projectId : null,
  );
  return place;
}

/** What the person is told of a write Zerops did not take, or that ended failed; `null` otherwise. */
function addressStopWords(
  progress: OperationProgress,
  evidence: string | null,
  write: AddressWrite,
): string | null {
  if (progress.stage === "refused") return addressTrouble(progress.code, write) ?? progress.reason;
  return writeTrouble(progress, evidence);
}

/** Why each control's last write stopped, as said, oldest first. */
const troubleOf = (stops: ReadonlyArray<AddressStop>): ReadonlyMap<string, string> =>
  new Map(
    stops.flatMap((stop) => {
      const words = addressStopWords(stop.end, null, stop.write);
      return words === null ? [] : [[stop.control, words] as const];
    }),
  );

type Intent = Parameters<ReturnType<typeof useAccountOperations>["submit"]>[0];

/** The Addresses page's place with our writes on it, and how it writes. */
export interface PlaceWritesView {
  readonly place: PlaceAddresses;
  /** Writes under way, by the control they hold (`addressControlOf`), with the kind of each. */
  readonly busy: ReadonlyMap<string, AddressWrite["kind"]>;
  /** Why the last write of a control stopped, oldest first. */
  readonly trouble: ReadonlyMap<string, string>;
  /** Controls whose last write may have landed: not offered again. */
  readonly unsure: ReadonlySet<string>;
  /**
   * Resolves `true` once Zerops took the write, or its answer was lost and is being asked again;
   * `false` where it was refused (the trouble says why) or its control is busy already. One the
   * page asks by itself (`quiet`) is let go of at once: nobody pressed, so a refusal is not said.
   */
  readonly write: (write: AddressWrite, how?: { readonly quiet: boolean }) => Promise<boolean>;
  /** Lets go of why a control's last write stopped: the person moved on from it. */
  readonly forget: (control: string) => void;
}

/**
 * One project's addresses with our writes on them as `placeWrites` answers them (the Addresses
 * page), holding the project's own routings listing as `usePlacePage` does. Each write is one of
 * the account's operations; the store holds it, so a page left and opened again still shows it.
 */
export function usePlaceWrites(key: {
  readonly orgId: string;
  readonly projectId: string;
}): PlaceWritesView {
  const operations = useAccountOperations();
  const answer = useProjection(placeWrites, key, NO_WRITES);
  useDetailDemand(
    "publicRouting",
    PROJECT_ROUTINGS_LISTING,
    answer.place.readsProject ? key.projectId : null,
  );
  const { busy, stops, unsure } = answer;
  const write = useCallback(
    async (write: AddressWrite, how?: { readonly quiet: boolean }): Promise<boolean> => {
      if (busy[addressControlOf(write)] !== undefined) return false;
      const requestId = randomUUID();
      const quiet = how?.quiet === true;
      const answered = operations.submit({ ...write, orgId: key.orgId } as Intent, requestId);
      // Recorded as the submit starts: let go of before any refusal can be drawn.
      if (quiet) operations.dismiss(requestId);
      try {
        const { progress, evidence } = await answered;
        if (quiet) operations.dismiss(requestId);
        // A lost answer is asked again: followed to its end like a taken one.
        return (
          progress.stage === "uncertain" || addressStopWords(progress, evidence, write) === null
        );
      } catch {
        return false;
      }
    },
    [busy, key.orgId, operations],
  );
  const forget = useCallback(
    (control: string) => {
      const stop = stops.find((each) => each.control === control);
      if (stop !== undefined) operations.dismiss(stop.requestId);
    },
    [operations, stops],
  );
  return useMemo(
    () => ({
      place: answer.place,
      busy: new Map(Object.entries(busy)),
      trouble: troubleOf(stops),
      unsure: new Set(unsure),
      write,
      forget,
    }),
    [answer.place, busy, forget, stops, unsure, write],
  );
}

/** The project's addresses; unbound, reading nothing, outside an account or without a project. */
export function usePlaceAddresses(projectId: string | undefined): PlaceAddressesView {
  const account = useAccountDataOptional();
  const orgId = account?.orgId ?? null;
  const key = useMemo(
    () => (orgId === null || projectId === undefined ? null : { orgId, projectId }),
    [orgId, projectId],
  );
  const place = usePlacePage(key);
  const bound = key !== null && account !== null;
  return { ...place, bound, again: account?.retry ?? NOTHING_TO_TRY };
}
