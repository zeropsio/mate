/**
 * The thread commands a conversation's view already sends — start a turn, interrupt it, answer an
 * approval or a question, dismiss a question, set the model, effort, agent, runtime or plan
 * mode — through the account's engine operations, once the Mate's door named an engine protocol
 * this build speaks. The view keeps its calls.
 *
 * @module data/engineCommands
 */
import {
  ChatFileAttachment,
  ChatImageAttachment,
  ENGINE_SEND_CONTEXT_LIMITS,
  OrchestrationDispatchCommandError,
  RunId,
  type MessageAbout,
  type ConversationHeader,
  type ClientOrchestrationCommand,
  type DispatchResult,
  type ModelCapabilities,
  type ModelSelection,
  type ProviderOptionDescriptor,
  type ProviderOptionSelection,
  type ServerProvider,
} from "@t3tools/contracts";
import { messageKey } from "@t3tools/shared/engineItems";
import { resolveSelectableModel } from "@t3tools/shared/model";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as SubscriptionRef from "effect/SubscriptionRef";
import type { AtomRegistry } from "effect/reactivity";

import type { PreparedConnection } from "../connection/model.ts";
import { EnvironmentSupervisor } from "../connection/supervisor.ts";
import { EnvironmentRpcUnavailableError } from "../rpc/client.ts";
import {
  MateEngineUnsupported,
  engineRouteOf,
  mateEngineHostAtom,
  type MateEngineHost,
} from "./engineHost.ts";
import { engineConversationId } from "./families/mateEngine.ts";
import { EngineOperationFailed } from "./operations/executors/mateEngine.ts";
import type { EngineAcceptance } from "./operations/mateEngine.ts";
import {
  ENGINE_UPDATE_WORDS,
  engineSteerTarget,
  engineRunSeen,
  engineStopTarget,
} from "./projections/mateEngine.ts";
import { fitContextLine } from "./projections/agentContext.ts";
import { readsOfState } from "./store.ts";
import { engineResendId, engineSteerMissed } from "@t3tools/shared/engineItems";

type Command<T extends ClientOrchestrationCommand["type"]> = Omit<
  Extract<ClientOrchestrationCommand, { readonly type: T }>,
  "type" | "commandId" | "createdAt"
> & {
  /** The id its press made before it waited for the Mate (`useMateAct`): the operation's own. */
  readonly commandId?: string;
};

/**
 * The engine's operation, its acceptance answered as the dispatch the view awaits; refused at once
 * when the Mate and this build speak no common protocol, and unavailable until its door answers.
 */
export function viaEngine(
  registry: AtomRegistry.AtomRegistry,
  environmentId: string,
  engine: (
    host: MateEngineHost,
    peer: Pick<PreparedConnection, "sendInto">,
  ) => Effect.Effect<EngineAcceptance, EngineOperationFailed>,
): Effect.Effect<
  DispatchResult,
  OrchestrationDispatchCommandError | EnvironmentRpcUnavailableError | MateEngineUnsupported,
  EnvironmentSupervisor
> {
  return Effect.gen(function* () {
    const supervisor = yield* EnvironmentSupervisor;
    const prepared = yield* SubscriptionRef.get(supervisor.prepared);
    const route = Option.isSome(prepared)
      ? engineRouteOf(prepared.value)
      : { kind: "unknown" as const };
    if (Option.isNone(prepared) || route.kind === "unknown")
      return yield* Effect.fail(
        new EnvironmentRpcUnavailableError({
          environmentId: environmentId as never,
          message: "This Mate is not connected yet.",
        }),
      );
    if (route.kind === "update")
      return yield* Effect.fail(new MateEngineUnsupported({ message: ENGINE_UPDATE_WORDS }));
    const host = registry.get(mateEngineHostAtom);
    if (host === null)
      return yield* Effect.fail(
        new EnvironmentRpcUnavailableError({
          environmentId: environmentId as never,
          message: "This account is not ready to talk to the Mate yet.",
        }),
      );
    const accepted = yield* engine(host, prepared.value).pipe(
      Effect.mapError((failure) =>
        failure.outcome === "unsent"
          ? new EnvironmentRpcUnavailableError({
              environmentId: environmentId as never,
              message: failure.message,
            })
          : new OrchestrationDispatchCommandError({ message: failure.message, cause: failure }),
      ),
    );
    return { sequence: accepted.seq } as DispatchResult;
  });
}

