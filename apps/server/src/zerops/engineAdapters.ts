/**
 * The Mate engine's ports, implemented for Zerops: a run is admitted by
 * `ZeropsTurnAdmission.admitRun` (D6), the restart is read by
 * `ZeropsRestartRead` and worded as V1 words it, an archived conversation's branch goes back
 * to its pool through `zcp lease release` (`ZeropsCli`), and the agent works in the
 * server's own directory, or a crewmate where its crew says; the providers' usage reaches it from
 * the provider registry everywhere. Outside Zerops nothing is gated and nothing is read.
 *
 * @module engineAdapters
 */
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Stream from "effect/Stream";
import type { Principal, RunTrigger, ServerProvider } from "@t3tools/contracts";

import { ServerConfig } from "../config.ts";
import * as ZeropsTakenTasks from "./ZeropsTakenTasks.ts";
import {
  claimMessageAttachments,
  releaseClaimedAttachments,
} from "../orchestration/Services/MessageAttachments.ts";
import { serverThreadResume } from "../engineSessionDirectory.ts";
import {
  AgentWorkspace,
  LeaseRelease,
  LeaseTask,
  MessagePictures,
  PicturesRefused,
  ProviderUsageFeed,
  RestartEvidence,
  RunAdmission,
  RunRefused,
  RunVersionArchiveStop,
  RunVersionArchiveStopError,
  TakenTasks,
  WorkWhere,
  type InstanceUsage,
  type RestartFacts,
} from "../engine/ports.ts";
import { ProviderInstances, layer as providerInstancesLayer } from "../spi/providerInstances.ts";
import { CrewWorkspaceDirectory } from "./crew/engine/CrewWorkspaceDirectory.ts";
import { ZeropsCli } from "./ZeropsCli.ts";
import { isZeropsEnvironment } from "./ZeropsEnvironment.ts";
import { recordedPersonId, SessionSubject, ZeropsUserId } from "@t3tools/contracts";
import { restartCause, ZeropsRestartRead } from "./ZeropsRestartRead.ts";
import { ZeropsTurnAdmission, type TurnPrincipal } from "./ZeropsTurnAdmission.ts";
import { readFileJson } from "./fileWatch.ts";
import { parseZcpStatus, type ZcpStatus } from "./zeropsSetupSteps.ts";

/**
 * A person at the keyboard is their session; a crew wake is crew's, a task's run the task's, a
 * Mate's message's run that message's, for the owner HQ named as it was taken; every other wake a
 * stand-up's kind, for the person it continues. The engine is never a run's principal: none.
 */
export const turnPrincipalOf = (
  principal: Principal,
  trigger: RunTrigger,
): TurnPrincipal | null => {
  switch (principal.kind) {
    case "person":
      if (trigger.kind === "person") {
        return { kind: "session", subject: SessionSubject.make(principal.subject) };
      }
      return { kind: "standup", startedBy: recordedPersonId(principal.subject) };
    case "crew":
      return { kind: "crew", startedBy: recordedPersonId(principal.startedBy) };
    case "standup":
      return { kind: "standup", startedBy: recordedPersonId(principal.startedBy) };
    case "task":
      return { kind: "task", taskId: principal.taskId };
    case "mate":
      return {
        kind: "mate",
        messageId: principal.messageId,
        ownerUserId: ZeropsUserId.make(principal.ownerUserId),
      };
    default:
      return null;
  }
};

/** Runs admitted by D6's gate, `ZeropsTurnAdmission.admitRun`. */
export const zeropsRunAdmission = Layer.effect(
  RunAdmission,
  Effect.map(ZeropsTurnAdmission, (admission) =>
    RunAdmission.of({
      admit: ({ instanceId, principal, trigger }) => {
        const turnPrincipal = turnPrincipalOf(principal, trigger);
        if (turnPrincipal === null) {
          return Effect.fail(new RunRefused({ message: "Nobody this run could act for." }));
        }
        return admission.admitRun({ instanceId, principal: turnPrincipal }).pipe(
          Effect.mapError(
            (refusal) =>
              new RunRefused({
                message: refusal.message,
                ...(refusal.agentAdmission === undefined
                  ? {}
                  : { admission: refusal.agentAdmission }),
                ...(refusal.undetermined === true ? { undetermined: true } : {}),
                ...(refusal.forNow === true ? { forNow: true } : {}),
              }),
          ),
        );
      },
    }),
  ),
);

