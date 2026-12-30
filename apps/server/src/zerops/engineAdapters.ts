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
import {
  type Principal,
  type RunTrigger,
  type ServerProvider,
  startsForPerson,
} from "@t3tools/contracts";

import {
  parseThreadSegmentFromAttachmentId,
  resolveAttachmentPathById,
  toSafeThreadAttachmentSegment,
} from "../attachmentStore.ts";
import { ServerConfig } from "../config.ts";
import { makeTurnsAsked } from "./computer/turnsAsked.ts";
import { providerThreadOf } from "../engine/MateEngine.ts";
import { LoaderStateReader } from "./loaderState.ts";
import { retainServingAsker, writeServing } from "../mateServing.ts";
import * as ZeropsTakenTasks from "./ZeropsTakenTasks.ts";
import {
  claimMessageAttachments,
  releaseClaimedAttachments,
} from "../orchestration/Services/MessageAttachments.ts";
import { serverThreadResume } from "../engineSessionDirectory.ts";
import {
  AgentDesignWrites,
  AgentWorkspace,
  LeaseRelease,
  LeaseTask,
  MateServing,
  TurnsAsked,
  OriginAnswered,
  MessagePictures,
  PicturesRefused,
  ProviderUsageFeed,
  RestartEvidence,
  RunAdmission,
  RunRefused,
  TakenTasks,
  ValueDeclined,
  WorkWhere,
  type InstanceUsage,
  type RestartFacts,
} from "../engine/ports.ts";
import { ProviderInstances, layer as providerInstancesLayer } from "../spi/providerInstances.ts";
import { CrewWorkspaceDirectory } from "./crew/engine/CrewWorkspaceDirectory.ts";
import { AgentDraws, layer as agentDrawsLayer } from "./design/agentDraws.ts";
import { ZeropsCli } from "./ZeropsCli.ts";
import { isZeropsEnvironment } from "./ZeropsEnvironment.ts";
import { untilNotOnlyHanded, ZeropsMateKey } from "./ZeropsMateKey.ts";
import { restartCause, ZeropsRestartRead } from "./ZeropsRestartRead.ts";
import { turnPrincipalOf, type TurnRefused, ZeropsTurnAdmission } from "./ZeropsTurnAdmission.ts";
import { makeWhereAhead } from "./whereAhead.ts";

const runRefused = (refusal: TurnRefused) =>
  new RunRefused({
    message: refusal.message,
    ...(refusal.agentAdmission === undefined ? {} : { admission: refusal.agentAdmission }),
    ...(refusal.undetermined === true ? { undetermined: true } : {}),
    ...(refusal.forNow === true ? { forNow: true } : {}),
  });

/** Runs admitted by D6's gate, `ZeropsTurnAdmission.admitRun`; as they start, `keepsLogin`. */
export const zeropsRunAdmission = Layer.effect(
  RunAdmission,
  Effect.map(ZeropsTurnAdmission, (admission) => {
    const actingFor = (principal: Principal, trigger: RunTrigger) => {
      const turnPrincipal = turnPrincipalOf(principal, trigger);
      return turnPrincipal === null
        ? Effect.fail(new RunRefused({ message: "Nobody this run could act for." }))
        : Effect.succeed(turnPrincipal);
    };
    return RunAdmission.of({
      admit: ({ instanceId, principal, trigger, briefLogin }) =>
        Effect.flatMap(actingFor(principal, trigger), (acting) =>
          admission
            .admitRun({
              instanceId,
              principal: acting,
              opens: startsForPerson(trigger),
              ...(briefLogin === undefined ? {} : { briefLogin }),
            })
            .pipe(Effect.mapError(runRefused)),
        ),
      keeps: ({ instanceId, principal, trigger }) =>
        Effect.flatMap(actingFor(principal, trigger), (acting) =>
          admission.keepsLogin({ instanceId, principal: acting }).pipe(Effect.mapError(runRefused)),
        ),
    });
  }),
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
      path: (conversation, attachment) => {
        const segment = toSafeThreadAttachmentSegment(conversation);
        if (!segment || parseThreadSegmentFromAttachmentId(attachment.id) !== segment) return null;
        return resolveAttachmentPathById({
          attachmentsDir: config.attachmentsDir,
          attachmentId: attachment.id,
        });
      },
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
  Layer.succeed(
    RunAdmission,
    RunAdmission.of({ admit: () => Effect.undefined, keeps: () => Effect.undefined }),
  ),
  noRestartEvidence,
);

