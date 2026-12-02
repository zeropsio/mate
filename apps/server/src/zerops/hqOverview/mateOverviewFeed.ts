import type {
  ConversationRow,
  CrewSnapshot,
  ModelSelection,
  OrchestrationThreadShell,
  ZeropsUserId,
} from "@t3tools/contracts";
import type { OverviewIdentity, OverviewPreview } from "@t3tools/shared/mateLink";
import {
  loginSeat,
  signInIdentity,
  standInSeat,
  tokenSeat,
} from "@t3tools/shared/mateSignInAnswer";
import * as Effect from "effect/Effect";
import * as PubSub from "effect/PubSub";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";

import type { ProjectionRepositoryError } from "../../persistence/Errors.ts";
import type { ProviderProbeSnapshot } from "../../spi/providerInstances.ts";
import type { ZeropsAgentAuth } from "../ZeropsAgentAuth.ts";
import { combineAgentAuth, type ZeropsAgentLogin } from "../ZeropsAgentLogin.ts";
import type { ZeropsConnections } from "../ZeropsConnections.ts";
import type { ZeropsLogins } from "../ZeropsLogins.ts";
import type { ZeropsMateUpdate } from "../ZeropsMateUpdate.ts";
import { heldPreview, type ZcpStatus } from "../zeropsSetupSteps.ts";
import { mateOverviewOf } from "./zeropsHqOverview.ts";

/** Where a Mate's overview is read from: the services the link's layer finds, by what it reads. */
export interface OverviewSources {
  readonly lastSigners?: Effect.Effect<Readonly<Record<string, ZeropsUserId>>>;
  readonly signedAt?: Effect.Effect<Readonly<Record<string, string>>>;
  readonly environmentId: OverviewIdentity["environmentId"];
  readonly serverVersion: string;
  readonly providers?: {
    readonly probes: Effect.Effect<ReadonlyArray<ProviderProbeSnapshot>>;
    /** The Mate's default model, whose choice of OpenCode's free models signs it in. */
    readonly defaultModel: Effect.Effect<ModelSelection | null>;
    /** The providers' changes and the settings'. */
    readonly changes: Stream.Stream<unknown>;
  };
  /** The thread shells of the project at the workspace root. */
  readonly threads: Effect.Effect<
    ReadonlyArray<OrchestrationThreadShell>,
    ProjectionRepositoryError
  >;
  /** The crew engine's snapshot now, then one per change (`CrewEngine`). */
  readonly crew: {
    readonly snapshot: Stream.Stream<CrewSnapshot>;
    readonly inventory?: {
      readonly snapshot: Effect.Effect<CrewSnapshot>;
      readonly changes: Stream.Stream<"refresh" | "writers">;
    };
  };
  /** The three feeds the client's agent-auth stream combines: who signed each login in, too. */
  readonly agentAuth: Pick<ZeropsAgentAuth["Service"], "latest" | "changes">;
  readonly agentLogin: Pick<ZeropsAgentLogin["Service"], "latest" | "changes">;
  readonly logins: Pick<ZeropsLogins["Service"], "latest" | "changes">;
  /** The update line, and when it moves (`ZeropsMateUpdate`). */
  readonly update: Pick<ZeropsMateUpdate["Service"], "current" | "changes">;
  /** Every orchestration domain event. */
  readonly domainEvents: Stream.Stream<unknown>;
  /** An engine Mate's own rows, sent beside the threads' shell fields; none on a V1 Mate. */
  readonly conversations?: Effect.Effect<ReadonlyArray<ConversationRow>, ProjectionRepositoryError>;
  /** The registry's current open roles and refusals, and when they change. */
  readonly connections?: Pick<ZeropsConnections["Service"], "counts" | "changes">;
  /** zcp's own status file, read again whenever it changes. */
  readonly zcpStatus?: {
    readonly read: Effect.Effect<ZcpStatus | null>;
    readonly changes: Stream.Stream<unknown>;
  };
  /** The engine its conversation runs on, by the protocol its rows speak; none on a V1 Mate. */
  readonly engine?: { readonly protocol: number };
  /** Whether its service holds the press's setup marker, read locally at each look; none off Zerops. */
  readonly setupMarker?: Effect.Effect<boolean>;
  /** That it runs HQ's `command` frame (`LINK_COMMAND_PROTOCOL`); none where it cannot. */
  readonly command?: { readonly protocol: number };
  /** That it takes its person's other Mates' messages (`MATE_MESSAGES_PROTOCOL`); none where it cannot. */
  readonly messages?: { readonly protocol: number };
  /** That it takes a task a person put on the Board (`MATE_BOARD_PROTOCOL`). */
  readonly board?: { readonly protocol: number };
}