const isDispatchFailure = Schema.is(OrchestrationDispatchCommandError);
const isEngineFailure = Schema.is(EngineOperationFailed);

/**
 * The engine's own code for a refusal `viaEngine` answered (`run-ended`, `stop-already-asked`),
 * read from the failure a command settled with; `null` for any other failure.
 */
export function engineRefusalCode(failure: unknown): string | null {
  if (!isDispatchFailure(failure)) return null;
  const cause: unknown = failure.cause;
  return isEngineFailure(cause) ? (cause.code ?? null) : null;
}

const isUnavailable = Schema.is(EnvironmentRpcUnavailableError);

/**
 * Whether a command's failure is the connection's and no answer of the engine: it never left, or
 * its answer never came. Sent again with its own ids, the engine takes it once.
 */
export function engineGaveNoAnswer(failure: unknown): boolean {
  if (isUnavailable(failure)) return true;
  return (
    isDispatchFailure(failure) &&
    isEngineFailure(failure.cause) &&
    failure.cause.outcome !== "refused"
  );
}

/**
 * A picture already in the Mate's asset store, or a file already uploaded: the engine takes
 * pictures by reference and files by their upload id only.
 */
const isReferenced = Schema.is(Schema.Union([ChatImageAttachment, ChatFileAttachment]));

/** The words of a message as `engineStartTurn` sends them (`messageKey`). */
export const turnMessageKey = (message: {
  readonly text: string;
  readonly attachments: ReadonlyArray<unknown>;
  readonly about: MessageAbout | undefined;
}) =>
  messageKey({
    text: message.text,
    attachments: message.attachments.filter(isReferenced),
    ...(message.about === undefined ? {} : { about: message.about }),
  });

const PICTURES_BY_REFERENCE =
  "Pictures reach this Mate once they are uploaded; send the words, then the pictures again.";

/**
 * The settings a message carries to the engine: a new conversation's agent and mode as created,
 * else exactly what the person changed in the composer at submission (`changed`), as given: no
 * comparison with what the conversation holds by the time it runs, so a send queued behind
 * another change never turns a stale value into one. Of two changes to one field the later
 * wins. A message with no change (the jump box, a resend) carries none.
 */
const turnSettingsOf = (
  host: MateEngineHost,
  environmentId: string,
  input: Parameters<typeof engineStartTurn>[1],
  capabilitiesOf: (selection: ModelSelection) => ModelCapabilities | null,
) => {
  const created = input.bootstrap?.createThread;
  if (created !== undefined)
    return { on: agentAskedOf(created.modelSelection), runtimeMode: created.runtimeMode };
  const changed = input.changed;
  if (changed === undefined) return undefined;
  const selection = changed.modelSelection;
  const change =
    selection === undefined
      ? null
      : agentChangeOf(host, environmentId, input.threadId, selection, capabilitiesOf);
  // The pick as an ask (the same instance's options as changes over its defaults); one the
  // conversation already holds still goes, so the later of two changes wins.
  const on =
    selection === undefined
      ? undefined
      : change === "closed" || change === null
        ? agentAskedOf(selection)
        : change.on;
  const settings = {
    ...(on === undefined ? {} : { on }),
    ...(changed.runtimeMode === undefined ? {} : { runtimeMode: changed.runtimeMode }),
  };
  return Object.keys(settings).length === 0 ? undefined : settings;
};

const agentAskedOf = (selection: ModelSelection) => ({
  instanceId: selection.instanceId,
  model: selection.model,
  ...(selection.options === undefined ? {} : { options: selection.options }),
});

/**
 * A turn's start as the engine's send or steer: the message's own id is the command id. A send
 * carries its files and pictures, and its interaction mode with it (the engine keeps no
 * thread-wide mode). The Mate applies the person's changes in the message's own step.
 */
