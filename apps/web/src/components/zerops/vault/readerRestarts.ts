/**
 * The restarts after a vault change: a running process keeps the environment it booted with, so
 * every place Mate writes a value — a Mate's proposal, its ask for a value, the person's own Vault
 * edits — restarts the running services that read it, one restart per service, one after another,
 * as the person's own `service-restart` operation, one at a time per service: saves made while one
 * runs share one more after it. A service that runs nothing is named instead: it reads the value
 * when it next starts. A failed restart stops there, so the card can try the rest again or finish
 * without it.
 */
import type { Underway, VaultRestarts } from "@t3tools/client-runtime/data";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";

import type { VaultWriteOutcome } from "./VaultPanel";
import { failureWords } from "@t3tools/shared/failureWords";

type Service = VaultRestarts["restart"][number];

/** A service that did not restart after a value changed, and why. */
export interface NotRestarted {
  readonly hostname: string;
  readonly reason: string;
  readonly unknown?: true;
}

/** How restarts ended: the ones done, and the first that failed with the ones not tried after it. */
export interface RestartsEnded {
  readonly restarted: ReadonlyArray<Service>;
  readonly failed: (NotRestarted & { readonly left: ReadonlyArray<Service> }) | null;
  /** Why HQ did not hear of a saved value (`VaultRestartsEnded`). */
  readonly untold?: string | null;
}

/** Runs one account operation to its end (`useVaultWriter`'s `run`). */
type Run = (intent: {
  readonly kind: "service-restart";
  readonly orgId: string;
  readonly projectId: string;
  readonly serviceId: string;
}) => Promise<VaultWriteOutcome>;

type Project = { readonly orgId: string; readonly projectId: string };

/**
 * One service's restarts in this tab: the one under way, and the one that follows it for the saves
 * made meanwhile (one, however many).
 */
interface Lane {
  inFlight: Promise<VaultWriteOutcome> | null;
  followUp: Promise<VaultWriteOutcome> | null;
}

const lanes = new Map<string, Lane>();
const laneKey = (projectId: string, serviceId: string) => `${projectId}/${serviceId}`;

/** One restart of a service, queued behind the one under way; saves meanwhile share one more. */
function restartOne(run: Run, project: Project, service: Service): Promise<VaultWriteOutcome> {
  const key = laneKey(project.projectId, service.serviceId);
  const lane = lanes.get(key) ?? { inFlight: null, followUp: null };
  lanes.set(key, lane);
  if (lane.followUp !== null) return lane.followUp;
  const start = (): Promise<VaultWriteOutcome> => {
    const restart = run({
      kind: "service-restart",
      orgId: project.orgId,
      projectId: project.projectId,
      serviceId: service.serviceId,
    }).then(
      (outcome) => {
        if (lane.inFlight === restart) lane.inFlight = null;
        return outcome;
      },
      (cause: unknown) => {
        const message = failureWords(cause, "Zerops did not do it.");
        if (lane.inFlight === restart) lane.inFlight = null;
        return { ok: false, code: null, message } as const;
      },
    );
    lane.inFlight = restart;
    return restart;
  };
  const before = lane.inFlight;
  if (before === null) return start();
  const followUp = before.then(() => {
    lane.followUp = null;
    return start();
  });
  lane.followUp = followUp;
  return followUp;
}

/** Restarts each service in turn as the person; stops at the first Zerops refuses. */
export async function restartInTurn(
  run: Run,
  project: Project,
  services: ReadonlyArray<Service>,
): Promise<RestartsEnded> {
  const restarted: Service[] = [];
  for (const [at, service] of services.entries()) {
    const outcome = await restartOne(run, project, service);
    if (!outcome.ok)
      return {
        restarted,
        failed: {
          hostname: service.hostname,
          reason: outcome.message ?? "Zerops did not do it.",
          left: services.slice(at),
        },
      };
    restarted.push(service);
  }
  return { restarted, failed: null };
}

const hostnames = (services: ReadonlyArray<Service | string>) =>
  services.map((service) => (typeof service === "string" ? service : service.hostname));

/** "app restarted · worker reads it when it next starts"; `null` where nothing reads it running. */
export function restartedWords(
  restarted: ReadonlyArray<Service | string>,
  notRunning: ReadonlyArray<Service | string>,
  deploying: ReadonlyArray<Service | string> = [],
): string | null {
  const parts: string[] = [];
  if (restarted.length > 0) parts.push(`${listWords(hostnames(restarted))} restarted`);
  if (deploying.length > 0)
    parts.push(
      `${listWords(hostnames(deploying))} ${oneOrMany(deploying.length, "starts", "start")} with it after ${oneOrMany(deploying.length, "its deploy", "their deploys")}`,
    );
  if (notRunning.length > 0)
    parts.push(
      `${listWords(hostnames(notRunning))} ${oneOrMany(notRunning.length, "reads", "read")} it when ${oneOrMany(notRunning.length, "it next starts", "they next start")}`,
    );
  return parts.length === 0 ? null : parts.join(" · ");
}

/** While they run: "Restarting app and api…". */
export const restartingWords = (services: ReadonlyArray<Service | string>): string =>
  `Restarting ${listWords(hostnames(services))}…`;

/** A restart that failed: "app didn't restart: <Zerops' words>". */
export const notRestartedWords = (failed: NotRestarted): string =>
  failed.unknown
    ? `${failed.hostname}'s restart is unconfirmed. ${failed.reason}`
    : `${failed.hostname} didn't restart: ${failed.reason.replace(/\.$/u, "")}`;

/** Why a service's restart is not done; one nobody can say the end of is never called failed. */
export function restartFailureWords(
  hostname: string,
  restart: Pick<Underway, "state" | "failure"> | undefined,
): string | null {
  if (restart?.failure === undefined) return null;
  return restart.state === "unknown"
    ? `${hostname}'s restart: ${restart.failure.replace(/\.$/u, "")}`
    : notRestartedWords({ hostname, reason: restart.failure });
}
