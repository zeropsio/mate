import type {
  CrewSnapshot,
  ModelSelection,
  ServerSettingsError,
  ZeropsUserId,
} from "@t3tools/contracts";
import type { HqRun } from "@t3tools/shared/hqChanges";
import {
  MATE_LINK_FRAME_MAX,
  type MateOperator,
  type MateOverview,
  type OverviewIdentity,
} from "@t3tools/shared/mateLink";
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

import type { ProviderProbeSnapshot } from "../../spi/providerInstances.ts";
import type { ChatsSource } from "../engineOverview.ts";
import type { ZeropsAgentAuth } from "../ZeropsAgentAuth.ts";
import { combineAgentAuth, type ZeropsAgentLogin } from "../ZeropsAgentLogin.ts";
import type { ZeropsConnections } from "../ZeropsConnections.ts";
import type { ZeropsLogins } from "../ZeropsLogins.ts";
import type { ZeropsMateUpdate } from "../ZeropsMateUpdate.ts";
import { heldRuns } from "../zeropsSetupSteps.ts";
import type { ZcpStatus } from "../ZeropsZcpStatus.ts";
import { mateOperatorOf, mateOverviewOf, wholeFrameBytes } from "./zeropsHqOverview.ts";

/** What one look at the Mate gives its link: each part goes up its own way. */
export interface LinkReport {
  /** The overview, the `summary` up value. */
  readonly summary: MateOverview;
  /** The `operator` up value; none where nothing feeds it. */
  readonly operator?: MateOperator;
  /** What runs for the application, the `runs` up value; none before zcp wrote it. */
  readonly runs?: ReadonlyArray<HqRun>;
}