export const engineStartTurn =
  (
    environmentId: string,
    input: Command<"thread.turn.start"> & {
      readonly changed?: {
        readonly modelSelection?: ModelSelection;
        readonly runtimeMode?: Command<"thread.turn.start">["runtimeMode"];
      };
    },
    capabilitiesOf: (selection: ModelSelection) => ModelCapabilities | null = () => null,
  ) =>
  (host: MateEngineHost, peer: Pick<PreparedConnection, "sendInto"> = {}) =>
    Effect.gen(function* () {
      const attachments = input.message.attachments.filter(isReferenced);
      if (attachments.length !== input.message.attachments.length)
        return yield* Effect.fail(
          new EngineOperationFailed({ outcome: "refused", message: PICTURES_BY_REFERENCE }),
        );
      const settings = turnSettingsOf(host, environmentId, input, capabilitiesOf);
      const target = { environmentId, conversationId: input.threadId };
      // What the agent hears with the words that the person did not type (what merged, the vault's
      // key names): the engine tells it in front of them, and the record keeps the words alone.
      // Fitted to the engine's bound, so context never makes the send fail.
      const lines = (input.agentNotes ?? [])
        .map(fitContextLine)
        .filter((line) => line.length > 0)
        .slice(0, ENGINE_SEND_CONTEXT_LIMITS.lines);
      const context = lines.length === 0 ? {} : { context: lines };
      const asked = input.queued === true ? ("queue" as const) : ("auto" as const);
      const into = peer.sendInto === true ? { into: asked } : {};
      const send = (commandId: string) =>
        host.operations.send({
          ...target,
          text: input.message.text,
          ...context,
          attachments,
          ...(input.interactionMode === "plan" ? { interactionMode: "plan" as const } : {}),
          ...(input.fromPanel === true ? { fromPanel: true as const } : {}),
          ...(input.forBoard === true ? { forBoard: true as const } : {}),
          ...(input.fromCall === true ? { fromCall: true as const } : {}),
          ...(input.about === undefined ? {} : { about: input.about }),
          ...(input.continues === undefined ? {} : { continues: RunId.make(input.continues) }),
          ...(input.taken === undefined ? {} : { taken: input.taken }),
          ...(settings === undefined ? {} : { settings }),
          ...into,
          commandId,
        });
      // The Mate decides as it takes the message: a run that ends meanwhile costs it no second id.
      if (peer.sendInto === true) return yield* send(input.message.messageId);
      // A Mate from before that: into the run that works, as V1 sends a message into its running turn, its pictures and files
      // with it where the session's steer carries them; else, for a plan (the run keeps the mode it
      // began in) and for a message the person queued, as the next run: the conversation holds it
      // whatever becomes of the tab that queued it.
      // A taken task's brief is a turn of its own: never steered into a run, queued behind one; so
      // is a press that goes on with the run that broke off.
      const ownTurn = input.taken !== undefined || input.continues !== undefined;
      const steered =
        input.interactionMode !== "plan" && input.queued !== true && !ownTurn
          ? engineSteerTarget(readsOfState(host.store.state()), target, attachments.length > 0)
          : null;
      if (steered === null) return yield* send(input.message.messageId);
      return yield* host.operations
        .steer({
          ...target,
          runId: steered,
          text: input.message.text,
          ...context,
          ...(attachments.length === 0 ? {} : { attachments }),
          ...(input.about === undefined ? {} : { about: input.about }),
          ...(input.fromPanel === true ? { fromPanel: true as const } : {}),
          ...(input.forBoard === true ? { forBoard: true as const } : {}),
          ...(input.fromCall === true ? { fromCall: true as const } : {}),
          ...(settings === undefined ? {} : { settings }),
          commandId: input.message.messageId,
        })
        .pipe(
          // The run ended (or its session changed) before the steer arrived: as V1 starts a new turn,
          // the message goes as the next run — never refused as if it were a Stop.
          Effect.catchIf(
            (failure) => failure.outcome === "refused" && engineSteerMissed(failure.code),
            () => send(engineResendId(input.message.messageId)),
          ),
        );
    });

/** A Stop's input: the conversation's Stop names the turn it drew (`expectTurnId`). */
export type InterruptConversationInput = Command<"thread.turn.interrupt"> & {
  readonly expectTurnId?: string;
  /** The runs of the person's words the control drew waiting, and gives back. */
  readonly waiting?: ReadonlyArray<string>;
};

/**
 * Stop names the turn the view draws (a card); the engine stops the run that works on it. A
 * conversation's Stop names the turn it drew as `expectTurnId`: the engine refuses it once a turn
 * begun after that one runs, so a Stop delayed on the link never stops the next turn another device
 * began. One that lists the waiting words names the very run its person saw on that card, as a
 * message that waited may go on under it.
 */
