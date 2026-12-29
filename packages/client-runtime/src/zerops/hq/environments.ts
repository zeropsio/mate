import {
  HqGitNavigationEnvironment,
  HqNavigationEnvironment,
  HqNavigationJobsSummary,
  type HqNavigationJob,
  type HqNavigationCreationFailed,
  type HqNavigationServiceJobs,
} from "@t3tools/shared/hqStream";
/**
 * An application's stage and production as HQ's structure carries them (SPEC §3.2b): each
 * environment's record — its project, tier, name, the branches it follows, its place in the order
 * they were declared, whether HQ holds a working deploy token for it — and its newest jobs (the
 * deploy-jobs design): each a deploy of one service at one commit, or a delta importing what a
 * changed tier adds, asked for by an event, where it stands, and once it ended, when and why. HQ
 * sends them to whoever may read the application's changes (`read_change`); one who only sees the
 * application gets none.
 *
 * The contract is `@t3tools/shared/hqStream`'s; a set this build cannot read is not known, and never
 * takes the structure beside it down.
 *
 * @module hq/environments
 */
import { HqOutsideEnvironment } from "@t3tools/shared/hqEnvironment";
import { HqOperation } from "./client.ts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

/** A job of an environment, as HQ's record holds it. */
export type HqJob = HqNavigationJob;

/** A job HQ has not ended: one more state of it is to come. */
export const jobInFlight = (job: Pick<HqJob, "state">): boolean =>
  job.state === "queued" || job.state === "submitting" || job.state === "building";

/**
 * Whether this build knows every word of the job. One newer than it may say that asking again
 * changes nothing or does harm, so such a job is never offered again.
 */
export const jobUnderstood = (
  job: Pick<HqJob, "state" | "cause" | "deployKey" | "evidence">,
): boolean => ![job.state, job.cause, job.deployKey, job.evidence?.nextActor].includes("unknown");

/** A job that ended deploying nothing: the build's own failure, or HQ's refusal. */
export const jobFailed = (job: Pick<HqJob, "state">): boolean =>
  job.state === "failed" || job.state === "refused";

/** A job whose version HQ saw run: it went live, or its subdomain alone stayed unresolved after that. */
const jobWentLive = (job: Pick<HqJob, "state" | "verifiedVersionId">): boolean =>
  job.state === "live" || (job.state === "unresolved" && job.verifiedVersionId != null);

/** An environment as HQ sends it: its record with its identity (id and target). */
export type CanonicalHqEnvironment = HqNavigationEnvironment;
/** An environment's record without its identity: what `CanonicalHqEnvironment` adds its id and target to. */
export type HqEnvironment = Omit<HqNavigationEnvironment, "id" | "target">;

/**
 * A service's deploys: its newest job, or the older one that replaced it as the service moved back
 * to its code, and the newest that went live.
 */
export interface ServiceJobs {
  readonly latest: HqJob;
  readonly live: HqJob | null;
}

/** An environment's deploys by service hostname: each one's newest job, and its newest live one. */
export function jobsByService(
  environment: Pick<HqEnvironment, "jobs">,
): ReadonlyMap<string, ServiceJobs> {
  const services = new Map<string, ServiceJobs>();
  for (const job of environment.jobs) {
    if (job.kind !== "deploy" || job.service === null) continue;
    const held = services.get(job.service);
    // Newest first: a service's first job is its newest, its first live one its newest live.
    if (held === undefined) {
      services.set(job.service, { latest: job, live: jobWentLive(job) ? job : null });
    } else {
      const replaced = held.latest.state === "superseded" && held.latest.supersededBy === job.id;
      services.set(job.service, {
        latest: replaced ? job : held.latest,
        live: held.live ?? (jobWentLive(job) ? job : null),
      });
    }
  }
  return services;
}

/** A service's deploys as they count for its environment now (`standingJobs`). */
interface StandingJobs {
  readonly deploy: ServiceJobs | undefined;
  /** Its newest job is of a commit the Stage has left: HQ refuses it again. */
  readonly left: boolean;
}

