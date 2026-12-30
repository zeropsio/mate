/**
 * What a service really runs, the one answer: Zerops' active version read beside HQ's deploys. Every
 * screen that names, compares or doubts what runs asks here.
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 *
 * @module serviceRun
 */
import { listWords } from "@t3tools/shared/listWords";

import { deployedCommit, deployedVersion, type EnvironmentServiceState } from "./groupRows.ts";
import { type HqJob, jobInFlight } from "./hq/environments.ts";
import { shortCommit } from "./versionName.ts";
import { isReleaseTag } from "./release.ts";

export type ServiceRun =
  /** The version HQ last put live, also while a newer deploy builds. */
  | { readonly kind: "ours"; readonly job: HqJob }
  /** Another version than HQ's last live one: `label` as its name reads, `sha` where that spells one. */
  | {
      readonly kind: "by-hand";
      readonly label: string | undefined;
      readonly sha: string | undefined;
      readonly last: HqJob;
    }
  /** HQ's newest deploy may be changing it now. */
  | { readonly kind: "moving" }
  /** `last`: HQ put code there and the service was made again since. */
  | { readonly kind: "nothing"; readonly last: HqJob | null }
  /** Zerops is not read here: HQ's last live deploy. */
  | { readonly kind: "recorded"; readonly job: HqJob }
  /** Neither Zerops nor HQ tells. */
  | { readonly kind: "untold" };

/** The version a live job stands on: its own, or the one HQ found already running its commit. */
const jobVersion = (job: HqJob): string | null => job.appVersionId ?? job.verifiedVersionId ?? null;

/** What a service's run is told from. */
export type ServiceRunFacts = Pick<
  EnvironmentServiceState,
  "activeVersionId" | "appVersionName" | "deploy"
>;

export function serviceRun(state: ServiceRunFacts): ServiceRun {
  const active = state.activeVersionId;
  const live = state.deploy?.live ?? null;
  const latest = state.deploy?.latest;
  if (active === undefined)
    return live === null ? { kind: "untold" } : { kind: "recorded", job: live };
  if (live !== null && active !== null && jobVersion(live) === active)
    return { kind: "ours", job: live };
  if (
    latest !== undefined &&
    // A state this build cannot read may be a job under way.
    (jobInFlight(latest) ||
      latest.state === "unknown" ||
      (latest.state === "unresolved" && active !== null && latest.appVersionId === active))
  )
    return { kind: "moving" };
  if (active === null) return { kind: "nothing", last: live };
  if (live === null || live.sha === null || jobVersion(live) === null) return { kind: "untold" };
  const { label, sha } = deployedVersion(state.appVersionName);
  return { kind: "by-hand", label, sha, last: live };
}

/** A service that runs another version than HQ last put live there, each by its name. */
export interface OtherVersion {
  readonly service: string;
  /** What it runs, where its name reads as another than `last`. */
  readonly runs: string | undefined;
  readonly last: string;
}

/** The services that run another version than HQ last put live there. */
export const otherVersions = (
  services: ReadonlyArray<ServiceRunFacts & Pick<EnvironmentServiceState, "hostname">>,
): ReadonlyArray<OtherVersion> =>
  services.flatMap((service) => {
    const run = serviceRun(service);
    if (run.kind !== "by-hand") return [];
    const { ref, sha } = run.last;
    const last = ref !== null && isReleaseTag(ref) ? ref : shortCommit(sha ?? "");
    return [{ service: service.hostname, runs: run.label === last ? undefined : run.label, last }];
  });

/** Both versions as compared, never who put the running one there: Mate may have deployed it too. */
export const otherVersionWords = (others: ReadonlyArray<OtherVersion>): string =>
  `${listWords(
    others.map(({ service, runs, last }) =>
      runs === undefined
        ? `${service} runs another version than ${last}`
        : `${service} runs ${runs}, not ${last}`,
    ),
  )}, which Mate put there last`;

/**
 * Whether Zerops, read, runs what HQ last put live on each of these services: only then is HQ's
 * record of them said as what runs. False where HQ put nothing live on any.
 */
export function runsLastLive(services: ReadonlyArray<ServiceRunFacts>): boolean {
  const put = services.filter(({ deploy }) => deploy?.live != null);
  return put.length > 0 && put.every((service) => serviceRun(service).kind === "ours");
}

/** The commit it runs for sure: ours and recorded by the job, by-hand by its name where that spells one. */
export function runCommit(run: ServiceRun): string | undefined {
  switch (run.kind) {
    case "ours":
    case "recorded":
      return run.job.sha ?? undefined;
    case "by-hand":
      return run.sha;
    default:
      return undefined;
  }
}

/**
 * The commit a release starts from on a production service, whole or short: the one it runs for
 * sure, else the one its version's name spells. The release sheet and the offer both ask it.
 */
export function productionCommit(state: ServiceRunFacts): string | undefined {
  const run = serviceRun(state);
  return run.kind === "nothing"
    ? undefined
    : (runCommit(run) ?? deployedCommit(state.appVersionName));
}
