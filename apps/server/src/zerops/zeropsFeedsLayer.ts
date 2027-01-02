/**
 * The Zerops feeds as one layer, so the server's runtime composition takes a
 * single line for both.
 *
 * The lifecycle and authorization feeds are independent by design, so a
 * failure in one never blanks the other. `ZeropsAgentLogin` is the one
 * exception: it calls `ZeropsAgentAuth.recheckNow` on a login success, so its
 * layer retains the authorization service it receives. `ws.ts` and the login
 * module therefore share the SAME `ZeropsAgentAuth` instance. `ZeropsSignOut`
 * shares that same instance too, plus the same `ZeropsAgentLogin` instance —
 * see its own branch below for why. The logins beyond the defaults
 * (`ZeropsLogins`) are one instance the same way: the login walker re-checks
 * them, their sign-out cancels its sessions, and the turn gate reads them.
 */
import * as SecureRandom from "effect/crypto/SecureRandom";
import { makeMediaTool } from "./design/makeMediaVerb.ts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Result from "effect/Result";
import * as Stream from "effect/Stream";
import {
  CommandId,
  ConversationId,
  SessionSubject,
  ThreadId,
  zeropsUserIdOf,
} from "@t3tools/contracts";

import { ServerConfig } from "../config.ts";
import * as ZeropsThreadLifecycle from "../persistence/ZeropsThreadLifecycle.ts";
import { layer as providerInstancesLayer } from "../spi/providerInstances.ts";
import * as ProcessRunner from "../processRunner.ts";
import { conversationOfThread, conversationRowOf, MateEngine } from "../engine/MateEngine.ts";
import { engineLayer, installRequeueVerb, prefoldEngine } from "../engine/layer.ts";
import * as TerminalsOfOwnerModule from "../terminal/TerminalsOfOwner.ts";
import { VcsStatusBroadcaster } from "../vcs/VcsStatusBroadcaster.ts";
import { WorkspaceEntries } from "../workspace/WorkspaceEntries.ts";
import { CrewEngine } from "./crew/CrewEngine.ts";
import { crewEngineHooks, crewLayer, crewModeOn } from "./crew/crewLayer.ts";
import { crewDomain } from "./crew/engine/CrewOwner.ts";
import { crewEngineLinkLayer } from "./crew/engine/CrewEngineLayer.ts";
import { CrewPlatformProcesses } from "./crew/crewDeployState.ts";
import { engineAdaptersLayer } from "./engineAdapters.ts";
import { ownerDomainsLayer } from "./work/WorkOwner.ts";
import * as ZeropsAgentAuth from "./ZeropsAgentAuth.ts";
import * as ZeropsAgentFlagModule from "./ZeropsAgentFlag.ts";
import * as ZeropsAgentLoginModule from "./ZeropsAgentLogin.ts";
import * as ZeropsAutomationModule from "./ZeropsAutomation.ts";
import { readComputerRecords } from "./computer/attach.ts";
import { computerPaths } from "./computer/record.ts";
import { otherOpen, readTurnsAsked, reason } from "./computer/turnsAsked.ts";
import { goAheadVerb } from "./computer/goAheadVerb.ts";
import * as ZeropsBrowserStreamModule from "./ZeropsBrowserStream.ts";
import * as ZeropsComputerEntryModule from "./ZeropsComputerEntry.ts";
import { ThreadToolPolicyRegistry } from "../spi/threadToolPolicy.ts";
import * as ZeropsComputerDoorsModule from "./ZeropsComputerDoors.ts";
import * as ZeropsComputersModule from "./ZeropsComputers.ts";
import * as ZeropsHqLinkModule from "./ZeropsHqLink.ts";
import * as ZeropsCliModule from "./ZeropsCli.ts";
import * as ZeropsDataConsoleModule from "./ZeropsDataConsole.ts";
import * as ZeropsFrameCheckModule from "./ZeropsFrameCheck.ts";
import { layer as agentDrawsLayer } from "./design/agentDraws.ts";
import { DesignLink, layer as designLinkLayer } from "./design/designLink.ts";
import { tellDesignHands } from "./design/designHandsTold.ts";
import * as DesignsModule from "./design/Designs.ts";
import * as DesignMakesModule from "./design/designMakesLayer.ts";
import * as ZeropsMatePeersModule from "./ZeropsMatePeers.ts";
import * as ZeropsGitRemoteProbeModule from "./ZeropsGitRemoteProbe.ts";
import * as ZeropsLifecycle from "./ZeropsLifecycle.ts";
import { ZEROPS_WORKSPACE_ROOT } from "./ZeropsRepositorySource.ts";
import * as ZeropsLoginsModule from "./ZeropsLogins.ts";
import { McpSetUpLive } from "./mcp/mcpSetUp.ts";
import * as ZeropsMateAttentionModule from "./ZeropsMateAttention.ts";
import * as ZeropsObserveCredentialFileModule from "./ZeropsObserveCredentialFile.ts";
import * as ZeropsProjectFeedModule from "./ZeropsProjectFeed.ts";
import * as ZeropsMateStateModule from "./ZeropsMateState.ts";
import { draftsOfCall } from "./lease/draftCall.ts";
import * as ZeropsLinkValuesModule from "./ZeropsLinkValues.ts";
import * as ZeropsMateOwnerModule from "./ZeropsMateOwner.ts";
import * as ZeropsMateConfigureModule from "./ZeropsMateConfigure.ts";
import * as ZeropsMateKeyModule from "./ZeropsMateKey.ts";
import * as ZeropsMateUpdateModule from "./ZeropsMateUpdate.ts";
import * as LoaderStateModule from "./loaderState.ts";
import * as ZeropsConnectionsModule from "./ZeropsConnections.ts";
import * as ZeropsTicketDoorModule from "./ZeropsTicketDoor.ts";
import * as ZeropsToldToStopModule from "./ZeropsToldToStop.ts";
import * as ZeropsOffboardingModule from "./ZeropsOffboarding.ts";
import * as VoiceKeyMoveModule from "../voice/VoiceKeyMove.ts";
import * as ZeropsRestartReadModule from "./ZeropsRestartRead.ts";
import * as ZeropsProjectSignersModule from "./ZeropsProjectSigners.ts";
import * as ZeropsSetupModule from "./ZeropsSetup.ts";
import * as ZeropsSignerStandingModule from "./ZeropsSignerStanding.ts";
import * as ZeropsSignInAttemptsModule from "./zeropsSignInAttempts.ts";
import * as ZeropsSignInsModule from "./zeropsSignIns.ts";
import * as ZeropsSignOutModule from "./ZeropsSignOut.ts";
import * as ZeropsCheckRelayModule from "./ZeropsCheckRelay.ts";
import * as ZeropsZcpStatusModule from "./ZeropsZcpStatus.ts";
import * as ZeropsStandUpReceiptModule from "./ZeropsStandUpReceipt.ts";
import * as ZeropsCommitAuthorModule from "./ZeropsCommitAuthor.ts";
import * as ZeropsWorkingCopyModule from "./ZeropsWorkingCopy.ts";
import * as ZeropsTaskLedgerModule from "./ZeropsTaskLedger.ts";
import * as ZeropsTasksModule from "./ZeropsTasks.ts";
import * as ZeropsMateMessagesModule from "./ZeropsMateMessages.ts";
import * as ZeropsTurnAdmissionModule from "./ZeropsTurnAdmission.ts";