export const engineInterruptTurn =
  (environmentId: string, input: InterruptConversationInput) => (host: MateEngineHost) => {
    const key = { environmentId, conversationId: input.threadId };
    const seen = (card: string) =>
      input.waiting === undefined
        ? card
        : engineRunSeen(readsOfState(host.store.state()), key, card);
    return host.operations.stop({
      ...key,
      ...(input.expectTurnId === undefined || input.turnId !== undefined
        ? {}
        : { expectTurnId: seen(input.expectTurnId) }),
      ...(input.waiting === undefined || input.turnId !== undefined
        ? {}
        : { waiting: input.waiting }),
      ...(input.turnId === undefined
        ? {}
        : {
            runId: engineStopTarget(readsOfState(host.store.state()), key, input.turnId),
          }),
    });
  };

/** Stops one piece of the agent's work, by its item, where the item says it can (`stoppable`). */
export const engineStopWork =
  (environmentId: string, input: { readonly threadId: string; readonly work: string }) =>
  (host: MateEngineHost) =>
    host.operations.stop({
      environmentId,
      conversationId: input.threadId,
      work: input.work,
    });

/** Take it back: the person's message still waiting in its run goes back to them, unsent. */
/**
 * With `itemId`: takes back the person's message a Stop left unread in run `runId`; its words
 * come back to the composer, to change or send again (an engine before `TakeBack` reads it as
 * the run's Withdraw, refused).
 */
export const engineWithdrawMessage =
  (
    environmentId: string,
    input: {
      readonly threadId: string;
      readonly runId: string;
      readonly itemId?: string;
      /** The press's own: asked again under it, the Mate says what became of that press. */
      readonly commandId?: string;
    },
  ) =>
  (host: MateEngineHost) =>
    host.operations.stop({
      environmentId,
      conversationId: input.threadId,
      runId: input.runId,
      withdraw: true,
      ...(input.itemId === undefined ? {} : { itemId: input.itemId }),
      ...(input.commandId !== undefined ? { commandId: input.commandId } : {}),
    });

/**
 * The notice's Continue: the work a usage limit holds tries the provider now; `on`: on another
 * agent or model, which the Mate picks in the same step.
 */
export const engineContinueAfterLimit =
  (
    environmentId: string,
    input: {
      readonly threadId: string;
      readonly on?: Parameters<MateEngineHost["operations"]["continue"]>[0]["on"];
    },
  ) =>
  (host: MateEngineHost) =>
    host.operations.continue({
      environmentId,
      conversationId: input.threadId,
      ...(input.on === undefined ? {} : { on: input.on }),
    });

export const engineSetArchived =
  (
    environmentId: string,
    input: Command<"thread.archive"> | Command<"thread.unarchive">,
    archived: boolean,
  ) =>
  (host: MateEngineHost) =>
    host.operations.setArchived({ environmentId, conversationId: input.threadId, archived });

const DECISION_WORDS: Readonly<Record<string, string>> = {
  accept: "Approved",
  // How far a standing grant reaches is the Mate's to say, where its agent told it.
  acceptForSession: "Always allowed",
  acceptAlways: "Always allowed",
  decline: "Declined",
  cancel: "Cancelled",
};

export const engineRespondToApproval =
  (environmentId: string, input: Command<"thread.approval.respond">) => (host: MateEngineHost) =>
    host.operations.answer({
      environmentId,
      conversationId: input.threadId,
      requestId: input.requestId,
      answer: { kind: "approval", decision: input.decision },
      summary: DECISION_WORDS[input.decision] ?? input.decision,
      ...(input.commandId === undefined ? {} : { commandId: input.commandId }),
    });

/** A question's answer: its words and the pictures attached to each question, by reference. */
export const engineRespondToUserInput =
  (environmentId: string, input: Command<"thread.user-input.respond">) => (host: MateEngineHost) =>
    host.operations.answer({
      environmentId,
      conversationId: input.threadId,
      requestId: input.requestId,
      answer: {
        kind: "input",
        answers: input.answers,
        ...(input.attachmentsByQuestionId === undefined
          ? {}
          : { attachmentsByQuestionId: input.attachmentsByQuestionId }),
      },
      summary: "Answered",
      ...(input.fromCall === true ? { fromCall: true as const } : {}),
      ...(input.commandId === undefined ? {} : { commandId: input.commandId }),
    });

