import type { HqServiceDeletion } from "@t3tools/contracts";
import type { MergeChangePin } from "@t3tools/shared/hqChanges";
import type { HqDeliveryAnswer } from "@t3tools/shared/hqDeploys";
import { hqOffer } from "@t3tools/shared/hqOffers";
import { hqNavigation, hqEnvironmentOffers } from "../../projections/hqNavigation.ts";
import { hqAwayAnswer, hqLineOf } from "../../projections/hqLink.ts";
import { releasesNow } from "../../projections/placeOperations.ts";
import { readsOfState, type AccountStore } from "../../store.ts";
import { sameValue } from "../../projections/equal.ts";
import {
  HQ_GIT_OPERATION_VERBS,
  isHqGitTargetIntent,
  needsGitCandidate,
  type HqGitTargetIntent,
  type HqGitCandidateIntent,
} from "../hqGitTargets.ts";
import type { Operations } from "../coordinator.ts";
/**
 * HQ as the owner of the operations it executes: each kind's write through the organization's
 * official HQ, its answer the receipt. A write whose answer was lost — HQ's client could not read
 * back whether it was made — may have been made: uncertain, never sent again blindly. A refusal
 * keeps what HQ said; HQ unreachable took nothing.
 *
 * A creation's writes (`hqWrites.ts`) HQ answers at once, and keeps no request id for: a lost
 * answer is resolved by the kind's effect handles in HQ's navigation. A `409` is HQ's refusal,
 * never a lost answer.
 *
 * @module data/operations/executors/hq
 */
import * as Effect from "effect/Effect";
import type { HqWriteCommit } from "@t3tools/shared/hqStream";

import { releaseAct } from "../../../zerops/appOffers.ts";
import type { ReleaseGate } from "../../../zerops/release.ts";
import { HqError, type HqApi } from "../../../zerops/hq/client.ts";
import {
  birthRefusalWords,
  chatLinkRefusalWords,
  HQ_NOT_OPEN,
  mergersRefusalWords,
  outsideProductionRefusalWords,
} from "../../../zerops/hq/refusals.ts";
import { HQ_PROTOCOL_MISMATCH, hqProtocolOf, supportsHqCore } from "../../families/hqProtocol.ts";
import { observeCredentialId, observeRequestScope } from "../../families/hqObserveCredential.ts";
import { commitOwn } from "../../adapters/hqSettingsReads.ts";
import type { OperationIntent, OperationReceipt, OperationResult } from "../../model.ts";
import type { StreamFault } from "../../streamMachine.ts";
import type { OperationExecutor, SubmissionFault, UncertainAcceptance } from "../coordinator.ts";
import { REVEAL_UNRECORDABLE, PROPOSAL_DECIDED_ELSEWHERE, type HqChiefIntent } from "../hqChief.ts";
import type { HqVaultRestartsIntent } from "../hqVaultRestarts.ts";
import type { HqWriteIntent } from "../hqWrites.ts";

import {
  changeHandle,
  environmentHandle,
  FLOW_WRITE_KINDS,
  isChangePress,
  isSeenRelease,
  type ChangePressIntent,
  type FlowWriteIntent,
  type SeenReleaseIntent,
} from "../flowWrites.ts";
import type { VaultReceipt } from "./vaultWrites.ts";
import { failureWords } from "@t3tools/shared/failureWords";

/** The flow's writes HQ executes, as its client sends them. */
type FlowWrites = Pick<
  HqApi,
  | "releaseSeen"
  | "rollbackSeen"
  | "redeploy"
  | "addService"
  | "pushTagAgain"
  | "acceptRevision"
  | "stopAutomaticMerge"
  | "resumeDraftRule"
  | "stopPreviewBuild"
  | "rebuildVersion"
  | "mergeReviewedChange"
  | "askVersionMerge"
  | "takeBackVersionMergeAsk"
  | "declineVersionMergeAsk"
  | "sendBack"
  | "closeReviewedChange"
  | "wakePreviews"
> & {
  readonly release: (
    ...input: Parameters<HqApi["release"]>
  ) => Promise<Awaited<ReturnType<HqApi["release"]>> & { readonly delivery?: HqDeliveryAnswer }>;
};

/** The writes HQ executes, as its client sends them. */
export type HqWrites = Pick<
  HqApi,
  | "settlePress"
  | "answerKeptGit"
  | "createBirth"
  | "continueOperation"
  | "endOperation"
  | "startMateDeletion"
  | "startMateRestart"
  | "startVaultRestarts"
  | "markRestartsWritten"
  | "markRestartsUnwritten"
  | "startMatePower"
  | "startMateRename"
  | "startProductionRemoval"
  | "startStageRemoval"
  | "startAppDeletion"
  | "startEnvironment"
  | "startDeployKey"
  | "startPutLive"
  | "startProjectMove"
  | "startAppRename"
  | "deleteBirth"
  | "acknowledgeBirthDeletion"
  | "establishZcpAuthorization"
  | "takeChatLink"
  | "connectAssistant"
  | "removeAssistant"
  | "setAssistantsAllowed"
  | "claimMate"
  | "askReadAccess"
  | "closeReadAccess"
  | "askRelease"
  | "takeBackReleaseAsk"
  | "declineReleaseAsks"
  | "startAccessChanges"
  | "deleteAccessChange"
  | "handOver"
  | "setChief"
  | "decideProposal"
  | "approveProposal"
  | "setMergers"
  | "setNewWorkStart"
  | "setDropDeletesBranch"
  | "setOutsideProduction"
  | "recordReveal"
  | "recordVaultChange"
  | "recordAddressChange"
  | "startConnect"
  | "startFollows"
  | "unfollowRepoUpstream"
  | "checkRepoRemote"
  | "deleteRepo"
  | "setRepoCap"
  | "gitTargetWrite"
  | "gitTargetReceipt"
  | "setFollow"
  | "updateMate"
  | "setMateAsks"
  | "answerMateServices"
  | "updateMateStage"
  | "setStageRule"
  | "setStageSource"
  | "updateStage"
  | "setAutoUpdatePolicy"
  | "savePersonaTemplate"
  | "deletePersonaTemplate"
  // The question a service's deletion asks right before Zerops deletes it.
  | "serviceDeletion"
> &
  FlowWrites;

interface HqExecutor extends OperationExecutor {
  readonly reportAddressChange: (
    id: string,
    intent: Extract<
      OperationIntent,
      {
        kind:
          | "enable-subdomain-access"
          | "disable-subdomain-access"
          | "add-domain"
          | "remove-domain";
      }
    >,
  ) => Promise<void>;
  /** Sends a base repair to the Mate once the press has passed the same gate as an HQ write. */
  readonly sendBaseRepair: (orgId: string, askMate: () => void) => string | undefined;
  /** What a Vault write at Zerops waits for; with no HQ open there is no receipt, so it is refused. */
  readonly vaultReceipt: VaultReceipt;
  /** Whether a service HQ stopped may be deleted now; rejects where HQ gave no answer. */
  readonly serviceDeletion: (
    orgId: string,
    projectId: string,
    serviceId: string,
  ) => Promise<HqServiceDeletion>;
  readonly submitGitCandidate: (
    operations: Operations,
    requestId: string,
    intent: HqGitCandidateIntent,
    token: string,
  ) => Effect.Effect<string>;
  readonly cancelGitCandidate: (requestId: string) => void;
  readonly hasGitCandidate: (requestId: string) => boolean;
  /** Takes a chat account link: its one-time code goes beside the intent, never into it. */
  readonly submitChatLink: (
    operations: Operations,
    requestId: string,
    intent: Extract<OperationIntent, { readonly kind: "take-chat-link" }>,
    code: string,
  ) => Effect.Effect<string>;
}