/**
 * The Mate's own project feed, with the project key it reads Zerops with: read by the Mate in a
 * Zerops container, empty elsewhere. It carries the one `ZeropsMateOwner` and the
 * `ZeropsLinkValues` it starts from out with it: the link writes HQ's owner there, offboarding
 * reads it.
 */
export const ZeropsProjectFeedLive = Layer.unwrap(
  Effect.gen(function* () {
    const config = yield* ServerConfig;
    const zerops = config.zerops;
    return zerops === undefined
      ? ZeropsProjectFeedModule.emptyLayer
      : ZeropsProjectFeedModule.layer(zerops);
  }),
).pipe(
  Layer.provideMerge(ZeropsMateKeyModule.layer),
  Layer.provideMerge(ZeropsMateOwnerModule.layer),
  Layer.provideMerge(ZeropsLinkValuesModule.layer),
);

/**
 * One connection registry shared by the HQ link, WebSocket and HTTP transports, with whether the
 * process was told to stop, by which the link and the WebSocket transport close their sockets.
 */
export const ZeropsConnectionsLive = ZeropsConnectionsModule.layer.pipe(
  Layer.provideMerge(ZeropsTicketDoorModule.layer),
  Layer.provideMerge(ZeropsProjectFeedLive),
  Layer.provideMerge(ZeropsToldToStopModule.layer),
);