/**
 * The overview as it stands, read from `sources`, and when it may have changed. The crew's
 * snapshot comes as a stream only, so the last one is held for as long as the scope lasts — the
 * first overview of every link already carries it, once the engine has said anything.
 */
export const mateOverviewFeed = (sources: OverviewSources) =>
  Effect.gen(function* () {
    const crew = yield* Ref.make<CrewSnapshot | undefined>(undefined);
    // Told only once the snapshot is held, so the overview it wakes reads it.
    const crewMoved = yield* PubSub.unbounded<void>();
    yield* Effect.forkScoped(
      Stream.runForEach(sources.crew.snapshot, (snapshot) =>
        Ref.set(crew, snapshot).pipe(Effect.andThen(PubSub.publish(crewMoved, undefined))),
      ),
    );
    const preview = yield* Ref.make<OverviewPreview | undefined>(undefined);
    const overview = Effect.gen(function* () {
      const [snapshot, extras, logins] = yield* Effect.all([
        sources.agentAuth.latest,
        sources.logins.latest,
        sources.agentLogin.latest,
      ]);
      const status = sources.zcpStatus === undefined ? undefined : yield* sources.zcpStatus.read;
      let signInAnswer: ReturnType<typeof signInIdentity> = {};
      if (sources.providers !== undefined) {
        const defaultModel = yield* sources.providers.defaultModel;
        const probes = yield* sources.providers.probes;
        signInAnswer = signInIdentity({
          logins: [...snapshot.agents.map(loginSeat), ...extras.map(loginSeat)],
          alternatives: [
            ...snapshot.agents.map(tokenSeat),
            ...probes.map(({ provider, probe }) => standInSeat(provider, probe, defaultModel)),
          ],
        });
      }
      return mateOverviewOf({
        identity: {
          environmentId: sources.environmentId,
          serverVersion: sources.serverVersion,
          update: (yield* sources.update.current) ?? null,
          ...(sources.engine === undefined ? {} : { engine: sources.engine }),
          ...(sources.setupMarker === undefined ? {} : { setupMarker: yield* sources.setupMarker }),
          ...(sources.command === undefined ? {} : { command: sources.command }),
          ...(sources.messages === undefined ? {} : { messages: sources.messages }),
          ...(sources.board === undefined ? {} : { board: sources.board }),
          ...signInAnswer,
        },
        threads: yield* sources.threads,
        auth: combineAgentAuth(snapshot, extras, logins),
        ...(sources.lastSigners === undefined ? {} : { lastSigners: yield* sources.lastSigners }),
        ...(sources.signedAt === undefined ? {} : { signedAt: yield* sources.signedAt }),
        crew: yield* Ref.get(crew),
        ...(sources.conversations === undefined
          ? {}
          : { conversations: yield* sources.conversations }),
        ...(sources.connections === undefined
          ? {}
          : { connections: yield* sources.connections.counts }),
        ...(status === undefined ? {} : { zcpStatus: status }),
        preview: yield* Ref.updateAndGet(preview, (held) => heldPreview(held, status ?? null)),
      });
    }).pipe(Effect.option);
    return {
      overview,
      changes: Stream.mergeAll(
        [
          sources.domainEvents,
          ...(sources.providers === undefined ? [] : [sources.providers.changes]),
          ...(sources.zcpStatus === undefined ? [] : [sources.zcpStatus.changes]),
          ...(sources.connections === undefined ? [] : [sources.connections.changes]),
          Stream.fromPubSub(crewMoved),
          sources.agentAuth.changes,
          sources.agentLogin.changes,
          sources.logins.changes,
          sources.update.changes,
        ],
        { concurrency: "unbounded" },
      ),
    };
  });
