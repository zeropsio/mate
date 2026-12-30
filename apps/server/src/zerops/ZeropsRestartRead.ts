/** Startup evidence, read with this Mate's own key within 5 s. */
import type { MateRestart } from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as HttpClient from "effect/http/HttpClient";

import * as ServerConfig from "../config.ts";
import { ZeropsProjectFeed } from "./ZeropsProjectFeed.ts";
import { ZeropsMateKey } from "./ZeropsMateKey.ts";
import {
  readJson,
  unavailable,
  zeropsGet,
  type ZeropsApiUnavailableError,
} from "./zeropsApiRead.ts";

export interface MateRestartEvidence {
  readonly name: string;
  readonly projectId: string;
  readonly serviceId: string;
  readonly processes: ReadonlyArray<unknown>;
  readonly containerStartedAt: string | null;
}

export class ZeropsRestartRead extends Context.Service<
  ZeropsRestartRead,
  {
    readonly read: Effect.Effect<MateRestartEvidence, ZeropsApiUnavailableError>;
    readonly processes: Effect.Effect<ReadonlyArray<unknown>, ZeropsApiUnavailableError>;
  }
>()("t3/zerops/ZeropsRestartRead") {}

const record = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim().length > 0 ? value.trim() : null;

/** Linux reports PID 1's start in USER_HZ (100 ticks/s), relative to the host boot time. */
export function containerStartedAt(stat: string, hostStat: string): string | null {
  if (!stat.startsWith("1 (") || !stat.includes(") ")) return null;
  // comm is parenthesized and may itself contain spaces and parentheses.
  const fields = stat
    .slice(stat.lastIndexOf(")") + 2)
    .trim()
    .split(/\s+/);
  const ticks = Number(fields[19]); // field 22; the first field after comm is field 3
  const boot = /^btime (\d+)$/m.exec(hostStat)?.[1];
  if (boot === undefined || !Number.isFinite(ticks) || ticks < 0) return null;
  return DateTime.formatIso(DateTime.makeUnsafe((Number(boot) + ticks / 100) * 1000));
}

export const make = Effect.fnUntraced(function* (input: {
  readonly serviceId: string | undefined;
}) {
  const config = yield* ServerConfig.ServerConfig;
  const feed = yield* ZeropsProjectFeed;
  const key = yield* ZeropsMateKey;
  const httpClient = yield* HttpClient.HttpClient;
  const fs = yield* FileSystem.FileSystem;
  const environment = config.zerops;
  const serviceId = input.serviceId;

  const withinBound = Effect.timeoutOrElse({
    duration: "5 seconds",
    orElse: () => Effect.fail(unavailable("The Zerops restart read timed out.")),
  });
  const list = Effect.gen(function* () {
    if (environment === undefined || serviceId === undefined) {
      return yield* Effect.fail(unavailable("This Mate's container identity is unavailable."));
    }
    const token = yield* key.read;
    if (token === undefined) return yield* Effect.fail(unavailable("This Mate has no Zerops key."));
    // The direct endpoint carries finished processes too, without search-index lag. The key's
    // usual 401 retry is deliberately bypassed: startup makes one attempt and settles the turn.
    const admission = yield* key.refusal?.admission ?? Effect.undefined;
    const call = { op: "the project's process list read" };
    const response = yield* zeropsGet({
      url: `${environment.apiBaseUrl}/project/${encodeURIComponent(environment.projectId)}/process?limit=1000`,
      token,
      ...call,
    });
    if (response.status === 401 && key.refusal !== undefined) {
      yield* key.refusal.check(token, response.status, admission);
    }
    if (response.status !== 200)
      return yield* Effect.fail(unavailable("Zerops could not explain this restart."));
    const body = yield* readJson(response, call);
    const processes = record(body)?.["list"];
    if (!Array.isArray(processes))
      return yield* Effect.fail(unavailable("Zerops returned an unreadable process list."));
    return { projectId: environment.projectId, serviceId, processes };
  }).pipe(Effect.provideService(HttpClient.HttpClient, httpClient));

  const read = Effect.gen(function* () {
    const listed = yield* list;
    // The project document is the project feed's: the Mate reads it nowhere else.
    const name = Option.match(yield* feed.ownProject, {
      onNone: () => "Mate",
      onSome: (project) => project.name ?? "Mate",
    });
    const startedAt = yield* Effect.gen(function* () {
      const stat = yield* fs.readFileString("/proc/1/stat");
      const hostStat = yield* fs.readFileString("/proc/stat");
      return containerStartedAt(stat, hostStat);
    }).pipe(Effect.catch(() => Effect.succeed(null)));
    return { ...listed, name, containerStartedAt: startedAt };
  }).pipe(withinBound);
  return ZeropsRestartRead.of({
    read,
    processes: Effect.map(list.pipe(withinBound), (result) => result.processes),
  });
});

export const layer = Layer.effect(
  ZeropsRestartRead,
  Effect.flatMap(ServerConfig.ServerConfig, (config) =>
    make({ serviceId: config.zerops?.serviceId }),
  ),
);

/** The newest completed action, container replacement, or observed server boot. */
export function restartCause(input: {
  readonly evidence: MateRestartEvidence | null;
  readonly lastActivityAt: string;
  readonly bootAt: string;
}): MateRestart {
  const { evidence, bootAt } = input;
  const after = Date.parse(input.lastActivityAt);
  const before = Date.parse(bootAt);
  const inWindow = (time: string | null): time is string =>
    time !== null && Date.parse(time) > after && Date.parse(time) < before;
  /** When this container started, if it did while the build that ran from started to finished did. */
  const broughtBy = (started: string | null, finished: string | null): string | null => {
    const container = evidence?.containerStartedAt ?? null;
    if (container === null || started === null) return null;
    const at = Date.parse(container);
    return at > Date.parse(started) && (finished === null || at < Date.parse(finished))
      ? container
      : null;
  };
  const matched = evidence?.processes
    .flatMap((value) => {
      const process = record(value);
      if (process === null) return [];
      const action = text(process["actionName"]);
      // A build deploys at its end: Zerops still calls it running as the container it made starts.
      const built = action === "stack.build";
      if (process["status"] !== "FINISHED" && !(built && process["status"] === "RUNNING"))
        return [];
      if (
        !built &&
        action !== "stack.restart" &&
        action !== "stack.stop" &&
        action !== "stack.deploy" &&
        action !== "stack.deploy.backup"
      )
        return [];
      if (process["projectId"] !== undefined && process["projectId"] !== evidence.projectId)
        return [];
      const services = process["serviceStacks"];
      if (
        process["serviceStackId"] !== evidence.serviceId &&
        !(
          Array.isArray(services) &&
          services.some((service) => record(service)?.["id"] === evidence.serviceId)
        )
      )
        return [];
      // started is the action's time, not finished (the server may boot during the restart).
      const started = text(process["started"]) ?? text(process["created"]);
      // A build's is the start of the container it brought: the Mate works on until then.
      const at = built ? broughtBy(started, text(process["finished"])) : started;
      if (!inWindow(at)) return [];
      return [{ at, action }];
    })
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
  if (matched !== undefined) {
    const verb =
      matched.action === "stack.stop"
        ? "stopped"
        : matched.action === "stack.build" || matched.action.startsWith("stack.deploy")
          ? "redeployed"
          : "restarted";
    return { cause: verb, at: matched.at };
  }
  if (inWindow(evidence?.containerStartedAt ?? null)) {
    return { cause: "replaced", at: evidence!.containerStartedAt! };
  }
  return { cause: "restarted", at: bootAt };
}

// Only the exact sentence written by the old boot reconciler is legacy restart evidence.