/**
 * `ZeropsAgentAuth.layer` reaches the provider registry only through
 * `ProviderInstances` (`spi/providerInstances.ts`), discharged here so
 * `ProviderRegistry` bubbles up to the one shared instance `server.ts`
 * provides everywhere else — never a second registry.
 */
const ZeropsAgentAuthLive = ZeropsAgentAuth.layer.pipe(Layer.provide(providerInstancesLayer));

/** The same `ProviderInstances` discharge, for the logins' picker reconcile. */
const ZeropsLoginsLive = ZeropsLoginsModule.layer.pipe(Layer.provide(providerInstancesLayer));

/**
 * D6's one gate, over the same agent-auth and signers instances the branches
 * below build (memoized by reference): ws.ts and the HTTP dispatch route
 * admit every turn through it, and so does the crew engine. It asks HQ the
 * signer standing through the same instance offboarding hears it from.
 */
const ZeropsTurnAdmissionLive = ZeropsTurnAdmissionModule.layer.pipe(
  Layer.provide(ZeropsAgentLoginModule.layer),
  Layer.provide(ZeropsAgentAuthLive),
  Layer.provide(ZeropsLoginsLive),
  Layer.provide(ZeropsProjectSignersModule.layer),
  Layer.provide(ZeropsSignerStandingModule.layer),
  Layer.provide(providerInstancesLayer),
);

/**
 * Crew mode (`zerops/crew`, reached only from here and ws.ts): inert unless this is a Zerops
 * project with T3CODE_ZEROPS_CREW on, and even then it opens no ssh and installs no thread policy
 * until a crew is applied. It admits its turns through the same gate instance. One value, so the
 * link below reads the very engine the merge runs.
 */
/**
 * Crew's port to the platform's process list: whether a deploy still runs after its call
 * returned or was cut off, read then and when the Mate's socket pushes a process or (re)connects.
 */
const CrewPlatformProcessesLive = Layer.effect(
  CrewPlatformProcesses,
  Effect.gen(function* () {
    const reader = yield* ZeropsRestartReadModule.ZeropsRestartRead;
    const feed = yield* ZeropsProjectFeedModule.ZeropsProjectFeed;
    return CrewPlatformProcesses.of({
      read: reader.processes.pipe(Effect.orElseSucceed(() => undefined)),
      moved: Effect.map(feed.processes, Stream.as(undefined)),
    });
  }),
).pipe(Layer.provide(ZeropsRestartReadModule.layer));

/**
 * What the Mate engine runs for the crew (engine crew mode only): the crew's owner kind, its
 * effects' handlers and its crewmates' workspaces, over the same crew services and the same link
 * the crew's front completes (memoized by reference).
 */
const CrewEngineHooksLive = crewEngineHooks.pipe(
  Layer.provide(ZeropsCliModule.layer),
  Layer.provide(crewEngineLinkLayer),
  Layer.provide(CrewPlatformProcessesLive),
  Layer.provide(providerInstancesLayer),
  Layer.provide(ProcessRunner.layer),
);

/**
 * `mate prefold`'s fold of every owner kind a staged build can run, the crew's whether crew mode
 * is on or not: the command has no server config to read it from.
 */
export const prefoldMate = prefoldEngine.pipe(Effect.provide(ownerDomainsLayer([crewDomain])));

/**
 * The engine's owner kinds besides the conversation: the work HQ hands the Mate (its messages),
 * and the crew in crew mode.
 */
const OwnerDomainsLive = Layer.unwrap(
  Effect.map(ServerConfig, (config) => ownerDomainsLayer(crewModeOn(config) ? [crewDomain] : [])),
);

/**
 * The Mate engine (`engine/`, reached only from here, ws.ts and the startup). Its ports are
 * Zerops's: runs are admitted through the same gate
 * instance and the restart is read by the same own-key reader (memoized by reference). One value,
 * so the sign-out below stops sessions on the very engine the merge runs, and the crew's front
 * runs on it.
 */
const MateEngineLive = engineLayer.pipe(
  Layer.provideMerge(
    engineAdaptersLayer.pipe(
      Layer.provide(LoaderStateModule.layer),
      Layer.provide(ZeropsTurnAdmissionLive),
      Layer.provide(ZeropsRestartReadModule.layer),
      Layer.provide(ZeropsCliModule.layer),
    ),
  ),
  Layer.provide(CrewEngineHooksLive),
  Layer.provide(OwnerDomainsLive),
);