/**
 * A service's deploys as its environment wants its code now, the one answer for its page and the
 * menu. A job that ended without a version, of a commit its Stage has `left`, says nothing of the
 * Stage any more: the deploy the service runs stands (`undefined`: it runs none). One HQ could not
 * follow stays, because a person must still look at it in Zerops.
 */
export function standingJobs(
  environment: Pick<HqEnvironment, "jobs">,
): ReadonlyMap<string, StandingJobs> {
  const standing = new Map<string, StandingJobs>();
  for (const [service, deploy] of jobsByService(environment)) {
    const { latest, live } = deploy;
    const left = latest.left === true;
    const over = left && (jobFailed(latest) || latest.state === "skipped");
    const runs = live === null ? undefined : { latest: live, live };
    standing.set(service, { deploy: over ? runs : deploy, left });
  }
  return standing;
}

/**
 * Additive delivery reader: Git uses its push schema, Zerops its deploy jobs. A production carries
 * the operation HQ shows on it (`HqOperation`: its removal, open or stopped), read apart so one this
 * build cannot read never takes the environment away.
 */
export type HqDeliveryEnvironment = (CanonicalHqEnvironment | HqGitNavigationEnvironment) & {
  readonly operation?: HqOperation;
};
const readOperation = Schema.decodeUnknownOption(HqOperation);
const readDeliveryEnvironment = Schema.decodeUnknownOption(
  Schema.Union([
    HqGitNavigationEnvironment,
    HqNavigationEnvironment.check(
      Schema.makeFilter((environment) =>
        environment.target.kind === "zerops" ? undefined : "Expected Zerops deploy jobs",
      ),
    ),
  ]),
);

const readOutsideEnvironment = Schema.decodeUnknownOption(HqOutsideEnvironment);

const { jobs: _jobs, ...withoutJobs } = HqNavigationEnvironment.fields;
/**
 * An environment as navigation carries it: a Git one with its push jobs, a Zerops one with their
 * brief, its jobs being on `app-deploys` only.
 */
const readNavigationEnvironment = Schema.decodeUnknownOption(
  Schema.Union([
    HqGitNavigationEnvironment,
    Schema.Struct({ ...withoutJobs, ...HqNavigationJobsSummary.fields }).check(
      Schema.makeFilter((environment) =>
        environment.target.kind === "zerops" ? undefined : "Expected a Zerops environment",
      ),
    ),
  ]),
);

/**
 * What navigation says of an environment's jobs (`HqNavigationJobsSummary`, HQ's brief), each part
 * told: what the menu, the cards and the stage marks draw without the application's deploys.
 */
export interface EnvironmentJobsSummary {
  /** Each service's newest job and the deploy it runs (`null`: none live), by service name. */
  readonly services: ReadonlyArray<HqNavigationServiceJobs>;
  /** Its newest creation of services (`kind: "delta"`); `null`: none. */
  readonly delta: HqNavigationJob | null;
  /** Some job of it has not ended. */
  readonly inFlight: boolean;
  /** Each release's creation of services here that ended failed, refused or unresolved, newest first. */
  readonly creationsFailed: ReadonlyArray<HqNavigationCreationFailed>;
}

type WithoutJobs<T> = T extends unknown ? Omit<T, "jobs"> : never;

/** A Zerops environment as navigation carries it (`HqNavigationDeliveryEnvironment`). */
export type NavigationEnvironment = WithoutJobs<
  CanonicalHqEnvironment & { readonly operation?: HqOperation }
> &
  EnvironmentJobsSummary;

/**
 * An environment as navigation carries it: its record and its jobs' brief. A Git environment, which
 * has no brief, carries its push jobs whole; a Zerops one's are on the application's `app-deploys`
 * alone (`knownAppDeliveries`).
 */
