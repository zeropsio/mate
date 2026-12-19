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

/** A job that ended deploying nothing: the build's own failure, or HQ's refusal. */
export const jobFailed = (job: Pick<HqJob, "state">): boolean =>
  job.state === "failed" || job.state === "refused";

/** An environment as HQ sends it: its record with its identity (id and target). */
export type CanonicalHqEnvironment = HqNavigationEnvironment;
/** An environment's record without its identity: what `CanonicalHqEnvironment` adds its id and target to. */
export type HqEnvironment = Omit<HqNavigationEnvironment, "id" | "target">;

/** A service's deploys: its newest job, and the newest that went live. */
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
      services.set(job.service, { latest: job, live: job.state === "live" ? job : null });
    } else if (held.live === null && job.state === "live") {
      services.set(job.service, { ...held, live: job });
    }
  }
  return services;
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

const { jobs: _zeropsJobs, ...zeropsSummaryFields } = HqNavigationEnvironment.fields;
const { jobs: _gitJobs, ...gitSummaryFields } = HqGitNavigationEnvironment.fields;
/** An environment as navigation carries it once its jobs are read on demand: their brief. */
const readSummaryEnvironment = Schema.decodeUnknownOption(
  Schema.Union([
    Schema.Struct({ ...gitSummaryFields, ...HqNavigationJobsSummary.fields }),
    Schema.Struct({ ...zeropsSummaryFields, ...HqNavigationJobsSummary.fields }).check(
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
 * An environment as navigation carries it: its record and its jobs' brief, never the jobs
 * themselves, which only the application's `app-deploys` carries (`knownAppDeliveries`).
 */
export type HqNavigationDeliveryEnvironment = WithoutJobs<HqDeliveryEnvironment> &
  EnvironmentJobsSummary & {
    /** A Git environment's push jobs, which navigation keeps whole: it has no brief of them. */
    readonly jobs?: HqDeliveryEnvironment["jobs"];
  };

/** The newer of two jobs: the higher id, as HQ numbers them. */
const newerJob = (left: { readonly id: string }, right: { readonly id: string }) =>
  left.id.length !== right.id.length ? left.id.length > right.id.length : left.id > right.id;

/**
 * HQ's brief as HQ said it, each part it did not say read from the jobs it sent, as HQ reads it
 * (mate-hq `deploys/view.Summary`): an HQ before the brief still sends the jobs whole.
 */
function summaryOf(
  said: Partial<EnvironmentJobsSummary>,
  jobs: ReadonlyArray<HqNavigationJob> | undefined,
): EnvironmentJobsSummary {
  const all = jobs ?? [];
  const services = new Map<string, { latest: HqNavigationJob; live: HqNavigationJob | null }>();
  let delta: HqNavigationJob | null = null;
  const creationsFailed: Array<HqNavigationCreationFailed> = [];
  for (const job of all) {
    if (job.kind === "delta") {
      if (delta === null || newerJob(job, delta)) delta = job;
      if (
        job.cause === "release" &&
        job.ref !== null &&
        (job.state === "failed" || job.state === "refused" || job.state === "unresolved")
      )
        creationsFailed.push({ tag: job.ref, services: job.services ?? [], endedAt: job.endedAt });
      continue;
    }
    if (job.service === null) continue;
    const held = services.get(job.service);
    const latest = held === undefined || newerJob(job, held.latest) ? job : held.latest;
    const runs =
      job.kind === "deploy" &&
      job.state === "live" &&
      (held?.live == null ||
        (job.endedAt ?? "") > (held.live.endedAt ?? "") ||
        ((job.endedAt ?? "") === (held.live.endedAt ?? "") && newerJob(job, held.live)));
    services.set(job.service, { latest, live: runs ? job : (held?.live ?? null) });
  }
  creationsFailed.sort((left, right) => (right.endedAt ?? "").localeCompare(left.endedAt ?? ""));
  return {
    services:
      said.services ??
      [...services]
        .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
        .map(([service, { latest, live }]) => ({ service, latest, live })),
    delta: said.delta ?? delta,
    inFlight: said.inFlight ?? all.some((job) => job.endedAt === null),
    creationsFailed: said.creationsFailed ?? creationsFailed,
  };
}

/**
 * Each environment as navigation reads it: whole as HQ before wire 7 still sends it, its jobs left
 * out, so no reader of navigation draws jobs it may not hold.
 */
export function readNavigationEnvironments(value: unknown): {
  readonly environments: ReadonlyArray<HqNavigationDeliveryEnvironment>;
  readonly unread: ReadonlyArray<UnreadEnvironment>;
  readonly outside?: HqOutsideEnvironment;
} {
  return readEnvironmentsWith(value, (sent) => {
    const said = Option.getOrElse(
      readJobsSummary(sent),
      (): Partial<EnvironmentJobsSummary> => ({}),
    );
    const whole = readDeliveryEnvironment(sent);
    if (Option.isSome(whole)) {
      const { jobs, ...environment } = whole.value;
      // A Git environment keeps its push jobs (HQ keeps them at wire 7); a Zerops one its brief.
      if (environment.target.kind !== "zerops")
        return Option.some({
          ...whole.value,
          ...summaryOf(said, []),
        } as HqNavigationDeliveryEnvironment);
      return Option.some({
        ...environment,
        ...summaryOf(said, jobs as ReadonlyArray<HqNavigationJob>),
      } as HqNavigationDeliveryEnvironment);
    }
    return Option.map(
      readSummaryEnvironment(sent),
      ({
        services: _services,
        delta: _delta,
        inFlight: _inFlight,
        creationsFailed: _failed,
        ...environment
      }) => ({ ...environment, ...summaryOf(said, undefined) }) as HqNavigationDeliveryEnvironment,
    );
  });
}

const readJobsSummary = Schema.decodeUnknownOption(HqNavigationJobsSummary);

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