const ZeropsCrewLive = crewLayer.pipe(
  Layer.provide(ZeropsCliModule.layer),
  Layer.provide(MateEngineLive),
  Layer.provide(crewEngineLinkLayer),
  Layer.provide(CrewPlatformProcessesLive),
  Layer.provide(ZeropsTurnAdmissionLive),
  Layer.provide(ZeropsAgentAuthLive),
  Layer.provide(ZeropsLoginsLive),
  Layer.provide(ZeropsProjectSignersModule.layer),
  Layer.provide(providerInstancesLayer),
  Layer.provide(ProcessRunner.layer),
);

/**
 * The Mate's attention, one instance for the link and the Mate's own clients (memoized by
 * reference): the engine's conversations.
 */
const ZeropsMateAttentionLive = ZeropsMateAttentionModule.layer.pipe(
  Layer.provide(MateEngineLive),
  Layer.provide(McpSetUpLive),
);

/**
 * The Mate's update line (spec-mate §2.9): read by the descriptor and followed by the link. Its
 * restart drains the same owners zcp's drain route reads: the crew and the agent logins are the
 * instances the branches below build (memoized by reference).
 */
/**
 * The release loader's public state (design section 21, C2), read once for every reader; beside it
 * the engine follows the zcp it commits: open sessions move to a new zcp at rest (C3e).
 */
const LoaderStateLive = LoaderStateModule.layer;

const ZeropsMateUpdateLive = ZeropsMateUpdateModule.layer.pipe(
  Layer.provideMerge(ZeropsCliModule.layer),
  Layer.provide(LoaderStateLive),
);
const LoaderZcpFollowLive = Layer.effectDiscard(
  Effect.gen(function* () {
    const reader = yield* LoaderStateModule.LoaderStateReader;
    const engine = yield* MateEngine;
    yield* Effect.forkScoped(
      LoaderStateModule.followZcpGenerations(reader.changes, engine.replaceTools),
    );
  }),
).pipe(Layer.provide(LoaderStateLive), Layer.provide(MateEngineLive));

/**
 * The project's designs and those found in the working copies, one watch per design however many
 * viewers. A design goes in the Draft of the conversation that draws it, by the branch of the copy
 * the engine says that conversation holds. One instance, memoized by reference: the hands told to
 * the rooms read what its calls write (`DesignHandsLive`).
 */
const DesignsLive = Layer.unwrap(
  Effect.gen(function* () {
    const engine = yield* MateEngine;
    return DesignsModule.layer({
      of: conversationOfThread,
      branchOf: (conversation) =>
        engine.conversation(ConversationId.make(conversation)).pipe(
          Effect.map((view) => view?.leases[0]?.branch ?? null),
          Effect.catchTags({ ViewUnreadable: () => Effect.succeed(null) }),
        ),
      archived: engine.changes.pipe(
        Stream.filterEffect((id) =>
          engine.conversation(id).pipe(
            Effect.map((view) => view?.archived === true),
            // Unreadable now: its next move asks again.
            Effect.catchTags({ ViewUnreadable: () => Effect.succeed(false) }),
          ),
        ),
      ),
    });
  }),
).pipe(
  Layer.provide(MateEngineLive),
  Layer.provide(agentDrawsLayer),
  Layer.provide(designLinkLayer),
);

/**
 * The Mate's makes on a key (`DesignMakes`): the designs' presses, HQ's `made` delivery on the
 * link and every thread's `make_media` share one list. One instance, memoized by reference.
 */
const DesignMakesLive = DesignMakesModule.layer.pipe(
  Layer.provide(MateEngineLive),
  Layer.provide(DesignsLive),
);

/**
 * The one sign-out (`ZeropsSignOut`) declares `ZeropsAgentLogin`/`ZeropsAgentAuth`/
 * `ZeropsLogins` as REQUIREMENTS it locally `Layer.provide`s from the SAME
 * `.layer` values referenced above — Effect memoizes a layer by reference
 * across one build, so this is the one running instance of each, not a
 * second copy. A sibling `Layer.mergeAll(...)` branch would NOT do this:
 * layers merged as siblings are built independently against the ambient
 * context and never see each other's output, which is what leaked
 * `ZeropsAgentLogin` as an unmet requirement all the way up to `server.ts`
 * the first time this was tried. Offboarding signs a person this project no
 * longer opens for out of every login, by that same sign-out, on what the
 * one signer-standing instance the gate asks hears from HQ.
 * The HQ link hands it the organization each welcome names.
 */