const iso = (millis: number) => DateTime.formatIso(DateTime.makeUnsafe(millis));

/** The same restart evidence as V1: the container action, its replacement, or a plain restart. */
const explainRestart = (
  facts: RestartFacts | null,
  window: { readonly lastActivityAt: number; readonly bootAt: number },
) =>
  restartCause({
    evidence: facts,
    lastActivityAt: iso(window.lastActivityAt),
    bootAt: iso(window.bootAt),
  });

/** No platform to read a restart from: a fixture scene, or a process outside Zerops. */
export const noRestartEvidence = Layer.succeed(
  RestartEvidence,
  RestartEvidence.of({ read: Effect.succeed(null), explain: explainRestart }),
);

/**
 * A crewmate's conversation works where its crew says (its copy, or the Mate's tree); every other
 * agent works in the server's own directory, with full access: the Mate's container.
 *
 * A conversation bound to a lease too: zcp keeps its lease records and work session in the
 * session's working directory (`.zcp/state`), so a session moved into `/var/www/<alias>` would
 * find none of them. The lease's mount is under this directory; the binding drives only what a
 * person's views show (the Git tab, the diff, the terminal).
 */
export const serverWorkspace = Layer.effect(
  AgentWorkspace,
  Effect.gen(function* () {
    const config = yield* ServerConfig;
    const crew = yield* Effect.serviceOption(CrewWorkspaceDirectory);
    const server = { cwd: config.cwd, runtimeMode: "full-access" } as const;
    return AgentWorkspace.of({
      of: (conversation) =>
        Option.match(crew, {
          onNone: () => Effect.succeed(server),
          onSome: (directory) =>
            Effect.map(
              directory.workspaceOf(conversation),
              Option.getOrElse(() => server),
            ),
        }),
    });
  }),
);

/** A call's pictures claimed for its conversation exactly as V1 claims a message's. */
export const serverMessagePictures = Layer.effect(
  MessagePictures,
  Effect.gen(function* () {
    const config = yield* ServerConfig;
    // The server's own files, as V1's claim reads them.
    const files = <A, E>(
      effect: Effect.Effect<A, E, FileSystem.FileSystem | Path.Path | ServerConfig>,
    ) =>
      effect.pipe(Effect.provideService(ServerConfig, config), Effect.provide(NodeServices.layer));
    return MessagePictures.of({
      claim: (conversation, attachments) =>
        files(claimMessageAttachments(conversation, attachments)).pipe(
          Effect.mapError((error) => new PicturesRefused({ message: error.message })),
        ),
      release: (claimed) =>
        files(releaseClaimedAttachments(claimed)).pipe(
          Effect.catchCause((cause) =>
            Effect.logWarning("Mate engine: a claimed picture could not be let go", cause),
          ),
        ),
    });
  }),
);

/**
 * The engine's `ProviderUsageFeed` from the provider registry: what each instance's last probe
 * read of the account it is signed in to. The credential comes from that same probe.
 */
const millis = (iso: string | undefined): number | null => {
  if (iso === undefined) return null;
  const at = Date.parse(iso);
  return Number.isNaN(at) ? null : at;
};

/** One instance's usage as the engine reads it, or none when its snapshot cannot say. */
const usageReportOf = (
  provider: ServerProvider,
  credentialFingerprint: string | null,
): InstanceUsage | undefined => {
  const limits = provider.usageLimits;
  if (provider.auth.status !== "authenticated") return undefined;
  const credentialAt = credentialFingerprint === null ? null : millis(provider.checkedAt);
  const windowsAt = limits?.unavailable ? null : millis(limits?.checkedAt);
  // A failed window read can retain bars from an older probe in the public snapshot. Only
  // the credential was observed again then; the old bars cannot speak for this account.
  const windows =
    windowsAt !== null && (credentialAt === null || windowsAt >= credentialAt)
      ? (limits?.windows ?? [])
      : [];
  const checkedAt = windows.length > 0 ? windowsAt : credentialAt;
  if (checkedAt === null) return undefined;
  return {
    instanceId: provider.instanceId,
    usage: {
      credentialFingerprint,
      checkedAt,
      windows: windows.map((window) => ({
        usedPercent: window.usedPercent,
        resetsAt: millis(window.resetsAt),
      })),
    },
  };
};