/** How a value the Mate asked the person for ended, on its card: never the value. */
export interface VaultAskAnswerInput {
  readonly threadId: string;
  readonly requestId: string;
  readonly outcome: "saved" | "declined";
  /** Declined, the value written empty for good; an older Mate reads a plain decline. */
  readonly empty?: true;
  /**
   * A secret for stage or production: the project it was written to, which the engine checks is
   * the one it asked for, and a service that did not restart afterwards.
   */
  readonly projectId?: string;
  /** The services the card restarted after the save, and one that did not restart. */
  readonly restarted?: ReadonlyArray<string>;
  readonly notRestarted?: { readonly hostname: string; readonly reason: string };
}

/**
 * A value asked of the person, answered: the outcome alone. The engine words the record itself,
 * so the summary sent is only the outcome's name.
 */
export const engineAnswerVaultAsk =
  (environmentId: string, input: VaultAskAnswerInput) => (host: MateEngineHost) =>
    host.operations.answer({
      environmentId,
      conversationId: input.threadId,
      requestId: input.requestId,
      answer: {
        kind: "secret",
        outcome: input.outcome,
        ...(input.empty === true ? { empty: true as const } : {}),
        ...(input.projectId === undefined ? {} : { projectId: input.projectId }),
        ...(input.restarted === undefined || input.restarted.length === 0
          ? {}
          : { restarted: input.restarted.slice(0, 32).map((name) => name.slice(0, 64)) }),
        ...(input.notRestarted === undefined ? {} : { notRestarted: input.notRestarted }),
      },
      summary: input.outcome,
    });

/**
 * Where the person keeps the code of an origin the Mate asked about, picked on its card: never a
 * token. `connected`: on GitHub, mounted through the organization's GitHub app; `declined`: in
 * Mate, GitHub only followed — the words every Mate server takes.
 */
export interface OriginAskAnswerInput {
  readonly threadId: string;
  readonly requestId: string;
  readonly outcome: "connected" | "declined";
}

/**
 * An answer to a question the engine holds open no more: its Mate settled it, or it was answered
 * elsewhere (HQ also tells the Mate). The person's answer stands, so it ends well.
 */
const unlessSettled = (answer: Effect.Effect<EngineAcceptance, EngineOperationFailed>) =>
  Effect.catch(answer, (failure) =>
    failure.code === "unknown-request" ? Effect.succeed({ seq: 0 }) : Effect.fail(failure),
  );

/**
 * An origin asked of the person, answered: the pick alone — the person's client mounted it in HQ
 * itself. The engine words the record, so the summary sent is only the outcome's name.
 */
export const engineAnswerOriginAsk =
  (environmentId: string, input: OriginAskAnswerInput) => (host: MateEngineHost) =>
    host.operations
      .answer({
        environmentId,
        conversationId: input.threadId,
        requestId: input.requestId,
        answer: { kind: "origin", outcome: input.outcome },
        summary: input.outcome,
      })
      .pipe(unlessSettled);

/**
 * How a repository the Mate asked to connect to GitHub ended, on its card: `connected`, at the
 * GitHub address HQ now shows as its remote (the card connected it itself); `declined`, not now.
 * Never a token.
 */
export type MirrorAskAnswerInput = {
  readonly threadId: string;
  readonly requestId: string;
} & ({ readonly outcome: "connected"; readonly url: string } | { readonly outcome: "declined" });

/** A repository asked to be connected to GitHub, answered: the outcome and, connected, its address. */
export const engineAnswerMirrorAsk =
  (environmentId: string, input: MirrorAskAnswerInput) => (host: MateEngineHost) =>
    host.operations
      .answer({
        environmentId,
        conversationId: input.threadId,
        requestId: input.requestId,
        answer:
          input.outcome === "connected"
            ? { kind: "mirror", outcome: "connected", url: input.url }
            : { kind: "mirror", outcome: "declined" },
        summary: input.outcome,
      })
      .pipe(unlessSettled);

/**
 * How a change the Mate asked to send to GitHub ended, on its card: `sent`, with the address of
 * the pull request HQ's send opened or kept and the change's commit it sent; `declined`, not now.
 * Never a token.
 */
export type GithubSendAskAnswerInput = {
  readonly threadId: string;
  readonly requestId: string;
} & (
  | { readonly outcome: "sent"; readonly url: string; readonly head: string }
  | { readonly outcome: "declined" }
);