const ZeropsOffboardingLive = ZeropsOffboardingModule.layer.pipe(
  Layer.provideMerge(
    ZeropsSignOutModule.layer.pipe(
      Layer.provide(ZeropsAgentLoginModule.layer),
      Layer.provide(ZeropsAgentAuthLive),
      Layer.provide(ZeropsLoginsLive),
      Layer.provide(ZeropsAgentFlagModule.layer),
      Layer.provide(ZeropsProjectSignersModule.layer),
      Layer.provide(MateEngineLive),
    ),
  ),
  Layer.provide(ZeropsAgentLoginModule.layer),
  Layer.provide(ZeropsAgentAuthLive),
  Layer.provide(ZeropsLoginsLive),
  Layer.provide(ZeropsProjectSignersModule.layer),
  Layer.provide(ZeropsSignerStandingModule.layer),
  Layer.provide(providerInstancesLayer),
);

/**
 * The Mate's one link to its HQ (SPEC §3.4): its overview up — its chats, its logins as the
 * agent-auth feed reads them, its crew and its update line, each the same instance the merge below
 * runs, memoized by reference — beside it its attention, and its state down. The setup reads the state it brings. The crew
 * engine is handed to it here, so only this wiring reaches into `zerops/crew`.
 */
const ZeropsHqLinkLive = Layer.unwrap(
  Effect.gen(function* () {
    return ZeropsHqLinkModule.layer(yield* CrewEngine);
  }),
).pipe(
  Layer.provide(ZeropsZcpStatusModule.layer),
  // The designs' side is the designs' own layer, below: one instance between them.
  Layer.provide(designLinkLayer),
  Layer.provide(DesignMakesLive),
  Layer.provide(ZeropsOffboardingLive),
  Layer.provide(ProcessRunner.layer),
  Layer.provide(ZeropsCrewLive),
  Layer.provide(providerInstancesLayer),
  Layer.provide(ZeropsAgentLoginModule.layer),
  Layer.provide(ZeropsAgentAuthLive),
  Layer.provide(ZeropsLoginsLive),
  Layer.provide(ZeropsProjectSignersModule.layer),
  Layer.provide(ZeropsMateUpdateLive),
  Layer.provide(ZeropsMateAttentionLive),
  // The tasks HQ hands this Mate, worked on the very engine the merge runs.
  Layer.provide(
    ZeropsTasksModule.layer.pipe(
      Layer.provide(ZeropsLoginsLive),
      Layer.provide(providerInstancesLayer),
      Layer.provide(ZeropsTaskLedgerModule.layer),
      Layer.provide(ZeropsCommitAuthorModule.layer),
      Layer.provide(ZeropsWorkingCopyModule.layer),
      Layer.provide(ZeropsAgentAuthLive),
      Layer.provide(ZeropsProjectSignersModule.layer),
    ),
  ),
  // The messages the person's other Mates send, worked on the very engine the merge runs and
  // admitted through the same gate.
  Layer.provide(
    ZeropsMateMessagesModule.layer.pipe(
      Layer.provide(providerInstancesLayer),
      Layer.provide(ZeropsTurnAdmissionLive),
      Layer.provide(ZeropsAgentLoginModule.layer),
      Layer.provide(ZeropsAgentAuthLive),
      Layer.provide(ZeropsLoginsLive),
      Layer.provide(ZeropsProjectSignersModule.layer),
      Layer.provide(ZeropsSignerStandingModule.layer),
    ),
  ),
  Layer.provide(MateEngineLive),
);

/**
 * The lifecycle feed, which tells a conversation's own record the lease its agent acquired, and
 * every conversation bound to a lease that ended, through the very engine the merge runs (memoized
 * by reference): the record binds or unbinds it, under the call's own command id, so a call told
 * again acts once. Who is bound is read from the conversations' records (their lease alone, never
 * their views), only when a call says something new of the leases; a record that could not be read
 * is read again with the next call that reads them. A lease that changed hands has its checkout's
 * git status and file indexes forgotten and read again: the same alias may be another branch's
 * container now.
 */