/** An archived conversation's branch goes back to its pool through the container's zcp. */
export const zeropsLeaseRelease = Layer.effect(
  LeaseRelease,
  Effect.map(ZeropsCli, (cli) => LeaseRelease.of({ release: cli.leaseRelease })),
);

/** zcp's where for a run's leases, asked once zcp has the key it asks HQ with, ahead while a person writes. */
const zeropsWorkWhere = Layer.effect(
  WorkWhere,
  Effect.gen(function* () {
    const cli = yield* ZeropsCli;
    const mateKey = yield* ZeropsMateKey;
    return yield* makeWhereAhead((leases) =>
      Effect.andThen(untilNotOnlyHanded(mateKey), cli.where(leases)),
    );
  }),
);

/** Tell zcp when a person keeps an origin outside GitHub in Mate. */
const zeropsOriginAnswered = Layer.effect(
  OriginAnswered,
  Effect.map(ZeropsCli, (cli) => OriginAnswered.of({ tell: cli.originAnswered })),
);

/** Tell zcp when a person declines a value the agent asked for. */
const zeropsValueDeclined = Layer.effect(
  ValueDeclined,
  Effect.map(ZeropsCli, (cli) => ValueDeclined.of({ tell: cli.askDeclined })),
);

const zeropsAdapters = Layer.mergeAll(
  zeropsRunAdmission,
  zeropsLeaseRelease,
  Layer.effect(
    LeaseTask,
    Effect.map(ZeropsCli, (cli) => LeaseTask.of({ tell: cli.leaseTask })),
  ),
  Layer.effect(
    TakenTasks,
    Effect.map(ZeropsTakenTasks.make, (told) => TakenTasks.of(told)),
  ),
  zeropsWorkWhere,
  zeropsOriginAnswered,
  zeropsValueDeclined,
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

/** The thread's serving file for zcp; a zcp that reads one line alone is given that one (C-17). */
const serverMateServing = Layer.effect(
  MateServing,
  Effect.gen(function* () {
    const { stateDir } = yield* ServerConfig;
    const status = yield* LoaderStateReader;
    const supportsAsker = Effect.map(
      status.current,
      (current) =>
        current.kind === "read" &&
        current.state.capabilities["zcp"]?.includes("serving-ask") === true,
    );
    return MateServing.of({
      tell: ({ thread, message, asks, askedBy }) =>
        Effect.flatMap(supportsAsker, (supported) =>
          writeServing(
            stateDir,
            thread,
            supported ? { message, asks, askedBy } : { message, asks: false },
          ),
        ).pipe(Effect.provide(NodeServices.layer)),
      retain: (id, generation, askedBy, starting) =>
        Effect.gen(function* () {
          const restore = starting && askedBy !== null && (yield* supportsAsker);
          yield* retainServingAsker(stateDir, providerThreadOf(id, generation), askedBy, restore);
        }).pipe(Effect.provide(NodeServices.layer)),
    });
  }),
);

/** What this Mate's agents drew, from the designs' own record of it (`AgentDraws`). */
const serverDesignWrites = Layer.effect(
  AgentDesignWrites,
  Effect.map(AgentDraws, ({ changes }) => AgentDesignWrites.of({ changes })),
).pipe(Layer.provide(agentDrawsLayer));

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
  serverMateServing,
  Layer.effect(
    TurnsAsked,
    Effect.flatMap(ServerConfig, (config) => makeTurnsAsked(config.stateDir)),
  ).pipe(Layer.provide(NodeServices.layer)),
  serverDesignWrites,
);