/** Where a Mate's overview is read from: the services the link's layer finds, by what it reads. */
export interface OverviewSources {
  readonly lastSigners?: Effect.Effect<Readonly<Record<string, ZeropsUserId>>>;
  readonly signedAt?: Effect.Effect<Readonly<Record<string, string>>>;
  readonly environmentId: OverviewIdentity["environmentId"];
  readonly serverVersion: string;
  readonly providers?: {
    readonly probes: Effect.Effect<ReadonlyArray<ProviderProbeSnapshot>>;
    /**
     * The Mate's default model, whose choice of OpenCode's free models signs it in. Unread, the
     * report is unread too: HQ is never told no model was chosen.
     */
    readonly defaultModel: Effect.Effect<ModelSelection | null, ServerSettingsError>;
    /** The providers' changes and the settings'. */
    readonly changes: Stream.Stream<unknown>;
  };
  /** Shells and conversation rows from the same engine snapshot. */
  readonly chats: ChatsSource["current"];
  /** The protocol the engine's conversation rows speak. */
  readonly engine: ChatsSource["engine"];
  /** The crew engine's snapshot now, then one per change (`CrewEngine`). */
  readonly crew: {
    readonly snapshot: (crewId?: string) => Stream.Stream<CrewSnapshot>;
    readonly inventory?: {
      readonly snapshot: Effect.Effect<ReadonlyArray<CrewSnapshot>>;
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
  /** The registry's current open roles and refusals, and when they change. */
  readonly connections?: Pick<ZeropsConnections["Service"], "counts" | "changes">;
  /** zcp's own status file, read again whenever it changes. */
  readonly zcpStatus?: {
    readonly read: Effect.Effect<ZcpStatus | null>;
    readonly changes: Stream.Stream<unknown>;
  };
  /** Whether its service holds the press's setup marker, read locally at each look; none off Zerops. */
  readonly setupMarker?: Effect.Effect<boolean>;
  /** That it runs HQ's `command` frame (`LINK_COMMAND_PROTOCOL`); none where it cannot. */
  readonly command?: { readonly protocol: number };
  /** That it takes its person's other Mates' messages (`MATE_MESSAGES_PROTOCOL`); none where it cannot. */
  readonly messages?: { readonly protocol: number };
  /** Whether an ask another Mate sends now would run here (`ZeropsMateMessages.answersMates`). */
  readonly answersMates?: {
    readonly read: Effect.Effect<boolean | undefined>;
    /** What moves it and nothing else here tells: another owner. */
    readonly changes: Stream.Stream<unknown>;
  };
  readonly computers?: {
    readonly counted: Effect.Effect<MateOperator["computers"]>;
    readonly changes: Stream.Stream<void>;
  };
  /** The Board frames it reads (`MATE_BOARD_PROTOCOL`). */
  readonly board?: { readonly protocol: number };
  /**
   * The previews protocol its zcp's capabilities allow (`zcpPreviewsProtocol`), which the overview
   * says it builds previews at; none where it relays no runs or writes no deliveries where zcp
   * reads them.
   */
  readonly previews?: Effect.Effect<number | undefined>;
  /**
   * The changes protocol its zcp's capabilities allow (`zcpChangesProtocol`), which the overview
   * says it reads changes at; none where zcp does not.
   */
  readonly changesProtocol?: Effect.Effect<number | undefined>;
}

/**
 * The Mate's report as it stands, read from `sources`, and when it may have changed. The crew's
 * snapshot comes as a stream only, so the last one is held for as long as the scope lasts — the
 * first overview of every link already carries it, once the engine has said anything.
 */
export const mateOverviewFeed = (sources: OverviewSources) =>
  Effect.gen(function* () {
    const crew = yield* Ref.make<CrewSnapshot | undefined>(undefined);
    // Told only once the snapshot is held, so the overview it wakes reads it.
    const crewMoved = yield* PubSub.unbounded<void>();
    yield* Effect.forkScoped(
      Stream.runForEach(sources.crew.snapshot(), (snapshot) =>
        Ref.set(crew, snapshot).pipe(Effect.andThen(PubSub.publish(crewMoved, undefined))),
      ),
    );
    const runs = yield* Ref.make<ReadonlyArray<HqRun> | undefined>(undefined);
    const report = Effect.gen(function* () {
      const [snapshot, extras, logins] = yield* Effect.all([
        sources.agentAuth.latest,
        sources.logins.latest,
        sources.agentLogin.latest,
      ]);
      const status = sources.zcpStatus === undefined ? undefined : yield* sources.zcpStatus.read;
      const previews = sources.previews === undefined ? undefined : yield* sources.previews;
      const changesProtocol =
        sources.changesProtocol === undefined ? undefined : yield* sources.changesProtocol;
      const answersMates =
        sources.answersMates === undefined ? undefined : yield* sources.answersMates.read;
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
      const chats = yield* sources.chats;
      if (chats.incomplete) return yield* Effect.fail("incomplete conversation list");
      const summary = mateOverviewOf({
        identity: {
          environmentId: sources.environmentId,
          serverVersion: sources.serverVersion,
          engine: sources.engine,
          ...(sources.setupMarker === undefined ? {} : { setupMarker: yield* sources.setupMarker }),
          ...(sources.command === undefined ? {} : { command: sources.command }),
          ...(sources.messages === undefined ? {} : { messages: sources.messages }),
          ...(sources.computers === undefined ? {} : { computers: { protocol: 1 } }),
          ...(sources.board === undefined ? {} : { board: sources.board }),
          ...(previews === undefined ? {} : { previews: { protocol: previews } }),
          ...(changesProtocol === undefined ? {} : { changes: { protocol: changesProtocol } }),
          ...signInAnswer,
          ...(answersMates === undefined ? {} : { answersMates }),
        },
        ...chats,
        auth: combineAgentAuth(snapshot, extras, logins),
        ...(sources.lastSigners === undefined ? {} : { lastSigners: yield* sources.lastSigners }),
        ...(sources.signedAt === undefined ? {} : { signedAt: yield* sources.signedAt }),
        crew: yield* Ref.get(crew),
        ...(sources.crew.inventory === undefined
          ? {}
          : { crews: yield* sources.crew.inventory.snapshot }),
      });
      if (wholeFrameBytes(summary) > MATE_LINK_FRAME_MAX) {
        yield* Effect.logWarning(
          "The overview exceeds the link limit even with only the primary conversation.",
        );
        return yield* Effect.fail("oversize overview");
      }
      if (
        chats.conversations.some((row) => row.stands) &&
        summary.conversations?.some((row) => !row.stands)
      )
        yield* Effect.logWarning("The overview omits conversation answers to fit the link limit.");
      const counted = yield* sources.computers?.counted ?? Effect.undefined;
      const operator = {
        ...mateOperatorOf({
          update: (yield* sources.update.current) ?? null,
          ...(sources.connections === undefined
            ? {}
            : { connections: yield* sources.connections.counts }),
          ...(status === undefined ? {} : { zcpStatus: status }),
        }),
        ...(counted === undefined ? {} : { computers: counted }),
      };
      const held = yield* Ref.updateAndGet(runs, (last) => heldRuns(last, status ?? null));
      return {
        summary,
        operator,
        ...(held === undefined ? {} : { runs: held }),
      } satisfies LinkReport;
    }).pipe(Effect.option);
    return {
      report,
      changes: Stream.mergeAll(
        [
          sources.domainEvents,
          ...(sources.computers === undefined ? [] : [sources.computers.changes]),
          ...(sources.providers === undefined ? [] : [sources.providers.changes]),
          ...(sources.zcpStatus === undefined ? [] : [sources.zcpStatus.changes]),
          ...(sources.connections === undefined ? [] : [sources.connections.changes]),
          Stream.fromPubSub(crewMoved),
          // Another crew's roster: the digest names its crewmates after the crew it shows.
          ...(sources.crew.inventory === undefined ? [] : [sources.crew.inventory.changes]),
          ...(sources.answersMates === undefined ? [] : [sources.answersMates.changes]),
          sources.agentAuth.changes,
          sources.agentLogin.changes,
          sources.logins.changes,
          sources.update.changes,
        ],
        { concurrency: "unbounded" },
      ),
    };
  });