const ZeropsSetupLive = ZeropsSetupModule.layer.pipe(
  Layer.provide(
    ZeropsSetupModule.liveReadsLayer.pipe(
      Layer.provide(ZeropsHqLinkLive),
      Layer.provide(ZeropsAgentAuthLive),
      Layer.provide(providerInstancesLayer),
      Layer.provide(ZeropsProjectSignersModule.layer),
    ),
  ),
  Layer.provide(ZeropsTurnAdmissionLive),
  Layer.provide(MateEngineLive),
  Layer.provide(ZeropsZcpStatusModule.layer),
);

const ZeropsLifecycleLive = Layer.unwrap(
  Effect.gen(function* () {
    const engine = yield* MateEngine;
    const vcsStatus = yield* VcsStatusBroadcaster;
    const workspaceEntries = yield* WorkspaceEntries;
    const mateState = yield* ZeropsMateStateModule.ZeropsMateState;
    const tell = (
      conversation: ThreadId,
      change: Parameters<typeof engine.deliver>[1],
      key: string,
    ) =>
      engine
        .deliver(ConversationId.make(conversation), change, CommandId.make(key), { kind: "engine" })
        .pipe(
          Effect.flatMap((result) =>
            result._tag === "Rejected"
              ? Effect.logWarning("A conversation's record refused its lease change", {
                  conversation,
                  change: change._tag,
                  rejection: result.rejection,
                })
              : Effect.void,
          ),
          Effect.catch((error) =>
            Effect.logWarning("A conversation's lease change could not be recorded", {
              conversation,
              change: change._tag,
              error: error.message,
            }),
          ),
        );
    return ZeropsLifecycle.layer(conversationOfThread, {
      checkoutChanged: (alias) => {
        const checkout = `${ZEROPS_WORKSPACE_ROOT}/${alias}`;
        // Off the feed's fiber, as the status is: reading the path can wait on a mount that stopped answering.
        return Effect.andThen(
          vcsStatus.forgetStatus(checkout),
          workspaceEntries.forget(checkout).pipe(Effect.forkDetach, Effect.asVoid),
        );
      },
      // A conversation whose record could not be read leaves the list incomplete, never unbound.
      leaseBindings: Effect.map(engine.leases, ({ leases, complete }) => ({
        bindings: leases.map(({ conversationId, archived, lease, taskId, taskTitle }) => ({
          conversation: ThreadId.make(conversationId),
          archived,
          alias: lease.alias,
          taskId,
          taskTitle,
          branch: lease.branch,
          repo: lease.repo,
          acquiredAt: lease.acquiredAt,
        })),
        complete,
      })),
      recordLease: tell,
      // Off the feed's fiber: HQ, which knows the Draft of a copy's branch, may be slow to answer.
      nameDraft: ({ conversation, providerTurnId }, call, source) =>
        Effect.gen(function* () {
          const drafts =
            "handed" in call ? [call.handed] : draftsOfCall(call, yield* mateState.current);
          for (const draft of drafts) {
            yield* tell(
              conversation,
              {
                _tag: "CallNamedDraft",
                draft,
                ...(providerTurnId === undefined ? {} : { providerTurnId }),
              },
              `draft:${source}:${draft.appId}/${String(draft.number)}`,
            );
          }
        }).pipe(Effect.forkDetach, Effect.asVoid),
    });
  }),
).pipe(
  Layer.provide(ZeropsThreadLifecycle.layer),
  Layer.provide(MateEngineLive),
  Layer.provide(ZeropsZcpStatusModule.layer),
);

const RequeueVerbLive = Layer.effectDiscard(installRequeueVerb).pipe(Layer.provide(MateEngineLive));

/**
 * `make_media` for every person's thread, beside `queue_after_this`: who asked is the person whose
 * turn the thread runs, as the engine's run says it, so their own key pays only for their asks.
 */
const MakeMediaVerbLive = Layer.effectDiscard(
  Effect.gen(function* () {
    const engine = yield* MateEngine;
    const makes = yield* DesignMakesModule.DesignMakes;
    const policies = yield* ThreadToolPolicyRegistry;
    const newId = (yield* SecureRandom.SecureRandom).uuidV4().pipe(Effect.orDie);
    const askerOf = (threadId: ThreadId) =>
      Effect.gen(function* () {
        const conversation = conversationOfThread(threadId);
        if (conversation === undefined) return null;
        const view = yield* engine.conversation(ConversationId.make(conversation));
        const principal = view?.activeRun?.principal;
        const subject =
          principal?.kind === "person"
            ? principal.subject
            : principal?.kind === "crew" || principal?.kind === "standup"
              ? principal.startedBy
              : undefined;
        return subject === undefined
          ? null
          : (zeropsUserIdOf(SessionSubject.make(subject)) ?? null);
      }).pipe(Effect.mapError(() => "unreadable" as const));
    yield* policies.verbs.install({
      toolsFor: (thread) => [
        makeMediaTool({
          makes,
          askerOf,
          newId,
          threadId: thread.threadId,
          conversation: conversationOfThread(thread.threadId),
        }),
      ],
    });
  }),
).pipe(Layer.provide(MateEngineLive), Layer.provide(DesignMakesLive));