export type HqNavigationDeliveryEnvironment =
  | (NavigationEnvironment & { readonly jobs?: undefined })
  | (HqGitNavigationEnvironment & { readonly operation?: HqOperation } & EnvironmentJobsSummary);

const NO_BRIEF: EnvironmentJobsSummary = {
  services: [],
  delta: null,
  inFlight: false,
  creationsFailed: [],
};

/** Each environment as navigation carries it. */
export function readNavigationEnvironments(value: unknown): {
  readonly environments: ReadonlyArray<HqNavigationDeliveryEnvironment>;
  readonly unread: ReadonlyArray<UnreadEnvironment>;
  readonly outside?: HqOutsideEnvironment;
} {
  return readEnvironmentsWith(value, (sent) =>
    Option.map(readNavigationEnvironment(sent), (environment): HqNavigationDeliveryEnvironment =>
      "jobs" in environment
        ? { ...environment, ...NO_BRIEF }
        : { ...environment, delta: environment.delta ?? null },
    ),
  );
}

/** An environment HQ sent that this build cannot read: what is still legible of it, to name it. */
export interface UnreadEnvironment {
  readonly id: string | null;
  readonly name: string | null;
  /** Its tier where that much is legible. */
  readonly tier: "stage" | "production" | null;
}

/** The one place an unreadable environment is said: every surface that draws it uses these words. */
export const UNREAD_ENVIRONMENT_LINE = "Could not be read by this version";

export function unreadEnvironmentsWords(unread: ReadonlyArray<UnreadEnvironment>): string | null {
  if (unread.length === 0) return null;
  const names = unread.map(({ name, tier }) => name ?? tier ?? "An environment");
  return `${names.join(", ")} could not be read by this version of Mate. Reload to update it; the environment is still there.`;
}

const legible = (record: unknown, key: string): string | null => {
  const value = typeof record === "object" && record !== null ? Reflect.get(record, key) : null;
  return typeof value === "string" ? value : null;
};

/**
 * Each environment is read on its own: one this build cannot read is listed as unread beside the
 * ones it can, never taking them down. The application's outside production is its production with
 * nothing to deploy, read apart from the ones it delivers to (`outside`; absent where none stands).
 * The `hqApp` family calls it once per record HQ sends; readers take the family's typed value.
 */
export function readDeliveryEnvironments(value: unknown): {
  readonly environments: ReadonlyArray<HqDeliveryEnvironment>;
  readonly unread: ReadonlyArray<UnreadEnvironment>;
  readonly outside?: HqOutsideEnvironment;
} {
  return readEnvironmentsWith(value, readDeliveryEnvironment);
}

function readEnvironmentsWith<E extends { readonly id: string }>(
  value: unknown,
  readEnvironment: (sent: unknown) => Option.Option<E>,
): {
  readonly environments: ReadonlyArray<E & { readonly operation?: HqOperation }>;
  readonly unread: ReadonlyArray<UnreadEnvironment>;
  readonly outside?: HqOutsideEnvironment;
} {
  const environments: Array<E & { readonly operation?: HqOperation }> = [];
  const unread: UnreadEnvironment[] = [];
  let outside: HqOutsideEnvironment | undefined;
  for (const sent of Array.isArray(value) ? value : []) {
    const read = readEnvironment(sent);
    if (Option.isSome(read)) {
      const operation = Option.getOrUndefined(readOperation(Reflect.get(sent, "operation")));
      environments.push(operation === undefined ? read.value : { ...read.value, operation });
      continue;
    }
    const said = readOutsideEnvironment(sent);
    if (Option.isSome(said)) {
      outside = said.value;
      continue;
    }
    const tier = legible(sent, "tier");
    unread.push({
      id: legible(sent, "id"),
      name: legible(sent, "name"),
      tier: tier === "stage" || tier === "production" ? tier : null,
    });
  }
  return { environments, unread, ...(outside === undefined ? {} : { outside }) };
}
