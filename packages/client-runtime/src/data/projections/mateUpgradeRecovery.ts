/** A restart's receipt and current Mate reading have separate outcomes. Time supplies neither. */
import { mateServerCompatibility } from "../../zerops/serverCompatibility.ts";
import { containerVerdict } from "../../zerops/environments/containerMachine.ts";
import type { ContainerVerdict } from "../../zerops/environments/environmentMachine.ts";
import type { Projection } from "../store.ts";
import { mateLink } from "./mateLinks.ts";
import { operationProgress } from "./operation.ts";
import type { OperationProgress } from "../../zerops/operationProgress.ts";
import { sameValue } from "./equal.ts";
import { descriptorUpdateValueOf } from "../../zerops/environments/descriptor.ts";
import type { ExecutionEnvironmentUpdate } from "@t3tools/contracts";
export type MateUpgradeRecovery =
  | { readonly state: "waiting" }
  | { readonly state: "ready" }
  | { readonly state: "failed" | "unresolved"; readonly reason: string };
export function upgradeRecoveryFromEvidence(input: {
  readonly progress: OperationProgress;
  readonly verdict: ContainerVerdict;
  readonly serverVersion: string | undefined;
  readonly returned: boolean;
  /** The returned descriptor's update line: under the release loader it says what comes next. */
  readonly update?: ExecutionEnvironmentUpdate | undefined;
}): MateUpgradeRecovery {
  const { progress, verdict, serverVersion, returned, update } = input;
  if (progress.stage === "refused" || progress.stage === "unsent")
    return { state: "failed", reason: progress.reason ?? "Zerops did not take the restart." };
  if (progress.stage === "done" && progress.outcome !== "succeeded")
    return { state: "failed", reason: progress.reason ?? `The restart ${progress.outcome}.` };
  if (progress.stage === "uncertain" || progress.stage === "unresolved")
    return {
      state: "unresolved",
      reason:
        progress.stage === "unresolved"
          ? `${progress.reason ?? "The restart cannot be followed."} ${progress.nextAction ?? "Check the connection"}.`
          : "Zerops did not answer whether it took the restart. Check the connection.",
    };
  if (returned && verdict.level === "ready" && serverVersion !== undefined)
    return mateServerCompatibility(serverVersion) === "too-old"
      ? (afterLoaderBoot(update) ?? {
          state: "failed",
          reason:
            "The container still runs an incompatible Mate version. Check the connection again after a compatible release is available.",
        })
      : { state: "ready" };
  if ("overdue" in verdict && verdict.overdue)
    return {
      state: "unresolved",
      reason:
        "The container has not come back yet. Check it in Platform, then check the connection.",
    };
  return { state: "waiting" };
}
/**
 * Under the release loader a container restart starts the committed (old) pair first, then asks
 * HQ and installs what is available (design §7, K1): an old Mate back is not yet the answer while
 * the loader has something to install. A hold, or a part that waits, is said; without a loader
 * the old answer stands.
 */
function afterLoaderBoot(
  update: ExecutionEnvironmentUpdate | undefined,
): MateUpgradeRecovery | undefined {
  const loader = update?.loader;
  if (loader === undefined) return undefined;
  if (loader.policy === "hold")
    return {
      state: "failed",
      reason:
        "Mate updates are on hold for this organisation, so the container stays on its incompatible version. Release the hold, then check the connection.",
    };
  const why = loader.waiting.mate;
  if (why !== undefined)
    return { state: "unresolved", reason: `The compatible Mate version waits: ${why}.` };
  if (update?.available === true || loader.phase !== "idle") return { state: "waiting" };
  return undefined;
}
export const mateUpgradeRecovery: Projection<
  {
    readonly requestId: string;
    readonly targetKey: string;
    readonly previousInitAt: string | null;
  },
  MateUpgradeRecovery
> = {
  name: "mateUpgradeRecovery",
  keyOf: (key) => JSON.stringify(key),
  equals: sameValue,
  derive: (read, { requestId, targetKey, previousInitAt }) => {
    const link = read.derived(mateLink, targetKey);
    const reading = link?.container.reading?.reading;
    const progress = read.derived(operationProgress, requestId);
    const record = read.operation(requestId);
    // HQ's restart ends with Zerops' own process, once the container is back, so its success answers;
    // any other press is answered by a boot after it.
    const bootedSince =
      record?.intent.kind === "mate-restart"
        ? progress.stage === "done" && progress.outcome === "succeeded"
        : reading?.kind === "ready" &&
          reading.initAt !== null &&
          record?.sentAt !== undefined &&
          Date.parse(reading.initAt) > record.sentAt;
    const returned =
      link !== null &&
      link.container.intent === null &&
      (previousInitAt === null
        ? bootedSince
        : reading?.kind === "ready" &&
          reading.initAt !== null &&
          reading.initAt !== previousInitAt);
    return upgradeRecoveryFromEvidence({
      progress,
      returned,
      verdict: link === null ? { level: "unknown" } : containerVerdict(link.container),
      serverVersion: reading?.kind === "ready" ? reading.descriptor.serverVersion : undefined,
      update:
        reading?.kind === "ready" && reading.descriptor.update !== undefined
          ? (descriptorUpdateValueOf(reading.descriptor.update) ?? undefined)
          : undefined,
    });
  },
};