/** The person's word on their computer, handed on by the agent and ended with the run it was said for. */
const GoAheadVerbLive = Layer.effectDiscard(
  Effect.gen(function* () {
    const engine = yield* MateEngine;
    const policies = yield* ThreadToolPolicyRegistry;
    const computers = yield* ZeropsComputersModule.ZeropsComputers;
    const config = yield* ServerConfig;
    const paths = computerPaths(config.baseDir);
    const fs = yield* FileSystem.FileSystem;
    const runOf = (conversation: string) =>
      Effect.result(engine.conversation(ConversationId.make(conversation)));
    // Nobody knows what runs where it cannot be read, so the word said for the work is over too.
    const settle = (conversation: string) =>
      Effect.flatMap(runOf(conversation), (view) =>
        computers.workEnded(
          conversation,
          Result.isFailure(view) ? undefined : view.success?.activeRun?.id,
        ),
      );
    yield* policies.verbs.install({
      toolsFor: ({ threadId }) => [
        goAheadVerb({
          conversation: conversationOfThread(threadId),
          run: (conversation) =>
            Effect.gen(function* () {
              if (!engine.activeWords) return "unreadable" as const;
              const active = yield* engine.activeWords(ConversationId.make(conversation));
              if (!active || active === "unreadable") return active;
              const { run, said } = active;
              const turns = yield* readTurnsAsked(config.stateDir, conversation).pipe(
                Effect.provideService(FileSystem.FileSystem, fs),
              );
              if (turns === "unreadable") return turns;
              const blocker = otherOpen(turns, run.askedBy);
              if (blocker) return { id: run.id, askedBy: null, ...blocker, said };
              if (!turns.some((turn) => turn.run === run.id && turn.to === null))
                return "unreadable" as const;
              return { id: run.id, askedBy: run.askedBy, why: reason(run), said };
            }),
          computers: Effect.sync(() => readComputerRecords(paths)),
          give: computers.goAhead,
          takeBack: computers.takeBack,
          settle,
        }),
      ],
    });
    yield* engine.runEnds.pipe(Stream.runForEach(settle), Effect.forkScoped);
  }),
).pipe(Layer.provide(MateEngineLive));

/**
 * Who of the Mate draws in each design, told to the design's rooms while the link to HQ tells
 * hands: the link's own `DesignLink` instance and the designs' (`DesignsLive`), each memoized by
 * reference.
 */
const DesignHandsLive = Layer.effectDiscard(
  Effect.gen(function* () {
    const engine = yield* MateEngine;
    const link = yield* DesignLink;
    const designs = yield* DesignsModule.Designs;
    const config = yield* ServerConfig;
    const drawingItems = engine.drawingItems;
    if (drawingItems === undefined) return;
    const drawing = (id: ConversationId) =>
      Effect.gen(function* () {
        const view = yield* Effect.option(engine.conversation(id));
        if (view._tag === "None" || view.value === undefined) return undefined;
        const items = yield* drawingItems(id);
        if (items.length === 0) return undefined;
        const profile = view.value.agent?.profile;
        return {
          row: conversationRowOf(view.value, { environmentId: "", epoch: 0 }),
          items,
          crewmate: profile?.kind === "crewmate" ? profile.name : null,
        };
      });
    const conversations = Effect.map(engine.conversations, ({ views }) =>
      views.map((view) => view.conversationId),
    );
    yield* Effect.forkScoped(
      tellDesignHands({
        engine: { changes: engine.changes, conversations, drawing },
        link,
        root: config.cwd,
        writing: designs.writingPages,
      }),
    );
  }),
).pipe(Layer.provide(MateEngineLive), Layer.provide(designLinkLayer), Layer.provide(DesignsLive));