const ACCOUNT_ENDED = "This Zerops sign-in has ended.";

type HqCore = NonNullable<ReturnType<typeof hqProtocolOf>>;

/**
 * The organization's HQ Core declaration. A press made while the stream re-subscribes waits for
 * the stream to declare it again; the link going away or the account closing ends the wait.
 */
const declaredCore = (store: AccountStore, orgId: string) =>
  Effect.callback<HqCore, StreamFault>((resume) => {
    let settled = false;
    let stop = () => {};
    let stopClose = () => {};
    const end = (answer: Effect.Effect<HqCore, StreamFault>) => {
      if (settled) return;
      settled = true;
      stop();
      stopClose();
      resume(answer);
    };
    const look = () => {
      const read = readsOfState(store.state());
      const core = hqProtocolOf(read, orgId);
      if (core !== null) return end(Effect.succeed(core));
      const away = hqAwayAnswer(hqLineOf(read, orgId));
      if (away !== null)
        end(Effect.fail({ outcome: "definitive-refusal", message: away, writeNotSent: true }));
    };
    stop = store.subscribe(look);
    stopClose = store.onClose(() =>
      end(Effect.fail({ outcome: "definitive-refusal", message: ACCOUNT_ENDED })),
    );
    look();
    return Effect.sync(() => {
      settled = true;
      stop();
      stopClose();
    });
  });

const receipt = (
  requestId: string,
  handle: string,
  result: OperationResult | undefined,
  outcome: OperationReceipt["outcome"],
  committed?: HqWriteCommit["committed"],
): OperationReceipt => ({
  requestId,
  operationId: handle,
  executor: "hq",
  affected: [],
  handles: [handle],
  acceptance: {
    kind: "accepted",
    ...(result === undefined ? {} : { result }),
    ...(committed === undefined ? {} : { committed }),
  },
  outcome,
});
const PENDING: OperationReceipt["outcome"] = { kind: "pending" };

/**
 * A write's answer as its outcome. HQ's refusal (a `409` with or without problems among them) is a
 * refusal that keeps HQ's code, so the press says what moved; only a lost answer may have landed.
 */
const write = <A>(call: () => Promise<A>) =>
  Effect.tryPromise({ try: call, catch: (cause) => faultOf(cause, true) });

function flowWrite(
  requestId: string,
  api: FlowWrites,
  intent: FlowWriteIntent,
): Effect.Effect<OperationReceipt, StreamFault | UncertainAcceptance> {
  switch (intent.kind) {
    case "release":
      return Effect.map(
        write(() =>
          api.release(intent.appId, {
            requestId,
            tag: intent.tag,
            ...(intent.candidateKey === undefined ? {} : { candidateKey: intent.candidateKey }),
            ...(intent.selection === undefined ? {} : { selection: intent.selection }),
            groupHead: intent.groupHead,
            entries: intent.entries,
            ...(intent.planHash === undefined ? {} : { planHash: intent.planHash }),
            ...(intent.shownGaps === undefined ? {} : { shownGaps: intent.shownGaps }),
            ...(intent.productionShape === undefined
              ? {}
              : { productionShape: intent.productionShape }),
            ...(intent.releaseTarget === undefined
              ? {}
              : { target: "zerops", releaseTarget: intent.releaseTarget }),
            ...(intent.git === undefined ? {} : { target: "git", ...intent.git }),
          }),
        ),
        ({ made, deploys, delivery, committed }) =>
          receipt(
            requestId,
            made.tag,
            { tag: made.tag, deploys, ...(delivery === undefined ? {} : { delivery }) },
            PENDING,
            committed,
          ),
      );
    case "roll-back":
      return seenRelease(requestId, api, intent);
    case "redeploy":
      return Effect.map(
        write(() =>
          api.redeploy(intent.appId, intent.environment, {
            requestId,
            service: intent.service,
            sha: intent.sha,
          }),
        ),
        (deploys) => receipt(requestId, environmentHandle(intent), { deploys }, PENDING),
      );
    case "add-service":
      return Effect.map(
        write(() =>
          api.addService(intent.appId, intent.environment, { requestId, service: intent.service }),
        ),
        (deploys) =>
          receipt(
            requestId,
            environmentHandle(intent),
            { deploys },
            { kind: "succeeded", evidence: "The request was answered." },
          ),
      );
    case "push-tag-again":
      return Effect.map(
        Effect.tryPromise({
          try: () => api.pushTagAgain(intent.appId, intent.tag, intent.repo),
          catch: (cause) => faultOf(cause, true),
        }),
        ({ committed, ...answer }) => answered(requestId, intent.appId, answer, committed),
      );
    case "wake-previews":
      return Effect.map(
        write(() => api.wakePreviews(intent.link)),
        () => answered(requestId, changeHandle(intent.link)),
      );
  }
}

const FLOW_KINDS: ReadonlySet<string> = new Set(FLOW_WRITE_KINDS.map(({ kind }) => kind));

/** What a merge, an ask for it and its take-back pin: the version on screen, a recipe change's head. */
const mergePin = (intent: MergeChangePin): MergeChangePin =>
  "expectedVersion" in intent
    ? { expectedVersion: intent.expectedVersion }
    : { expectedHead: intent.expectedHead };

/** HQ holds everything the person saw under the basis, so the press names nothing else. */
const seenRelease = (requestId: string, api: FlowWrites, intent: SeenReleaseIntent) => {
  const press = { requestId, basis: intent.basis };
  return Effect.map(
    write(() =>
      intent.kind === "release"
        ? api.releaseSeen(intent.appId, press)
        : api.rollbackSeen(intent.appId, intent.tag, press),
    ),
    ({ did: { tag }, committed }) =>
      receipt(requestId, tag, { tag, deploys: undefined }, PENDING, committed),
  );
};