const serverProviderUsage = Layer.effect(
  ProviderUsageFeed,
  Effect.map(ProviderInstances, (instances) =>
    ProviderUsageFeed.of({
      credentialOf: (instanceId) =>
        instances.providers.pipe(
          Effect.flatMap((providers) => {
            const provider = providers.find((row) => row.instanceId === instanceId);
            return provider ? instances.usageCredentialOf(provider) : Effect.succeed(null);
          }),
        ),
      reports: instances.snapshots.pipe(
        Stream.mapEffect((providers) =>
          Effect.forEach(providers, (provider) =>
            instances
              .usageCredentialOf(provider)
              .pipe(Effect.map((credential) => usageReportOf(provider, credential))),
          ),
        ),
        Stream.map((reports) => reports.filter((report) => report !== undefined)),
      ),
    }),
  ),
).pipe(Layer.provide(providerInstancesLayer));

/** Outside Zerops: every run is admitted, and there is no restart to read. */
const engineAdaptersOpen = Layer.mergeAll(
  Layer.succeed(RunAdmission, RunAdmission.of({ admit: () => Effect.void })),
  noRestartEvidence,
);

/** An archived conversation's branch goes back to its pool through the container's zcp. */
export const zeropsLeaseRelease = Layer.effect(
  LeaseRelease,
  Effect.map(ZeropsCli, (cli) => LeaseRelease.of({ release: cli.leaseRelease })),
);

const zeropsWorkWhere = Layer.effect(
  WorkWhere,
  Effect.map(ZeropsCli, (cli) => WorkWhere.of({ read: cli.where })),
);

/** The status file is zcp's evidence of which conversation started a run. */
export const runVersionArchiveStop = (
  cli: ZeropsCli["Service"]["runVersion"],
  readRuns: Effect.Effect<ZcpStatus["runs"]>,
) =>
  RunVersionArchiveStop.of({
    stop: Effect.fnUntraced(function* (origin) {
      const runs = yield* readRuns;
      if (!runs?.some((run) => run.origin === origin)) return "no-run" as const;
      const answer = yield* cli
        .stop({ origin })
        .pipe(
          Effect.mapError((error) => new RunVersionArchiveStopError({ reason: error.message })),
        );
      if (answer !== null && "refused" in answer) {
        return yield* new RunVersionArchiveStopError({ reason: answer.refused.message });
      }
      return "answered" as const;
    }),
  });

const zeropsRunVersionArchiveStop = Layer.effect(
  RunVersionArchiveStop,
  Effect.gen(function* () {
    const file = (yield* ServerConfig).zerops?.statusFile;
    const fs = yield* FileSystem.FileSystem;
    const cli = yield* ZeropsCli;
    const runs =
      file === undefined
        ? Effect.undefined
        : readFileJson(fs, file).pipe(Effect.map((raw) => parseZcpStatus(raw)?.runs));
    return runVersionArchiveStop(cli.runVersion, runs);
  }),
);

const zeropsAdapters = Layer.mergeAll(
  zeropsRunAdmission,
  zeropsLeaseRelease,
  zeropsRunVersionArchiveStop,
  Layer.effect(
    LeaseTask,
    Effect.map(ZeropsCli, (cli) => LeaseTask.of({ tell: cli.leaseTask })),
  ),
  Layer.effect(
    TakenTasks,
    Effect.map(ZeropsTakenTasks.make, (told) => TakenTasks.of(told)),
  ),
  zeropsWorkWhere,
  Layer.effect(
    RestartEvidence,
    Effect.map(ZeropsRestartRead, (reader) =>
      RestartEvidence.of({
        // Asked once per boot and never retried: an unreadable platform reads as no evidence.
        read: reader.read.pipe(Effect.orElseSucceed(() => null)),
        explain: explainRestart,
      }),
    ),
  ),
);

/**
 * The ports for this process: Zerops's inside a Zerops project, open everywhere else; the agent
 * works in the server's directory either way.
 */
export const engineAdaptersLayer = Layer.mergeAll(
  Layer.unwrap(
    Effect.gen(function* () {
      return isZeropsEnvironment(yield* ServerConfig) ? zeropsAdapters : engineAdaptersOpen;
    }),
  ),
  serverWorkspace,
  serverMessagePictures,
  serverThreadResume,
  serverProviderUsage,
);