const liveLayer = Layer.mergeAll(
  ZeropsLifecycleLive,
  RequeueVerbLive,
  MakeMediaVerbLive,
  // `ZeropsProjectSigners` is merged rather than hidden: the agent-auth feed
  // reads who signed each agent in for its snapshot, and the turn gate below
  // asks the same service before it lets a turn start (D6). Both go by the
  // one store of sign-ins provided at the bottom.
  ZeropsAgentLoginModule.layer.pipe(
    Layer.provideMerge(ZeropsAgentAuthLive),
    Layer.provideMerge(ZeropsLoginsLive),
    Layer.provideMerge(ZeropsProjectSignersModule.layer),
  ),
  ZeropsOffboardingLive,
  // A former owner's terminals and their stored output go when the Mate changes hands.
  TerminalsOfOwnerModule.layer,
  // The voice key this Mate kept before HQ did, handed to it once.
  VoiceKeyMoveModule.layer,
  ZeropsTurnAdmissionLive,
  ZeropsCrewLive,
  MateEngineLive,
  // A new Mate's setup, reported at `/setup.json`, and its stand-up started
  // here once its asker has an agent to run — admitted through the same gate.
  // …and zcp's stand-up, relayed from its status file to its call's card, and its end the call
  // did not return to its conversation.
  ZeropsCheckRelayModule.layer.pipe(
    Layer.provide(MateEngineLive),
    Layer.provide(ZeropsZcpStatusModule.layer),
    Layer.provideMerge(ZeropsSetupLive),
  ),
  ZeropsHqLinkLive,
  DesignHandsLive,
  // The same instance the link reads (memoized by reference), for the Mate's own clients.
  ZeropsMateAttentionLive,
  // A browser call's live frames go to the record's item the engine says the call made.
  Layer.unwrap(
    Effect.gen(function* () {
      const engine = yield* MateEngine;
      return ZeropsBrowserStreamModule.layer((providerThread, callId) =>
        engine
          .itemOfCall(providerThread, callId)
          .pipe(
            Effect.map((item) =>
              item === undefined
                ? undefined
                : { threadId: item.conversationId, callId: item.itemId },
            ),
          ),
      );
    }),
  ).pipe(Layer.provide(MateEngineLive)),
  // With who asks to be let into the project's network, which the public route answers too.
  GoAheadVerbLive.pipe(
    Layer.provideMerge(ZeropsComputersModule.layer),
    Layer.provideMerge(ZeropsComputerEntryModule.layer),
  ),
  ZeropsMateUpdateLive,
  LoaderStateLive,
  LoaderZcpFollowLive,
  // zcp's steps that need the key, run once at the first key the server holds.
  ZeropsMateConfigureModule.layer.pipe(Layer.provide(ZeropsCliModule.layer)),
  ZeropsDataConsoleModule.layer,
  ZeropsGitRemoteProbeModule.layer,
  ZeropsFrameCheckModule.layer,
  ZeropsMatePeersModule.layer,
  // The project's designs and those found in the working copies (`DesignsLive`).
  DesignsLive,
  DesignMakesLive,
).pipe(
  Layer.provideMerge(ZeropsComputerDoorsModule.layer),
  // Startup's one read of why running turns were interrupted, over the same own-key reader.
  Layer.provideMerge(ZeropsRestartReadModule.layer),
  // Reuse the exact layer the auth boundary reads; a second instance would be a second list.
  Layer.provideMerge(ZeropsConnectionsLive),
  // The Mate's own state, asked of HQ by the crew's presses, the stand-up, the link and the
  // messages, each when it needs it.
  Layer.provide(ZeropsMateStateModule.layer),
  Layer.provide(ZeropsObserveCredentialFileModule.layer),
  // Who signed each login in, as this server saw it: one store, written by the login walker
  // and read by the gate, the feeds, the setup and the link to HQ.
  Layer.provide(ZeropsSignInsModule.layer),
  // Each attempt at a sign-in, written by the login walker and told to HQ by the link.
  Layer.provide(ZeropsSignInAttemptsModule.layer),
  // Whether the Mate is automated, as HQ says over the link: one instance, read by the gate, the
  // logins and the tasks.
  Layer.provideMerge(ZeropsAutomationModule.layer),
  // The setup's wait for the stand-up, settled by the setup and read by the tasks: one instance.
  Layer.provide(ZeropsStandUpReceiptModule.layer),
);

export const ZeropsLayerLive = liveLayer;
