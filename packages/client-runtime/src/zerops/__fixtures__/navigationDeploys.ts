import type { HqNavigationCreationFailed, HqNavigationJob } from "@t3tools/shared/hqStream";

import { readNavigationEnvironments } from "../hq/environments.ts";

/** The newer of two jobs: the higher id, as HQ numbers them. */
const newer = (left: { readonly id: string }, right: { readonly id: string }) =>
  left.id.length !== right.id.length ? left.id.length > right.id.length : left.id > right.id;

/**
 * An environment as HQ's navigation sends it, of a whole one: a Zerops environment's jobs in brief
 * (mate-hq `deploys/view.Summary`), a Git one as it is.
 */
function sentByNavigation(environment: unknown): unknown {
  const { jobs, ...record } = environment as {
    readonly target?: { readonly kind?: string };
    readonly jobs?: ReadonlyArray<HqNavigationJob>;
  };
  if (record.target?.kind !== "zerops" || jobs === undefined) return environment;
  const services = new Map<string, { latest: HqNavigationJob; live: HqNavigationJob | null }>();
  let delta: HqNavigationJob | undefined;
  const creationsFailed: Array<HqNavigationCreationFailed> = [];
  for (const job of jobs) {
    if (job.kind === "delta") {
      if (delta === undefined || newer(job, delta)) delta = job;
      if (
        job.cause === "release" &&
        job.ref !== null &&
        ["failed", "refused", "unresolved"].includes(job.state)
      )
        creationsFailed.push({ tag: job.ref, services: job.services ?? [], endedAt: job.endedAt });
      continue;
    }
    if (job.service === null) continue;
    const held = services.get(job.service);
    const live = held?.live ?? null;
    const runs =
      job.kind === "deploy" &&
      job.state === "live" &&
      (live === null ||
        (job.endedAt ?? "") > (live.endedAt ?? "") ||
        ((job.endedAt ?? "") === (live.endedAt ?? "") && newer(job, live)));
    services.set(job.service, {
      latest: held === undefined || newer(job, held.latest) ? job : held.latest,
      live: runs ? job : live,
    });
  }
  creationsFailed.sort((left, right) => (right.endedAt ?? "").localeCompare(left.endedAt ?? ""));
  return {
    ...record,
    services: [...services]
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
      .map(([service, jobs]) => ({ service, ...jobs })),
    ...(delta === undefined ? {} : { delta }),
    inFlight: jobs.some((job) => job.endedAt === null),
    creationsFailed,
  };
}

/**
 * Navigation's `deploys:<appId>` environments as the web reads them, of whole ones: a Zerops one
 * with its jobs' brief, the outside production last. Design flows and seeds give the same whole
 * environments their `app-deploys` rows carry.
 */
export function navigationEnvironmentsOf(environments: ReadonlyArray<unknown>) {
  const { environments: read, outside } = readNavigationEnvironments(
    environments.map(sentByNavigation),
  );
  return [...read, ...(outside === undefined ? [] : [outside])];
}