function changePress(
  requestId: string,
  api: FlowWrites,
  intent: ChangePressIntent,
): Effect.Effect<OperationReceipt, SubmissionFault> {
  const { kind, link } = intent;
  const handle = changeHandle(link);
  const result = <Answer extends OperationResult & Partial<HqWriteCommit>>(
    call: () => Promise<Answer>,
  ): Effect.Effect<OperationReceipt, SubmissionFault> =>
    Effect.map(write(call), ({ committed, ...answer }) =>
      answered(requestId, handle, answer as OperationResult, committed),
    );
  const committedOnly = (call: () => Promise<Partial<HqWriteCommit> | void>) =>
    Effect.map(write(call), (answer) => answered(requestId, handle, undefined, answer?.committed));
  // Only the reviewed request and the operation's identity cross the HQ boundary.
  switch (kind) {
    case "accept-revision":
      return result(() =>
        api.acceptRevision(link, {
          requestId,
          expectedHeads: intent.expectedHeads,
          expectedText: intent.expectedText,
          wish: intent.wish,
        }),
      );
    case "stop-automatic-merge":
      return committedOnly(() =>
        api.stopAutomaticMerge(link, { requestId, expectedVersion: intent.expectedVersion }),
      );
    case "resume-draft-rule":
      return committedOnly(() => api.resumeDraftRule(link, { requestId }));
    case "stop-preview-build":
      return result(() =>
        api.stopPreviewBuild(
          link,
          "expectedVersion" in intent
            ? { requestId, buildId: intent.buildId, expectedVersion: intent.expectedVersion }
            : {
                requestId,
                buildId: intent.buildId,
                expectedHeads: intent.expectedHeads,
                expectedText: intent.expectedText,
              },
        ),
      );
    case "rebuild-version":
      return result(() =>
        api.rebuildVersion(link, {
          requestId,
          expectedVersion: intent.expectedVersion,
          ...(intent.wish === undefined ? {} : { wish: intent.wish }),
        }),
      );
    case "merge-reviewed-change":
      return Effect.map(
        write(() => api.mergeReviewedChange(link, { requestId, ...mergePin(intent) })),
        ({ committed, ...answer }) =>
          "merge" in answer
            ? receipt(requestId, answer.merge.id, answer, PENDING, committed)
            : answered(requestId, handle, answer, committed),
      );
    case "ask-version-merge":
      return result(() =>
        api.askVersionMerge(link, {
          requestId,
          ...mergePin(intent),
          userIds: intent.userIds,
        }),
      );
    case "take-back-version-merge-ask":
      return result(() => api.takeBackVersionMergeAsk(link, { requestId, ...mergePin(intent) }));
    case "decline-version-merge-ask":
      return result(() => api.declineVersionMergeAsk(link, { requestId, askedAt: intent.askedAt }));
    case "send-back-draft":
      return result(() =>
        api.sendBack(link, {
          requestId,
          ...(intent.note === undefined ? {} : { note: intent.note }),
          expectedHeads: intent.expectedHeads,
          expectedText: intent.expectedText,
        }),
      );
    case "close-reviewed-change": {
      const pin =
        "expectedVersion" in intent
          ? {
              expectedVersion: intent.expectedVersion,
              ...(intent.expectedHeads === undefined || intent.expectedText === undefined
                ? {}
                : { expectedHeads: intent.expectedHeads, expectedText: intent.expectedText }),
            }
          : "expectedHeads" in intent
            ? { expectedHeads: intent.expectedHeads, expectedText: intent.expectedText }
            : { expectedHead: intent.expectedHead };
      return result(() =>
        api.closeReviewedChange(link, {
          requestId,
          ...pin,
          ...(intent.endTask === undefined ? {} : { endTask: intent.endTask }),
        }),
      );
    }
  }
}

function faultOf(cause: unknown, keepCode = false): SubmissionFault {
  const message = failureWords(cause, String(cause));
  if (!(cause instanceof HqError) || cause.kind === "uncertain")
    return { outcome: "uncertain-acceptance", message };
  if (cause.kind === "refused")
    return {
      outcome: "definitive-refusal",
      message,
      ...(cause.problems === undefined ? {} : { problems: cause.problems }),
      ...(cause.change === undefined ? {} : { change: cause.change }),
      ...(cause.recipe === undefined ? {} : { recipe: cause.recipe }),
      ...(keepCode ? { code: cause.reason ?? cause.code } : {}),
      ...(cause.status === 410 && cause.code === "never_arrived" && cause.reason === "never_arrived"
        ? { closed: true as const }
        : {}),
      ...(cause.status === 409 && cause.reason !== "request_reused" ? { kept: true as const } : {}),
    };
  return { outcome: "transient", message };
}

/** HQ's answer to who merges as a fault: its refusal in plain words. */
function mergersFault(cause: unknown): StreamFault | UncertainAcceptance {
  const fault = faultOf(cause, true);
  const words =
    cause instanceof HqError && cause.kind === "refused" ? mergersRefusalWords(cause) : undefined;
  return words === undefined ? fault : { ...fault, message: words };
}

/** HQ's answer to a Create as a fault: its refusal, or its not answering, in the route's own words. */
function birthFault(cause: unknown): StreamFault | UncertainAcceptance {
  const fault = faultOf(cause, true);
  // A stopped Git box says which part does not answer: no other word replaces it.
  if (!(cause instanceof HqError) || cause.kind === "uncertain" || cause.box !== undefined)
    return fault;
  const words = birthRefusalWords(cause);
  return words === undefined ? fault : { ...fault, message: words };
}

/** HQ's answer to the statement as a fault: its refusal in plain words. */
function outsideProductionFault(cause: unknown): StreamFault | UncertainAcceptance {
  const fault = faultOf(cause, true);
  if (!(cause instanceof HqError) || cause.kind !== "refused") return fault;
  const said = outsideProductionRefusalWords(cause);
  return said === undefined ? fault : { ...fault, message: said };
}

/** A take whose code this executor no longer holds: the account changed, or it was sent once already. */
const CHAT_LINK_CODE_GONE = "Open the link Mate sent you again.";

/** HQ's refusal of a chat account link in its own words, where the route has them. */
function chatLinkFault(cause: unknown): StreamFault | UncertainAcceptance {
  const fault = faultOf(cause);
  if (!(cause instanceof HqError) || cause.kind !== "refused") return fault;
  const said = chatLinkRefusalWords(cause);
  return said === undefined ? fault : { ...fault, message: said };
}

/** An HQ that will not record a reveal by this person: someone HQ lets record it reveals it. */
const HQ_REFUSES_REVEAL = "A reveal by you can't be recorded here, so it stays hidden.";

/** A creation's write HQ answered: done, its target the handle. */
const answered = (
  requestId: string,
  target: string,
  result?: OperationResult,
  committed?: HqWriteCommit["committed"],
): OperationReceipt =>
  receipt(
    requestId,
    target,
    result,
    { kind: "succeeded", evidence: "The request was answered." },
    committed,
  );

/** Reject an adapter answer that echoes transient input before it enters an operation receipt. */
function containsCandidate(value: unknown, token: string): boolean {
  if (typeof value === "string") return value.includes(token);
  if (Array.isArray(value)) return value.some((entry) => containsCandidate(entry, token));
  return (
    typeof value === "object" &&
    value !== null &&
    Object.entries(value).some(
      ([key, entry]) => key.includes(token) || containsCandidate(entry, token),
    )
  );
}

