/**
 * What a service really runs, the one answer: Zerops' active version read beside HQ's deploys. Every
 * screen that names, compares or doubts what runs asks here.
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 *
 * @module serviceRun
 */
import { deployedCommit, deployedVersion, type EnvironmentServiceState } from "./groupRows.ts";
import { type HqJob, jobInFlight } from "./hq/environments.ts";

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

export function serviceRun(
  state: Pick<EnvironmentServiceState, "activeVersionId" | "appVersionName" | "deploy">,
): ServiceRun {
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
export function productionCommit(
  state: Pick<EnvironmentServiceState, "activeVersionId" | "appVersionName" | "deploy">,
): string | undefined {
  const run = serviceRun(state);
  return run.kind === "nothing"
    ? undefined
    : (runCommit(run) ?? deployedCommit(state.appVersionName));
}
