// The services the account holds of one project: the shapes the service family and
// `data/projections/services.ts` fill and the deployment rule reads.
import type { ZeropsService } from "./api/service.ts";
import type { ServiceStatus } from "./platformStatus.ts";
import type { ScopeFreshness } from "./scopeFreshness.ts";

/**
 * A service as its row says it, with the project it belongs to. A field the row states as `null`
 * is kept: a service whose active version is `null` runs nothing, which is not unsaid.
 */
export interface ServiceValue extends ZeropsService {
  readonly projectId: string;
  readonly clientId?: string;
  /** Only the active deploy's id and display label, where the listing carries them. */
  readonly userData?: ReadonlyArray<{ readonly key?: string; readonly content?: string | null }>;
  /** The version the active one replaced, held while no row states the active one's source. */
  readonly versionBefore?: { readonly id: string; readonly source: string | null };
}

export interface ProjectServices extends Omit<ScopeFreshness, "complete"> {
  /** The project's services by name; `undefined` until a listing of the project is read. */
  readonly services: ReadonlyArray<ServiceValue> | undefined;
}

/** A Mate's container as HQ tells it, no Zerops row of it read. */
export interface ToldContainer {
  readonly id: string;
  readonly status: ServiceStatus;
  /** Where HQ says the Mate answers; absent where it names no address to the reader. */
  readonly told: { readonly origin?: string };
  /** The Mate ran in it before: STARTING, it starts again. */
  readonly startedBefore?: true;
}

export interface ProjectContainers extends Omit<ScopeFreshness, "complete"> {
  /** The project's Mate containers; `undefined` while nothing read says them. */
  readonly services: ReadonlyArray<ServiceValue | ToldContainer> | undefined;
  /** HQ places no Mate in the project, so its services are read only once it is opened. */
  readonly unasked?: true;
}