/** A change asked to be sent to GitHub, answered: the outcome and, sent, its pull request. */
export const engineAnswerGithubSendAsk =
  (environmentId: string, input: GithubSendAskAnswerInput) => (host: MateEngineHost) =>
    host.operations
      .answer({
        environmentId,
        conversationId: input.threadId,
        requestId: input.requestId,
        answer:
          input.outcome === "sent"
            ? { kind: "github-send", outcome: "sent", url: input.url, head: input.head }
            : { kind: "github-send", outcome: "declined" },
        summary: input.outcome,
      })
      .pipe(unlessSettled);

/**
 * The tab answers a decline or a put for another Mate. HQ delivers puts that name the ask.
 */
export type BoardAskAnswerInput = {
  readonly threadId: string;
  readonly requestId: string;
} & ({ readonly outcome: "put"; readonly taskId: string } | { readonly outcome: "declined" });

export const engineAnswerBoardAsk =
  (environmentId: string, input: BoardAskAnswerInput) => (host: MateEngineHost) =>
    host.operations.answer({
      environmentId,
      conversationId: input.threadId,
      requestId: input.requestId,
      answer:
        input.outcome === "declined"
          ? { kind: "board", outcome: "declined" }
          : { kind: "board", outcome: "put", taskId: input.taskId },
      summary: input.outcome,
    });

/** A question closed unanswered: the engine takes it only when its agent does not wait on it. */
export const engineDismissUserInput =
  (environmentId: string, input: Command<"thread.user-input.dismiss">) => (host: MateEngineHost) =>
    host.operations.dismiss({
      environmentId,
      conversationId: input.threadId,
      requestId: input.requestId,
    });

const refused = (message: string) =>
  Effect.fail(new EngineOperationFailed({ outcome: "refused", message }));

/** An option left out is the driver's default: a select's default choice, a switch off. */
const defaultOf = (descriptor: ProviderOptionDescriptor): string | boolean | undefined =>
  descriptor.type === "boolean"
    ? (descriptor.currentValue ?? false)
    : (descriptor.currentValue ?? descriptor.options.find((choice) => choice.isDefault)?.id);

type OptionValue = ProviderOptionSelection["value"];

/** Each option's value as the agent runs it: one left out is the driver's default for the model. */
const optionValuesOf = (
  capabilities: ModelCapabilities | null | undefined,
  options: ReadonlyArray<ProviderOptionSelection> | undefined,
) => {
  const values = new Map<string, OptionValue | undefined>(
    (capabilities?.optionDescriptors ?? []).map((descriptor) => [
      descriptor.id,
      defaultOf(descriptor),
    ]),
  );
  for (const option of options ?? []) values.set(option.id, option.value);
  return values;
};

/**
 * The option ids a selection really changes on the agent a conversation runs: an option either
 * side leaves out is the driver's default for the model, and their order means nothing. Without
 * the model's capabilities only what both sides spell out can be judged the same.
 */
function changedModelOptionIds(
  capabilities: ModelCapabilities | null | undefined,
  current: ReadonlyArray<ProviderOptionSelection> | undefined,
  next: ReadonlyArray<ProviderOptionSelection> | undefined,
): ReadonlyArray<string> {
  const before = optionValuesOf(capabilities, current);
  const after = optionValuesOf(capabilities, next);
  return [...new Set([...before.keys(), ...after.keys()])].filter(
    (id) => before.get(id) !== after.get(id),
  );
}

/** The current options with the changed ones set to the values the next selection runs. */
const withChanges = (
  capabilities: ModelCapabilities | null | undefined,
  current: ReadonlyArray<ProviderOptionSelection> | undefined,
  next: ReadonlyArray<ProviderOptionSelection> | undefined,
  changed: ReadonlyArray<string>,
): ReadonlyArray<ProviderOptionSelection> => {
  const after = optionValuesOf(capabilities, next);
  return [
    ...(current ?? []).filter((option) => !changed.includes(option.id)),
    ...changed.flatMap((id) => {
      const value = after.get(id);
      return value === undefined ? [] : [{ id, value }];
    }),
  ];
};