export function makeHqExecutor(ports: {
  /** The organization's official HQ, once known; `null` while none is. */
  readonly apiOf: (orgId: string) => HqWrites | null;
  /** Captured account lifetime: an ended sign-in sends nothing, and Git requires a live one. */
  readonly active?: () => boolean;
  /** Required for Git: offers and candidate cleanup share the account store lifetime. */
  readonly gitStore?: AccountStore;
  /** The account store: an acknowledged observe authorization fences status reads begun before. */
  readonly store?: AccountStore;
}): HqExecutor {
  const hqWriteRefusal = (orgId: string) => {
    if (ports.store === undefined || ports.apiOf(orgId) === null) return undefined;
    // A link that has not answered yet is no outage: the write is sent.
    const message = hqAwayAnswer(hqLineOf(readsOfState(ports.store.state()), orgId));
    return message === null
      ? undefined
      : ({ outcome: "definitive-refusal", message, writeNotSent: true } as const);
  };
  const candidates = new Map<string, { readonly intent: HqGitCandidateIntent; token: string }>();
  /** Each chat-link take's code by its request id, until its one send takes it out. */
  const chatLinkCodes = new Map<string, string>();
  let gitClosed = false;
  const cancelGitCandidate = (id: string) => {
    const held = candidates.get(id);
    if (held !== undefined) held.token = "";
    candidates.delete(id);
  };
  ports.gitStore?.onClose(() => {
    gitClosed = true;
    for (const id of candidates.keys()) cancelGitCandidate(id);
  });
  const gitCurrent = (intent: HqGitTargetIntent) =>
    ports.gitStore !== undefined &&
    !gitClosed &&
    ports.active?.() === true &&
    ports.apiOf(intent.orgId) !== null;
  const gitFault = (message: string): StreamFault => ({ outcome: "definitive-refusal", message });
  const gitReceipt = (id: string, said: OperationReceipt): OperationReceipt => {
    if (said.requestId !== id || said.executor !== "hq")
      throw new HqError({
        kind: "uncertain",
        code: "unreadable",
        message: "This Git operation couldn't be confirmed.",
      });
    return said;
  };
  const gateRefusal = (gate: ReleaseGate) => (gate.allowed ? undefined : gate.reason);
  const offerRefusal = (offer: ReturnType<typeof hqOffer>) => {
    if (offer.kind !== "allowed")
      return offer.kind === "refused" ? offer.reason : "This Git operation isn't open to you yet.";
    return undefined;
  };
  const gitWrite = (id: string, intent: HqGitTargetIntent) =>
    Effect.gen(function* () {
      const held = candidates.get(id);
      // Move the candidate out before use; neither retry nor a second execution can recover it.
      let token = held?.token;
      cancelGitCandidate(id);
      if (!gitCurrent(intent))
        return yield* Effect.fail(gitFault("This Zerops sign-in has ended."));
      if (
        needsGitCandidate(intent) &&
        (token === undefined || token === "" || !sameValue(held?.intent, intent))
      )
        return yield* Effect.fail(gitFault("Enter the candidate token again."));
      const read = readsOfState(ports.gitStore!.state());
      const nav = read.derived(hqNavigation, intent.orgId);
      const app = read.fact("hqApp", intent.appId);
      if (app.kind !== "known")
        return yield* Effect.fail(gitFault("This Git operation isn't open to you yet."));
      const can =
        "environmentId" in intent
          ? read.derived(hqEnvironmentOffers, intent)
          : nav.structure?.apps.find((candidate) => candidate.id === intent.appId)?.can;
      const verb = HQ_GIT_OPERATION_VERBS[intent.kind];
      const refused =
        verb === "next-release"
          ? gateRefusal(releaseAct(releasesNow(read, intent.appId)?.next, "review_release"))
          : offerRefusal(hqOffer(can, verb));
      if (refused !== undefined) return yield* Effect.fail(gitFault(refused));
      const api = ports.apiOf(intent.orgId);
      if (api === null) return yield* Effect.fail(gitFault(HQ_NOT_OPEN));
      const releaseClose = ports.gitStore!.onClose(() => {
        token = undefined;
      });
      return yield* Effect.tryPromise({
        try: async () => {
          const said = await api.gitTargetWrite(id, intent, token);
          if (token && containsCandidate(said, token))
            throw new HqError({
              kind: "uncertain",
              code: "unreadable",
              message: "The answer to this Git operation couldn't be trusted.",
            });
          if (!gitCurrent(intent))
            throw new HqError({
              kind: "uncertain",
              code: "closed",
              message: "This Zerops sign-in has ended.",
            });
          return gitReceipt(id, said);
        },
        // Keep proven refusal words, withholding any error that echoes transient input.
        catch: (cause) => {
          const fault = faultOf(cause, true);
          return needsGitCandidate(intent) &&
            (token === undefined || containsCandidate(fault, token))
            ? {
                outcome: fault.outcome,
                message: "The answer to this Git operation couldn't be trusted.",
              }
            : fault;
        },
      }).pipe(
        Effect.ensuring(
          Effect.sync(() => {
            token = undefined;
            releaseClose();
          }),
        ),
      );
    });

  /** A Chief's registration, its token and a proposal's decision: HQ's answer is their end. */
  const chiefWrite = (requestId: string, api: HqWrites, intent: HqChiefIntent) => {
    switch (intent.kind) {
      case "set-chief":
        return Effect.map(
          Effect.tryPromise({ try: () => api.setChief(intent.projectId), catch: faultOf }),
          ({ chief }) => answered(requestId, intent.projectId, { chief }),
        );
      case "decide-proposal":
        return Effect.map(
          Effect.tryPromise({
            try: () => api.decideProposal(intent.proposalId, intent.write),
            // HQ holds another decision of it: refused as decided, never a write that may land.
            catch: (cause) =>
              cause instanceof HqError && cause.kind === "refused" && cause.status === 409
                ? {
                    outcome: "definitive-refusal" as const,
                    message: cause.message,
                    code: PROPOSAL_DECIDED_ELSEWHERE,
                  }
                : faultOf(cause),
          }),
          (decision) => answered(requestId, intent.proposalId, { decision }),
        );
      case "approve-proposal":
        return Effect.as(
          Effect.tryPromise({
            try: () => api.approveProposal(intent.proposalId, intent.approval),
            // HQ holds another decision of it: refused as decided, the card draws that one.
            catch: (cause) =>
              cause instanceof HqError && cause.kind === "refused" && cause.reason === "decided"
                ? {
                    outcome: "definitive-refusal" as const,
                    message: cause.message,
                    code: PROPOSAL_DECIDED_ELSEWHERE,
                  }
                : faultOf(cause, true),
          }),
          answered(requestId, intent.proposalId),
        );
      case "record-reveal": {
        // Nothing recorded, so nothing is shown, where no retry records it: HQ refusing the person.
        const unrecordable = (message: string): StreamFault => ({
          outcome: "definitive-refusal",
          message,
          code: REVEAL_UNRECORDABLE,
        });
        return Effect.map(
          Effect.tryPromise({
            try: () => api.recordReveal(intent.reveal),
            catch: (cause) =>
              cause instanceof HqError && cause.status === 403
                ? unrecordable(HQ_REFUSES_REVEAL)
                : faultOf(cause),
          }),
          () => answered(requestId, intent.reveal.projectId, {}),
        );
      }
    }
  };

  /** A vault change's restarts at HQ: their start and the mark that the values are written. */
  const vaultRestartsWrite = (requestId: string, api: HqWrites, intent: HqVaultRestartsIntent) => {
    switch (intent.kind) {
      case "start-vault-restarts":
        return Effect.as(
          Effect.tryPromise({
            try: () => api.startVaultRestarts(intent.projectId, intent.start),
            catch: (cause) => faultOf(cause, true),
          }),
          answered(requestId, intent.start.id),
        );
      case "mark-restarts-written":
        return Effect.map(
          Effect.tryPromise({
            try: () => api.markRestartsWritten(intent.projectId, intent.id),
            catch: (cause) => faultOf(cause, true),
          }),
          (operation) => answered(requestId, intent.id, { operation }),
        );
      case "mark-restarts-unwritten":
        return Effect.as(
          Effect.tryPromise({
            try: () => api.markRestartsUnwritten(intent.projectId, intent.id),
            catch: (cause) => faultOf(cause, true),
          }),
          answered(requestId, intent.id),
        );
    }
  };

  const creationWrite = (requestId: string, api: HqWrites, intent: HqWriteIntent) => {
    switch (intent.kind) {
      case "set-auto-update-policy":
        return Effect.map(
          write(async () => {
            const policy = await api.setAutoUpdatePolicy(intent.enabled);
            if (policy.orgId !== intent.orgId || policy.enabled !== intent.enabled)
              throw new HqError({
                kind: "uncertain",
                code: "unreadable",
                message: "This organization's policy change isn't confirmed.",
              });
            return policy;
          }),
          (policy) => answered(requestId, intent.orgId, { policy }),
        );
      case "set-mate-stage-follows":
        return Effect.as(
          write(() =>
            api.setFollow(
              { level: "mate", projectId: intent.projectId },
              { setting: "afterMerge", value: intent.follows ? "every-push" : "manual" },
            ),
          ),
          answered(requestId, intent.projectId),
        );
      case "set-mate-asks":
        return Effect.as(
          write(() => api.setMateAsks(intent.projectId, intent.asks)),
          answered(requestId, intent.projectId),
        );
      case "answer-mate-services":
        return Effect.as(
          write(() => api.answerMateServices(intent.projectId, intent.answer, intent.asks)),
          answered(requestId, intent.projectId),
        );
      case "update-mate-stage":
        return Effect.as(
          write(() => api.updateMateStage(intent.projectId)),
          answered(requestId, intent.projectId),
        );
      case "set-stage-rule":
        return Effect.as(
          write(() => api.setStageRule(intent.appId, intent.name, intent.value)),
          answered(requestId, intent.name),
        );
      case "set-stage-source":
        return Effect.as(
          write(() => api.setStageSource(intent.appId, intent.name, intent.branch)),
          answered(requestId, intent.name),
        );
      case "update-stage":
        return Effect.map(
          write(() => api.updateStage(intent.appId, intent.name)),
          (deploys) => answered(requestId, intent.name, { deploys }),
        );
      case "update-mate-face":
        return Effect.as(
          write(() => api.updateMate(intent.projectId, { face: intent.face })),
          answered(requestId, intent.projectId),
        );
      case "create-birth":
        return Effect.map(
          Effect.tryPromise({
            try: () => {
              const { kind: _kind, orgId: _orgId, ...birth } = intent;
              return api.createBirth(birth);
            },
            catch: birthFault,
          }),
          ({ id, appId }) => answered(requestId, id, { birthId: id, appId }),
        );
      case "continue-operation":
        // Another device continued it first, or it moved on, or it waits for someone else: HQ
        // took nothing, and the birth's own line says why, so it is done as answered. Never
        // `write`: its `409` is no doubt.
        return Effect.as(
          Effect.tryPromise({
            try: () =>
              api.continueOperation(intent.id).catch((cause: unknown) => {
                if (
                  cause instanceof HqError &&
                  cause.kind === "refused" &&
                  (cause.reason === "operation_not_waiting" ||
                    cause.reason === "not_operation_maker")
                )
                  return;
                throw cause;
              }),
            catch: (cause) => faultOf(cause, true),
          }),
          answered(requestId, intent.id),
        );
      case "end-operation":
        return Effect.as(
          Effect.tryPromise({
            try: () => api.endOperation(intent.id),
            catch: (cause) => faultOf(cause, true),
          }),
          answered(requestId, intent.id),
        );
      case "start-mate-deletion":
        return Effect.map(
          Effect.tryPromise({
            try: () =>
              api.startMateDeletion(
                intent.projectId,
                intent.review === undefined
                  ? {
                      id: intent.id,
                      ...(intent.keptGit === undefined ? {} : { keptGit: intent.keptGit }),
                      ...(intent.elsewhere === undefined ? {} : { elsewhere: intent.elsewhere }),
                    }
                  : { review: { id: intent.id, ...intent.review } },
              ),
            catch: (cause) => faultOf(cause, true),
          }),
          (answer) => answered(requestId, intent.projectId, undefined, answer?.committed),
        );
      case "start-mate-restart":
        return Effect.as(
          Effect.tryPromise({
            try: () => api.startMateRestart(intent.projectId, { id: intent.id }),
            catch: (cause) => faultOf(cause, true),
          }),
          answered(requestId, intent.projectId),
        );
      case "start-mate-stop":
      case "start-mate-start":
        return Effect.as(
          Effect.tryPromise({
            try: () =>
              api.startMatePower(
                intent.projectId,
                intent.kind === "start-mate-stop" ? "stop" : "start",
                {
                  id: intent.id,
                },
              ),
            catch: (cause) => faultOf(cause, true),
          }),
          answered(requestId, intent.projectId),
        );
      case "start-mate-rename":
        return Effect.as(
          Effect.tryPromise({
            try: () => api.startMateRename(intent.projectId, { id: intent.id, name: intent.name }),
            catch: (cause) => faultOf(cause, true),
          }),
          answered(requestId, intent.projectId),
        );
      case "start-production-removal":
        return Effect.as(
          Effect.tryPromise({
            try: () =>
              api.startProductionRemoval(intent.appId, intent.projectId, {
                id: intent.id,
                deleteProject: intent.deleteProject,
              }),
            catch: (cause) => faultOf(cause, true),
          }),
          answered(requestId, intent.projectId),
        );
      case "start-stage-removal":
        return Effect.as(
          Effect.tryPromise({
            try: () =>
              api.startStageRemoval(intent.appId, intent.name, {
                id: intent.id,
                deleteProject: intent.deleteProject,
                environmentId: intent.environmentId,
              }),
            catch: (cause) => faultOf(cause, true),
          }),
          answered(requestId, intent.appId),
        );
      case "start-app-deletion":
        return Effect.map(
          Effect.tryPromise({
            try: () =>
              api.startAppDeletion(intent.appId, {
                review: {
                  id: intent.id,
                  appId: intent.appId,
                  basis: intent.basis,
                  choices: intent.choices,
                },
              }),
            catch: (cause) => faultOf(cause, true),
          }),
          (answer) => answered(requestId, intent.appId, undefined, answer?.committed),
        );
      case "start-environment":
        return Effect.as(
          Effect.tryPromise({
            try: () => api.startEnvironment(intent.appId, intent.start),
            catch: (cause) => faultOf(cause, true),
          }),
          answered(requestId, intent.appId),
        );
      case "start-deploy-key":
        return Effect.as(
          Effect.tryPromise({
            try: () => api.startDeployKey(intent.appId, intent.name, { id: intent.id }),
            catch: (cause) => faultOf(cause, true),
          }),
          answered(requestId, intent.appId),
        );
      case "start-put-live":
        return Effect.as(
          Effect.tryPromise({
            try: () => api.startPutLive(intent.appId, intent.start),
            catch: (cause) => faultOf(cause, true),
          }),
          answered(requestId, intent.appId),
        );
      case "start-project-move":
        return Effect.as(
          Effect.tryPromise({
            try: () => {
              const { kind: _kind, orgId: _orgId, projectId, ...start } = intent;
              return api.startProjectMove(projectId, start);
            },
            catch: (cause) => faultOf(cause, true),
          }),
          answered(requestId, intent.projectId),
        );
      case "start-app-rename":
        return Effect.as(
          Effect.tryPromise({
            try: () => api.startAppRename(intent.appId, { id: intent.id, name: intent.name }),
            catch: (cause) => faultOf(cause, true),
          }),
          answered(requestId, intent.appId),
        );
      case "delete-birth":
        return Effect.as(
          Effect.tryPromise({
            try: () => api.deleteBirth(intent.birthId, { id: intent.id }),
            catch: (cause) => faultOf(cause, true),
          }),
          receipt(requestId, intent.id, undefined, PENDING),
        );
      case "acknowledge-birth-deletion":
        return Effect.as(
          Effect.tryPromise({
            try: () => api.acknowledgeBirthDeletion(intent.id),
            catch: (cause) => faultOf(cause, true),
          }),
          answered(requestId, intent.id),
        );
      case "start-mate-handover":
        return Effect.as(
          Effect.tryPromise({
            try: () =>
              api.handOver(intent.projectId, { id: intent.id, ownerUserId: intent.ownerUserId }),
            catch: (cause) => faultOf(cause, true),
          }),
          answered(requestId, intent.projectId),
        );
    }
  };

  return {
    sendBaseRepair: (orgId, askMate) => {
      const refusal = hqWriteRefusal(orgId);
      if (refusal !== undefined) return refusal.message;
      if (ports.active?.() === false) return ACCOUNT_ENDED;
      askMate();
      return undefined;
    },
    reportAddressChange: async (id, intent) => {
      const { projectId, orgId } = intent;
      const change: Parameters<HqApi["recordAddressChange"]>[0] =
        intent.kind === "remove-domain"
          ? { id, projectId, act: "domain_removed", domains: [intent.domainName] }
          : intent.kind === "add-domain"
            ? {
                id,
                projectId,
                act: "domain_added",
                domains: intent.domains,
                serviceId: intent.serviceId,
                port: intent.port,
              }
            : {
                id,
                projectId,
                act:
                  intent.kind === "enable-subdomain-access" ? "address_opened" : "address_closed",
                serviceId: intent.serviceId,
              };
      for (let attempt = 0; attempt < 2 && ports.active?.() !== false; attempt++) {
        try {
          await ports.apiOf(orgId)?.recordAddressChange(change);
          return;
        } catch (cause) {
          if (!(cause instanceof HqError) || cause.kind !== "uncertain") return;
        }
      }
    },
    vaultReceipt: async (orgId, projectId) => {
      const api = ports.apiOf(orgId);
      if (api === null) throw new Error("No HQ of this organization is open to record it.");
      await api.recordVaultChange(projectId);
    },
    serviceDeletion: async (orgId, projectId, serviceId) => {
      const api = ports.apiOf(orgId);
      if (api === null) throw new Error("No HQ of this organization is open to ask.");
      return api.serviceDeletion(projectId, serviceId);
    },
    cancelGitCandidate,
    hasGitCandidate: (id) => candidates.has(id),
    submitChatLink: (operations, id, intent, code) => {
      if (chatLinkCodes.has(id)) throw new Error("This chat link is being taken already.");
      chatLinkCodes.set(id, code);
      return operations
        .submit(intent, id)
        .pipe(Effect.ensuring(Effect.sync(() => chatLinkCodes.delete(id))));
    },
    submitGitCandidate: (operations, id, intent, token) => {
      if (candidates.has(id)) throw new Error("This Git operation already has a candidate.");
      const candidate = { intent, token };
      if (gitCurrent(intent)) candidates.set(id, candidate);
      else candidate.token = "";
      token = "";
      return Effect.suspend(() =>
        candidates.get(id) === candidate ? operations.submit(intent, id) : Effect.succeed(id),
      ).pipe(
        Effect.ensuring(
          Effect.sync(() => {
            if (candidates.get(id) === candidate) cancelGitCandidate(id);
          }),
        ),
      );
    },
    lookupKinds: new Set(Object.keys(HQ_GIT_OPERATION_VERBS)),
    // HQ says its facts as they change, and takes nothing from a Continue of what no longer waits:
    // one still shown waiting is sent again by the person's own press.
    holdEffects: (intent) =>
      intent.kind === "continue-operation"
        ? Effect.succeed({ release: () => {}, absent: "It still waits. Try again." })
        : null,
    lookup: (requestId, intent) =>
      Effect.gen(function* () {
        if (!isHqGitTargetIntent(intent))
          return yield* Effect.fail(gitFault("There is no record of this request to check."));
        if (!gitCurrent(intent))
          return yield* Effect.fail(
            gitFault("Return to the original account to check this Git operation."),
          );
        const api = ports.apiOf(intent.orgId);
        if (api === null)
          return yield* Effect.fail({
            outcome: "transient" as const,
            message: "This Git operation can't be checked from here.",
          });
        const said = yield* Effect.tryPromise({
          try: () => api.gitTargetReceipt(requestId, intent),
          catch: (cause): StreamFault => ({
            outcome: "transient",
            message: faultOf(cause).message,
          }),
        });
        // An absent answer cannot authorize replay of an external write or a consumed token.
        if (said === null)
          return yield* Effect.fail({
            outcome: "transient" as const,
            message: "This Git operation isn't confirmed yet.",
          });
        return yield* Effect.try({
          try: () => gitReceipt(requestId, said),
          catch: (): StreamFault => ({
            outcome: "transient",
            message: "This Git operation couldn't be confirmed.",
          }),
        });
      }),
    settlePress: (press, signal) =>
      Effect.tryPromise({
        try: async () => {
          const api = ports.apiOf(press.orgId);
          if (!api || ports.active?.() === false) throw new Error(HQ_NOT_OPEN);
          const answer = await api.settlePress(press.requestId, signal);
          if (ports.apiOf(press.orgId) !== api || ports.active?.() === false)
            throw new Error(HQ_NOT_OPEN);
          return answer;
        },
        catch: (cause) =>
          cause instanceof HqError && cause.status === 404
            ? ("missing" as const)
            : ("retry" as const),
      }),
    isCurrent: (intent) =>
      (!isHqGitTargetIntent(intent) || gitCurrent(intent)) && ports.active?.() !== false,
    submit: (requestId, intent: OperationIntent, canSend) =>
      Effect.gen(function* () {
        if ("orgId" in intent) {
          const refusal = hqWriteRefusal(intent.orgId);
          if (refusal !== undefined) return yield* Effect.fail(refusal);
        }
        if (isHqGitTargetIntent(intent)) return yield* gitWrite(requestId, intent);
        if (ports.active?.() === false)
          return yield* Effect.fail<StreamFault>({
            outcome: "definitive-refusal",
            message: ACCOUNT_ENDED,
          });
        if (isChangePress(intent) || isSeenRelease(intent)) {
          const api = ports.apiOf(intent.orgId);
          if (api === null)
            return yield* Effect.fail<StreamFault>({
              outcome: "definitive-refusal",
              message: HQ_NOT_OPEN,
            });
          const core =
            ports.store === undefined ? null : yield* declaredCore(ports.store, intent.orgId);
          if (core === null || !supportsHqCore(core))
            return yield* Effect.fail(HQ_PROTOCOL_MISMATCH);
          if (canSend?.() === false || ports.apiOf(intent.orgId) !== api)
            return yield* Effect.fail<StreamFault>({ outcome: "transient", message: HQ_NOT_OPEN });
          return yield* isChangePress(intent)
            ? changePress(requestId, api, intent)
            : seenRelease(requestId, api, intent);
        }
        if (FLOW_KINDS.has(intent.kind)) {
          const flow = intent as FlowWriteIntent;
          const api = ports.apiOf(flow.orgId);
          if (api === null)
            return yield* Effect.fail<StreamFault>({
              outcome: "definitive-refusal",
              message: HQ_NOT_OPEN,
            });
          return yield* flowWrite(requestId, api, flow);
        }
        if (intent.kind === "answer-kept-git") {
          const api = ports.apiOf(intent.orgId);
          if (api === null)
            return yield* Effect.fail<StreamFault>({
              outcome: "definitive-refusal",
              message: HQ_NOT_OPEN,
            });
          yield* Effect.tryPromise({
            try: () => api.answerKeptGit(intent.appId, intent.answer, intent.seen, intent.deletes),
            catch: (cause) => faultOf(cause, true),
          });
          return {
            ...answered(requestId, intent.appId),
            affected: [{ family: "hqKeptGit", id: intent.appId }],
            outcome: { kind: "succeeded", evidence: "The kept code question was answered." },
          };
        }
        if (intent.kind === "save-persona-template" || intent.kind === "delete-persona-template") {
          const api = ports.apiOf(intent.orgId);
          if (api === null)
            return yield* Effect.fail<StreamFault>({
              outcome: "definitive-refusal",
              message: HQ_NOT_OPEN,
            });
          const call: () => Promise<unknown> =
            intent.kind === "save-persona-template"
              ? () =>
                  api.savePersonaTemplate(intent.templateId, {
                    name: intent.name,
                    description: intent.description,
                    instructions: intent.instructions,
                    revision: intent.revision,
                  })
              : () => api.deletePersonaTemplate(intent.templateId, intent.revision);
          // A conflict is HQ's answer that it holds another revision: refused, its code kept.
          yield* Effect.tryPromise({ try: call, catch: (cause) => faultOf(cause, true) });
          return {
            ...answered(requestId, intent.templateId),
            affected: [{ family: "hqPersonaTemplates", id: intent.orgId }],
          };
        }
        if (intent.kind === "connect-git-remote-via-app") {
          const api = ports.apiOf(intent.orgId);
          if (api === null)
            return yield* Effect.fail<StreamFault>({
              outcome: "definitive-refusal",
              message: HQ_NOT_OPEN,
            });
          yield* Effect.tryPromise({
            try: () =>
              api.startConnect(intent.appId, intent.repo, {
                id: intent.id,
                repository: intent.repository,
                ...(intent.githubAppId === undefined ? {} : { githubAppId: intent.githubAppId }),
              }),
            catch: faultOf,
          });
          return {
            ...answered(requestId, intent.appId),
            affected: [{ family: "hqAppDetail", id: `${intent.appId}/connects` }],
            outcome: { kind: "pending" },
          };
        }
        if (intent.kind === "create-git-remote-via-app") {
          const api = ports.apiOf(intent.orgId);
          if (api === null)
            return yield* Effect.fail<StreamFault>({
              outcome: "definitive-refusal",
              message: HQ_NOT_OPEN,
            });
          yield* Effect.tryPromise({
            try: () =>
              api.startConnect(intent.appId, intent.repo, {
                id: intent.id,
                installationId: intent.installationId,
                name: intent.name,
              }),
            catch: faultOf,
          });
          return {
            ...answered(requestId, intent.appId),
            affected: [{ family: "hqAppDetail", id: `${intent.appId}/connects` }],
            outcome: { kind: "pending" },
          };
        }
        if (intent.kind === "follow-github-repository") {
          const api = ports.apiOf(intent.orgId);
          if (api === null)
            return yield* Effect.fail<StreamFault>({
              outcome: "definitive-refusal",
              message: HQ_NOT_OPEN,
            });
          yield* Effect.tryPromise({
            try: () =>
              api.startFollows(intent.appId, {
                id: intent.id,
                url: intent.url,
                repos: [...intent.repos],
                ...(intent.ref === undefined ? {} : { ref: intent.ref }),
              }),
            catch: faultOf,
          });
          return {
            ...answered(requestId, intent.appId),
            affected: [{ family: "hqAppDetail", id: `${intent.appId}/follows` }],
            outcome: { kind: "pending" },
          };
        }
        if (intent.kind === "check-github-repository") {
          const api = ports.apiOf(intent.orgId);
          if (api === null)
            return yield* Effect.fail<StreamFault>({
              outcome: "definitive-refusal",
              message: HQ_NOT_OPEN,
            });
          yield* Effect.tryPromise({
            try: () => api.checkRepoRemote(intent.appId, intent.repo, intent.basis),
            catch: (cause) => faultOf(cause, true),
          });
          // HQ queued the repository's follow (202); the change or the row moves once it pushed.
          return {
            ...answered(requestId, intent.appId),
            affected: [{ family: "hqAppDetail", id: `${intent.appId}/repos` }],
            outcome: { kind: "succeeded", evidence: "The repository's follow is queued." },
          };
        }
        if (intent.kind === "stop-following-github-repository") {
          const api = ports.apiOf(intent.orgId);
          if (api === null)
            return yield* Effect.fail<StreamFault>({
              outcome: "definitive-refusal",
              message: HQ_NOT_OPEN,
            });
          yield* Effect.tryPromise({
            try: () => api.unfollowRepoUpstream(intent.appId, intent.repo, intent.seen),
            catch: faultOf,
          });
          return {
            ...answered(requestId, intent.appId),
            affected: [{ family: "hqAppDetail", id: `${intent.appId}/repos` }],
            outcome: { kind: "pending" },
          };
        }
        if (intent.kind === "delete-repository") {
          const api = ports.apiOf(intent.orgId);
          if (api === null)
            return yield* Effect.fail<StreamFault>({
              outcome: "definitive-refusal",
              message: HQ_NOT_OPEN,
            });
          yield* Effect.tryPromise({
            try: () => api.deleteRepo(intent.appId, intent.repo, intent.seen),
            catch: faultOf,
          });
          return {
            ...answered(requestId, intent.appId),
            affected: [{ family: "hqAppDetail", id: `${intent.appId}/repos` }],
            outcome: { kind: "pending" },
          };
        }
        if (intent.kind === "set-repo-cap") {
          const api = ports.apiOf(intent.orgId);
          if (api === null)
            return yield* Effect.fail<StreamFault>({
              outcome: "definitive-refusal",
              message: HQ_NOT_OPEN,
            });
          // HQ's `409 conflict` here is a refusal it names (`cap_below_usage`, `repo_not_moved`).
          const storage = yield* Effect.tryPromise({
            try: () => api.setRepoCap(intent.appId, intent.repo, intent.capGiB),
            catch: faultOf,
          });
          return answered(requestId, intent.appId, { storage });
        }
        if (intent.kind === "set-mergers") {
          const api = ports.apiOf(intent.orgId);
          if (api === null)
            return yield* Effect.fail<StreamFault>({
              outcome: "definitive-refusal",
              message: HQ_NOT_OPEN,
            });
          // HQ's `409 conflict` here is a refusal it names (`not_active_member`), never a lost write.
          const mergers = yield* Effect.tryPromise({
            try: () => api.setMergers(intent.appId, intent.people),
            catch: mergersFault,
          });
          return {
            ...answered(requestId, intent.appId, { mergers }),
            affected: [{ family: "hqApp", id: intent.appId }],
          };
        }
        if (intent.kind === "set-new-work-start" || intent.kind === "set-drop-deletes-branch") {
          const api = ports.apiOf(intent.orgId);
          if (api === null)
            return yield* Effect.fail<StreamFault>({
              outcome: "definitive-refusal",
              message: HQ_NOT_OPEN,
            });
          const answer = yield* Effect.tryPromise({
            try: async () => {
              switch (intent.kind) {
                case "set-new-work-start":
                  return { newWorkStart: await api.setNewWorkStart(intent.appId, intent.value) };
                case "set-drop-deletes-branch":
                  return {
                    dropDeletesBranch: await api.setDropDeletesBranch(intent.appId, intent.value),
                  };
              }
            },
            catch: (failure) => faultOf(failure, true),
          });
          return {
            ...answered(requestId, intent.appId, answer),
            affected: [{ family: "hqApp", id: intent.appId }],
          };
        }
        if (intent.kind === "set-outside-production") {
          const api = ports.apiOf(intent.orgId);
          if (api === null)
            return yield* Effect.fail<StreamFault>({
              outcome: "definitive-refusal",
              message: HQ_NOT_OPEN,
            });
          const said = yield* Effect.tryPromise({
            try: () => api.setOutsideProduction(intent.appId, intent.outside),
            catch: outsideProductionFault,
          });
          return {
            ...answered(requestId, intent.appId, {
              outside: said === null ? null : { address: said.address },
            }),
            affected: [{ family: "hqApp", id: intent.appId }],
          };
        }
        if (!("orgId" in intent))
          return yield* Effect.die(new Error(`HQ executes no ${intent.kind}.`));
        const api = ports.apiOf(intent.orgId);
        // No HQ to send it to: nothing was sent, and nothing will be until one is named.
        if (api === null)
          return yield* Effect.fail<StreamFault>({
            outcome: "definitive-refusal",
            message: HQ_NOT_OPEN,
          });
        if (
          intent.kind === "start-vault-restarts" ||
          intent.kind === "mark-restarts-written" ||
          intent.kind === "mark-restarts-unwritten"
        )
          return yield* vaultRestartsWrite(requestId, api, intent);
        if (
          intent.kind === "set-chief" ||
          intent.kind === "decide-proposal" ||
          intent.kind === "approve-proposal" ||
          intent.kind === "record-reveal"
        )
          return yield* chiefWrite(requestId, api, intent);
        if (intent.kind === "take-chat-link") {
          const code = chatLinkCodes.get(requestId);
          chatLinkCodes.delete(requestId);
          if (code === undefined)
            return yield* Effect.fail<StreamFault>({
              outcome: "definitive-refusal",
              message: CHAT_LINK_CODE_GONE,
            });
          const link = yield* Effect.tryPromise({
            try: () => api.takeChatLink(code),
            catch: chatLinkFault,
          });
          return answered(requestId, intent.orgId, link);
        }
        if (intent.kind === "connect-assistant") {
          const connected = yield* Effect.tryPromise({
            try: () => api.connectAssistant(intent.request, intent.mayAsk),
            catch: (cause) => faultOf(cause, true),
          });
          return answered(requestId, intent.orgId, connected);
        }
        if (intent.kind === "remove-assistant") {
          yield* Effect.tryPromise({
            try: () => api.removeAssistant(intent.id),
            catch: (cause) => faultOf(cause, true),
          });
          return answered(requestId, intent.id);
        }
        if (intent.kind === "set-assistants-allowed") {
          yield* Effect.tryPromise({
            try: () => api.setAssistantsAllowed(intent.allowed),
            catch: (cause) => faultOf(cause, true),
          });
          return answered(requestId, intent.orgId);
        }
        if (intent.kind === "claim-mate") {
          const claimed = yield* Effect.tryPromise({
            try: () => api.claimMate(intent.projectId),
            catch: (cause) => faultOf(cause, true),
          });
          return answered(requestId, intent.projectId, claimed);
        }
        if (intent.kind === "authorize-observe") {
          const answer = yield* Effect.tryPromise({
            try: () => api.establishZcpAuthorization(intent.projectId, {}),
            catch: faultOf,
          });
          const key = { orgId: intent.orgId, projectId: intent.projectId };
          // HQ's answer is the status now, over any read begun before it.
          if (ports.store !== undefined && ports.active?.() !== false)
            commitOwn(
              ports.store,
              "hqObserveCredentialRequest",
              observeRequestScope(key),
              observeCredentialId(key),
              { requestId, answer },
            );
          return answered(requestId, intent.projectId);
        }
        if (intent.kind === "ask-read-access" || intent.kind === "close-read-access") {
          const call =
            intent.kind === "ask-read-access"
              ? () => api.askReadAccess(intent.projectId).then(() => {})
              : () => api.closeReadAccess(intent.id, intent.outcome);
          yield* Effect.tryPromise({ try: call, catch: faultOf });
          return answered(
            requestId,
            intent.kind === "ask-read-access" ? intent.projectId : intent.id,
          );
        }
        if (
          intent.kind === "ask-release" ||
          intent.kind === "take-back-release-ask" ||
          intent.kind === "decline-release-asks"
        ) {
          const call =
            intent.kind === "ask-release"
              ? () => api.askRelease(intent.appId, intent.changes, intent.people)
              : intent.kind === "take-back-release-ask"
                ? () => api.takeBackReleaseAsk(intent.appId, intent.at)
                : () => api.declineReleaseAsks(intent.appId, intent.requests);
          yield* Effect.tryPromise({ try: call, catch: faultOf });
          return answered(requestId, intent.appId);
        }
        if (intent.kind === "start-access-changes") {
          // A refusal names HQ's reason (`admin_required`, `already_member`, the target's
          // `operation_in_flight`); the token rides only in the body the client builds.
          const started = yield* Effect.tryPromise({
            try: () => api.startAccessChanges(intent.changes),
            catch: (cause) => faultOf(cause, true),
          });
          const ids = started.operations.map((operation) => operation.id);
          return {
            ...answered(requestId, ids[0] ?? intent.orgId, { operations: started.operations }),
            handles: ids,
          };
        }
        if (intent.kind === "delete-access-change") {
          // `409 operation_running` and `404` are HQ's refusals, kept with their reason.
          yield* Effect.tryPromise({
            try: () => api.deleteAccessChange(intent.id),
            catch: (cause) => faultOf(cause, true),
          });
          return answered(requestId, intent.id);
        }
        return yield* creationWrite(requestId, api, intent as HqWriteIntent);
      }),
  };
}