/** What a selection's model takes, as the Mate's providers report it; null until they are read. */
export function modelCapabilitiesIn(
  providers: ReadonlyArray<ServerProvider> | null,
  selection: ModelSelection,
): ModelCapabilities | null {
  const provider = providers?.find((candidate) => candidate.instanceId === selection.instanceId);
  if (provider === undefined) return null;
  const slug = resolveSelectableModel(provider.driver, selection.model, provider.models);
  return provider.models.find((model) => model.slug === slug)?.capabilities ?? null;
}

export const ENGINE_BRANCH_REFUSAL =
  "Switching to a branch in another copy of this Mate's code isn't something this Mate's engine takes yet.";

/**
 * A thread's metadata on an engine conversation: its title is never sent (the engine generates
 * none; the menu's subject is the person's latest message), another agent goes as the engine's
 * agent pick (the engine refuses one it cannot run the conversation on, in V1's words), a model or
 * an option really changed on the agent it runs as the engine's model switch, and a branch or
 * worktree — which the engine does not take — is refused in words. An option either side leaves
 * out is the driver's default: an unchanged selection sends nothing.
 */
export const engineUpdateMetadata =
  (
    environmentId: string,
    input: Command<"thread.meta.update">,
    capabilitiesOf: (selection: ModelSelection) => ModelCapabilities | null = () => null,
  ) =>
  (host: MateEngineHost): Effect.Effect<EngineAcceptance, EngineOperationFailed> => {
    if (
      input.branch !== undefined ||
      input.worktreePath !== undefined ||
      input.expectedBranch !== undefined ||
      input.expectedWorktreePath !== undefined ||
      input.linkedPullRequest !== undefined
    )
      return refused(ENGINE_BRANCH_REFUSAL);
    const selection = input.modelSelection;
    if (selection === undefined) return Effect.succeed({ seq: 0 });
    const change = agentChangeOf(host, environmentId, input.threadId, selection, capabilitiesOf);
    if (change === "closed") return refused("Open this conversation before changing its model.");
    if (change === null) return Effect.succeed({ seq: 0 });
    const target = { environmentId, conversationId: input.threadId };
    return change.assigns
      ? host.operations.assignAgent({ ...target, ...change.on })
      : host.operations.switchModel({
          ...target,
          model: change.on.model,
          ...(change.on.options === undefined ? {} : { options: change.on.options }),
        });
  };

/** An engine conversation's header as this client holds it: `null` while it is not open. */
const headerOf = (host: MateEngineHost, environmentId: string, threadId: string) => {
  const conversation = host.store
    .state()
    .facts.get(
      `mateEngineConversation:${engineConversationId({ environmentId, conversationId: threadId })}`,
    )?.content;
  return conversation?.kind === "value"
    ? (conversation.value as { readonly header: ConversationHeader }).header
    : null;
};

/**
 * What a person's model selection changes on an engine conversation: another agent (`assigns`),
 * a model or an option really changed on the agent it runs (only what changed, so the engine's
 * session never reopens for an option left as it was), nothing (`null`), or unknown while the
 * conversation is not open (`closed`). An option either side leaves out is the driver's default.
 */
const agentChangeOf = (
  host: MateEngineHost,
  environmentId: string,
  threadId: string,
  selection: ModelSelection,
  capabilitiesOf: (selection: ModelSelection) => ModelCapabilities | null,
) => {
  const header = headerOf(host, environmentId, threadId);
  if (header === null) return "closed" as const;
  const agent = header.agent;
  if (agent === null || selection.instanceId !== agent.instanceId)
    return {
      assigns: true,
      on: {
        instanceId: selection.instanceId,
        model: selection.model,
        ...(selection.options === undefined ? {} : { options: selection.options }),
      },
    };
  const capabilities = capabilitiesOf(selection);
  const changed = changedModelOptionIds(capabilities, agent.options, selection.options);
  if (selection.model === (header.model ?? agent.model ?? null) && changed.length === 0)
    return null;
  return {
    assigns: false,
    on: {
      instanceId: agent.instanceId,
      model: selection.model,
      ...(changed.length === 0
        ? {}
        : { options: withChanges(capabilities, agent.options, selection.options, changed) }),
    },
  };
};

/** How freely the agent works, set on the engine conversation: it applies from the next run on. */
export const engineSetRuntimeMode =
  (environmentId: string, input: Command<"thread.runtime-mode.set">) => (host: MateEngineHost) =>
    host.operations.setRuntimeMode({
      environmentId,
      conversationId: input.threadId,
      runtimeMode: input.runtimeMode,
    });
