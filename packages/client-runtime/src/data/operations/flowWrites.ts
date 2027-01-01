/**
 * The writes that move an application's flow, each made at the organization's official HQ as the
 * person: a release of what its offer showed, production rolled back to an earlier release, a
 * deploy asked again, a service its tier declares added, or a change's asleep previews woken. These
 * writes can settle from HQ's records: the release's tag or the environment's newer job; a wake
 * ends at HQ's answer, and the Mate's runs value says whether the previews woke. The revision and version presses have their own receipts. HQ repeats the recorded answer by request id and the
 * change arriving in the stream describes the resulting work.
 *
 * @module data/operations/flowWrites
 */
import { ProjectId } from "@t3tools/contracts";
import type {
  AcceptChangeReceipt,
  ChangeLink,
  ChangeAccept,
  ChangeBasis,
  ChangeRebuild,
  ChangeDrop,
  CloseChangeReceipt,
  HqChange,
  MergeAsksReceipt,
  ChangeAsk,
  MergeVersionReceipt,
  RebuildChangeReceipt,
  SendBackNote,
  SendBackReceipt,
  ChangeStop,
  StopBuildReceipt,
} from "@t3tools/shared/hqChanges";
import type { HqDeliveryAnswer, HqDeployAnswer } from "@t3tools/shared/hqDeploys";
import {
  PushTagAgainAnswer,
  type HqGitReleasePreflight,
  type HqReleaseTarget,
  type ProductionShape,
  type Release,
  type ReleaseServicePlan,
} from "@t3tools/shared/hqRelease";
import * as Schema from "effect/Schema";
import type { HqNavigationEnvironment } from "@t3tools/shared/hqStream";

import { jobsByService } from "../../zerops/hq/environments.ts";
import { hqAppDetailScope } from "../families/hqAppDetail.ts";
import { hqAppWorkScope } from "../families/hqAppWork.ts";
import type { SavedChangePress, SavedPress } from "./kind.ts";
import { pressRequestId, savedTaskPress } from "./hqTaskSources.ts";
import { savedProjectPress } from "./projectPress.ts";
import { committedReached, type Committed, hqDeliveryKey } from "./committed.ts";
import { appDeliveriesDemand, environmentsWithJobs } from "../families/hqAppDeliveries.ts";
import { knownAppChanges } from "../families/hqNavigation.ts";
import { navigationRowDrawn } from "../projections/work/changeRecordDrawn.ts";
import { hqRefusalWords } from "../../zerops/hq/refusals.ts";
import { GIT_PREFLIGHT_PENDING, gitPreflightOfTag } from "../../zerops/release.ts";
import type { ZeropsReleaseOffer } from "../projections/projectFlowJoin.ts";
import type { DetailDemand } from "../demand.ts";
import type { OperationReceipt } from "../model.ts";
import type { ProjectionReads } from "../store.ts";
import type { IntentOf, OperationKind, Settlement } from "./kind.ts";
import type { Asked } from "../../zerops/hq/client.ts";

interface ChangePressTarget {
  readonly orgId: string;
  readonly link: ChangeLink;
}

declare module "../model.ts" {
  interface OperationIntents {
    readonly release: {
      readonly orgId: string;
      readonly appId: string;
      /** The name the person chose: the next patch by default. */
      readonly tag: string;
      /** The recipe's `main` read with the offer: HQ refuses one that moved since. */
      readonly groupHead: string;
      /** What the offer listed, each production service at its commit. */
      readonly entries: ReadonlyArray<{ readonly service: string; readonly sha: string }>;
      /** HQ's name of the whole review the person saw: sent, it stands for every part below. */
      readonly basis?: string;
      /** Exact server-stored production plan shown before approval. */
      readonly planHash?: string;
      /** The vault gaps that plan showed, by id. */
      readonly shownGaps?: ReadonlyArray<string>;
      readonly candidateKey?: string;
      /** The carried changes a release of part of `main` takes (Work keys); absent, all of it. */
      readonly selection?: ReadonlyArray<string>;
      /** Who production is for, as its review named it: the approval names it too (HQ, production shape). */
      readonly productionShape?: ProductionShape;
      readonly releaseTarget?: HqReleaseTarget;
      /** A branch production: the attachment the review showed and HQ's ready preflight of it. */
      readonly git?: {
        readonly releaseTarget: HqReleaseTarget;
        readonly preflight: ReadonlyArray<HqGitReleasePreflight>;
      };
    };
    readonly "roll-back": {
      readonly orgId: string;
      readonly appId: string;
      /** The earlier release production goes back to. */
      readonly tag: string;
      /** The plan the person saw, by HQ's name of it. */
      readonly basis: string;
    };
    readonly redeploy: {
      readonly orgId: string;
      readonly appId: string;
      /** The environment's project, and its name as HQ names it. */
      readonly projectId: string;
      readonly environment: string;
      readonly service: string;
      readonly sha: string;
      /** The service's newest job as it was asked: a newer one answers it. */
      readonly after: string;
    };
    readonly "add-service": {
      readonly orgId: string;
      readonly appId: string;
      readonly projectId: string;
      readonly environment: string;
      readonly service: string;
    };
    /**
     * Push tag again: one more create-only push to GitHub of the release `tag`'s tag in the code
     * repository `repo`, refused, deleted or moved there.
     */
    readonly "push-tag-again": {
      readonly orgId: string;
      readonly appId: string;
      readonly tag: string;
      readonly repo: string;
    };
    readonly "accept-revision": ChangePressTarget & ChangeAccept;
    readonly "stop-automatic-merge": ChangePressTarget & ChangeBasis;
    readonly "resume-draft-rule": ChangePressTarget & ChangeBasis;
    readonly "stop-preview-build": ChangePressTarget & ChangeStop;
    readonly "rebuild-version": ChangePressTarget & ChangeRebuild;
    readonly "merge-reviewed-change": ChangePressTarget &
      ChangeBasis &
      (
        | { readonly variant: "code"; readonly version: number }
        | { readonly variant: "setup"; readonly head: string | null }
      );
    readonly "ask-version-merge": ChangePressTarget & ChangeAsk;
    readonly "take-back-version-merge-ask": ChangePressTarget & ChangeBasis;
    readonly "decline-version-merge-ask": ChangePressTarget & ChangeBasis;
    readonly "send-back-draft": ChangePressTarget & SendBackNote;
    readonly "close-reviewed-change": ChangePressTarget & ChangeDrop;
    /**
     * A person opened a change's asleep previews, or its Draft's asleep dev copy: HQ delivers the
     * wake to its Mate, which wakes what the change's `open` is.
     */
    readonly "wake-previews": ChangePressTarget;
  }
  interface OperationResults {
    /** The release HQ made, by its tag, and where its deploys stand as HQ answered. */
    readonly release: FlowAnswer;
    readonly "roll-back": FlowAnswer;
    readonly redeploy: { readonly deploys: HqDeployAnswer | undefined };
    readonly "add-service": { readonly deploys: HqDeployAnswer | undefined };
    /** The tag as HQ names it once asked again: pending. */
    readonly "push-tag-again": PushTagAgainAnswer;
    readonly "accept-revision": AcceptChangeReceipt;
    readonly "stop-preview-build": StopBuildReceipt;
    readonly "rebuild-version": RebuildChangeReceipt;
    readonly "merge-reviewed-change": MergeVersionReceipt | Asked<HqChange>;
    readonly "ask-version-merge": MergeAsksReceipt;
    readonly "take-back-version-merge-ask": MergeAsksReceipt;
    readonly "decline-version-merge-ask": MergeAsksReceipt;
    readonly "send-back-draft": SendBackReceipt;
    readonly "close-reviewed-change": CloseChangeReceipt;
  }
}

interface FlowAnswer {
  /** Additive Git hand-over evidence; the existing deploy answer stays Zerops-only. */
  readonly delivery?: HqDeliveryAnswer;
  readonly tag: string;
  readonly deploys: HqDeployAnswer | undefined;
}

/** An environment's write, by the project and service it asks for: its handle. */
export const environmentHandle = (intent: {
  readonly projectId: string;
  readonly service: string;
}): string => `${intent.projectId}/${intent.service}`;

/** A change's write, by its number in the application: its handle. */
export const changeHandle = (link: ChangeLink): string => `#${String(link.number)}`;

const releasesOf = (read: ProjectionReads, appId: string): ReadonlyArray<Release> => {
  const fact = read.fact("hqAppDetail", `${appId}/releases`);
  return fact.kind === "known" && fact.value.kind === "releases" ? fact.value.value : [];
};

/**
 * The jobs HQ lists for one of the application's environments: whole while the write's observation
 * holds its `app-deploys`, else navigation's brief (each service's newest job among them).
 */
const jobsOf = (read: ProjectionReads, appId: string, projectId: ProjectId) => {
  return environmentsWithJobs(read, appId)?.environments?.find(
    (entry): entry is HqNavigationEnvironment =>
      entry.target.kind === "zerops" && entry.target.projectId === projectId,
  );
};

/** What a release says while the recipe has nothing on `main` to tag: HQ's own words for it. */
const NO_GROUP_MAIN = hqRefusalWords({ code: "conflict", reason: "no_group_main" });

/**
 * What a release of the offer asks HQ — its entries, named `tag` (the offer's suggestion by
 * default), tagging the `groupHead` read with the offer, the reviewed `plan`'s hash and production
 * shape for a release of a reviewed candidate (`candidateKey`), and for a branch production
 * the attachment and HQ's ready preflight HQ accepts it by — or why nothing is sent: what the
 * offer's gate says, that the preflight has not vouched for it yet, or that the recipe has nothing
 * on `main`, which the verbs say where they are. Without a reviewed plan HQ itself refuses a release
 * that would create a service (`release_creation_review_required`) or change a running one's
 * settings (`release_settings_review_required`, `release_settings_unknown` where it cannot tell).
 */
/** A press with no review of its candidate; while that review is on its way, the sheet reads it. */
export const UNREVIEWED_CANDIDATE = "Review this release candidate before releasing.";

export function releaseRequestOf(
  offer: Pick<ZeropsReleaseOffer, "git" | "gate" | "groupHead" | "suggestion" | "entries"> &
    Partial<Pick<ZeropsReleaseOffer, "releaseTarget">>,
  tag?: string,
  plan?: ReleaseServicePlan,
  /** Who production is for, as the plan's review named it; sent with the plan's hash. */
  shape?: ProductionShape,
  candidateKey?: string,
  reviewed?: import("@t3tools/shared/hqRelease").CreateReleaseRequest,
):
  | Omit<IntentOf<"release">, "orgId" | "appId">
  | { readonly refused: string; readonly says: boolean } {
  if (offer.git !== undefined && offer.git.delivery?.release.allowed !== true)
    return {
      refused: offer.git.delivery?.release.reason ?? "Checking what can be released…",
      says: false,
    };
  if (candidateKey === undefined && !offer.gate.allowed)
    return { refused: offer.gate.reason, says: false };
  if (offer.git === undefined && candidateKey !== undefined && plan?.candidateKey !== candidateKey)
    return { refused: UNREVIEWED_CANDIDATE, says: false };
  const groupHead = reviewed?.groupHead ?? offer.groupHead;
  const productionShape = reviewed?.productionShape ?? shape;
  const releaseTarget = reviewed?.releaseTarget ?? offer.releaseTarget;
  if (groupHead === undefined) return { refused: NO_GROUP_MAIN, says: true };
  const named = reviewed?.tag ?? tag ?? offer.suggestion;
  // The preflight is of the tag it was asked for: one of another tag waits for the tag's own.
  const preflight = gitPreflightOfTag(offer.git?.preflight, named);
  if (offer.git !== undefined && preflight === undefined)
    return { refused: offer.git.check ?? GIT_PREFLIGHT_PENDING, says: false };
  const selection = reviewed?.selection;
  return {
    kind: "release",
    ...(candidateKey === undefined ? {} : { candidateKey }),
    ...(selection === undefined ? {} : { selection }),
    tag: named,
    groupHead,
    entries:
      reviewed?.entries ?? offer.entries.map(({ service, commit }) => ({ service, sha: commit })),
    // A plan reviewed before production existed binds nothing (`hash` `""`): it approves nothing.
    ...(candidateKey !== undefined && plan !== undefined && plan.hash !== ""
      ? {
          planHash: plan.hash,
          // The basis names its own tag: only the request it was reviewed under is sent by it.
          ...(reviewed === undefined || offer.git !== undefined || plan.basis === undefined
            ? {}
            : { basis: plan.basis }),
          ...(plan.vault.state === "known"
            ? { shownGaps: plan.vault.gaps.map(({ id }) => id) }
            : {}),
          ...(productionShape === undefined ? {} : { productionShape }),
          ...(releaseTarget === undefined ? {} : { releaseTarget }),
        }
      : {}),
    ...(offer.git === undefined || preflight === undefined
      ? {}
      : { git: { releaseTarget: offer.git.attachment, preflight } }),
  };
}

const appDetail = (appId: string): DetailDemand => ({ family: "hqAppDetail", ownerId: appId });

/** A release HQ lists under the receipt's tag: its end, approved or refused in HQ's words. */
function releaseListed(
  read: ProjectionReads,
  intent: IntentOf<"release"> | IntentOf<"roll-back">,
  receipt: OperationReceipt,
): Settlement | null {
  const { acceptance } = receipt;
  // Settled with no release named: over once its Production is drawn as HQ wrote it.
  if (acceptance.kind === "accepted" && acceptance.result === undefined && acceptance.committed)
    return changePressDrawn(read, intent, acceptance.committed) ? { kind: "succeeded" } : null;
  const listed = releasesOf(read, intent.appId).find(({ tag }) => tag === receipt.operationId);
  if (listed === undefined) return null;
  return listed.state === "approved"
    ? { kind: "succeeded" }
    : { kind: "failed", reason: listed.reason ?? "This release was refused." };
}

/** The release and rollback presses HQ keeps: those of a basis. */
export type SeenReleaseIntent = (IntentOf<"release"> | IntentOf<"roll-back">) & {
  readonly basis: string;
};
export const isSeenRelease = (intent: { readonly kind: string }): intent is SeenReleaseIntent =>
  (intent.kind === "release" || intent.kind === "roll-back") &&
  "basis" in intent &&
  intent.basis !== undefined;

const releasePress = (
  intent: IntentOf<"release"> | IntentOf<"roll-back">,
  requestId: string,
  sentAt: number,
): SavedPress | undefined =>
  isSeenRelease(intent)
    ? {
        requestId,
        orgId: intent.orgId,
        kind: intent.kind,
        appId: intent.appId,
        tag: intent.tag,
        sentAt,
      }
    : undefined;

const releaseWrite: OperationKind<"release"> = {
  kind: "release",
  executor: "hq",
  replayByRequestId: true,
  keptPress: releasePress,
  answerByReplay: true,
  reflected: (read, intent, receipt) => releaseListed(read, intent, receipt) !== null,
  settledBy: releaseListed,
  observedIn: (intent) => appDetail(intent.appId),
};

const rollBackWrite: OperationKind<"roll-back"> = {
  kind: "roll-back",
  executor: "hq",
  replayByRequestId: true,
  keptPress: releasePress,
  answerByReplay: true,
  reflected: (read, intent, receipt) => releaseListed(read, intent, receipt) !== null,
  settledBy: releaseListed,
  observedIn: (intent) => appDetail(intent.appId),
};

/** Whether the service's newest job is newer than the one it was asked again over. */
const askedAgain = (read: ProjectionReads, intent: IntentOf<"redeploy">) => {
  const environment = jobsOf(read, intent.appId, ProjectId.make(intent.projectId));
  const latest =
    environment === undefined ? undefined : jobsByService(environment).get(intent.service)?.latest;
  return latest !== undefined && latest.id !== intent.after;
};

const redeployWrite: OperationKind<"redeploy"> = {
  kind: "redeploy",
  executor: "hq",
  replayByRequestId: true,
  reflected: (read, intent) => askedAgain(read, intent),
  settledBy: (read, intent) => (askedAgain(read, intent) ? { kind: "succeeded" } : null),
  observedIn: (intent) => appDeliveriesDemand(intent.appId),
};

/** Whether HQ's navigation lists a job adding the service to the environment. */
const added = (read: ProjectionReads, intent: IntentOf<"add-service">) =>
  jobsOf(read, intent.appId, ProjectId.make(intent.projectId))?.jobs.some(
    ({ cause, service }) => cause === "add_service" && service === intent.service,
  ) ?? false;

const addServiceWrite: OperationKind<"add-service"> = {
  kind: "add-service",
  executor: "hq",
  replayByRequestId: true,
  reflected: (read, intent) => added(read, intent),
  settledBy: (read, intent) => (added(read, intent) ? { kind: "succeeded" } : null),
  observedIn: (intent) => appDeliveriesDemand(intent.appId),
};

const isPushTagAgainAnswer = Schema.is(PushTagAgainAnswer);

/**
 * Whether HQ's release list shows the push asked again: its publication set at HQ's answer or since
 * (GitHub may answer it before the list is read); after a lost answer, the publication pending.
 */
const tagAskedAgain = (
  read: ProjectionReads,
  intent: IntentOf<"push-tag-again">,
  receipt: OperationReceipt,
): boolean => {
  const listed = releasesOf(read, intent.appId)
    .find(({ tag }) => tag === intent.tag)
    ?.tags.find(({ repo }) => repo === intent.repo)?.github;
  if (listed == null) return false;
  const result = receipt.acceptance.kind === "accepted" ? receipt.acceptance.result : undefined;
  const answered = isPushTagAgainAnswer(result) ? result.tag.github : null;
  return answered === null ? listed.state === "pending" : listed.at >= answered.at;
};

const pushTagAgainWrite: OperationKind<"push-tag-again"> = {
  kind: "push-tag-again",
  executor: "hq",
  reflected: tagAskedAgain,
  settledBy: (read, intent, receipt) =>
    tagAskedAgain(read, intent, receipt) ? { kind: "succeeded" } : null,
  observedIn: (intent) => appDetail(intent.appId),
};

const wakePreviewsWrite: OperationKind<"wake-previews"> = {
  kind: "wake-previews",
  executor: "hq",
  reflected: (_read, _intent, receipt) => receipt.outcome.kind === "succeeded",
};

const CHANGE_PRESS_KINDS = [
  "accept-revision",
  "stop-automatic-merge",
  "resume-draft-rule",
  "stop-preview-build",
  "rebuild-version",
  "merge-reviewed-change",
  "ask-version-merge",
  "take-back-version-merge-ask",
  "decline-version-merge-ask",
  "send-back-draft",
  "close-reviewed-change",
] as const;

const savedChangePress = Schema.Struct({
  requestId: pressRequestId,
  orgId: Schema.NonEmptyString,
  kind: Schema.Literals(CHANGE_PRESS_KINDS),
  link: Schema.Struct({
    appId: Schema.NonEmptyString,
    number: Schema.Int.check(Schema.isGreaterThan(0)),
  }),
  sentAt: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  withNote: Schema.optionalKey(Schema.Literal(true)),
});
const savedReleasePress = Schema.Struct({
  requestId: pressRequestId,
  orgId: Schema.NonEmptyString,
  sentAt: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  kind: Schema.Literals(["release", "roll-back"]),
  appId: Schema.NonEmptyString,
  tag: Schema.NonEmptyString,
});
export const savedPress = Schema.Union([
  savedChangePress,
  savedReleasePress,
  savedTaskPress,
  savedProjectPress,
]);

function changePressKey(
  intent: ChangePressIntent,
  requestId: string,
  sentAt: number,
): SavedChangePress {
  const { orgId, kind, link } = intent;
  const saved = {
    requestId,
    orgId,
    kind,
    link: { appId: link.appId, number: link.number },
    sentAt,
  };
  return "note" in intent && intent.note ? { ...saved, withNote: true } : saved;
}

type ChangePressKind = (typeof CHANGE_PRESS_KINDS)[number];
export type ChangePressIntent = IntentOf<ChangePressKind>;
export const isChangePress = (intent: { readonly kind: string }): intent is ChangePressIntent =>
  CHANGE_PRESS_KINDS.some((kind) => kind === intent.kind);

/**
 * A change press is reflected once the change's own record the card and the sheet read holds HQ's
 * answer to it: its application's detail (the change's record, which its review is read again
 * from) and its Work (its stand), at the positions HQ named for the write. It waits on nothing
 * else: not the navigation, which HQ need not move for a change's write, and not a delivery to the
 * Mate. A scope the account does not follow holds nothing back. A link that came back answers it
 * the same way: its full read names the position it was made at, and one made before HQ wrote the
 * press still draws the change from before it, however late it arrived.
 */
function changeWorkReflected(
  read: ProjectionReads,
  intent: ChangePressIntent,
  receipt: OperationReceipt,
): boolean {
  if (receipt.acceptance.kind !== "accepted") return false;
  return changePressDrawn(read, intent, receipt.acceptance.committed ?? []);
}

export function changePressDrawn(
  read: ProjectionReads,
  intent: { readonly orgId: string } & (
    | { readonly link: { readonly appId: string } }
    | { readonly appId: string }
  ),
  committed: Committed,
): boolean {
  const { appId } = "link" in intent ? intent.link : intent;
  const followed = committed.filter(
    ({ scope }) =>
      (scope.kind === "app-work" || scope.kind === "app-detail") &&
      scope.appId === appId &&
      (read.delivery(hqDeliveryKey(intent.orgId, scope)) !== undefined ||
        read.demanded(
          (scope.kind === "app-work" ? hqAppWorkScope : hqAppDetailScope)(intent.orgId, appId),
        )),
  );
  return committedReached(read, intent.orgId, followed);
}

const changePresses = CHANGE_PRESS_KINDS.map((kind): OperationKind<ChangePressKind> => ({
  kind,
  executor: "hq",
  replayByRequestId: true,
  keptPress: changePressKey,
  ...(kind === "merge-reviewed-change"
    ? { reflected: () => false, observedIn: mergeObservedIn, settledBy: mergeSettled }
    : { reflected: changeWorkReflected, endsReflected: true as const }),
}));

const MERGE_DISPLACED: Settlement = {
  kind: "unresolved",
  nextActor: "person",
  reason: "A newer merge of this change took its place; its result is not this one's.",
};

/**
 * A versioned Merge follows the exact HQ attempt named by its claim: refused as that attempt ends,
 * merged once it ended merged and the record the change's card stands from (`navigationRowDrawn`)
 * no longer stands open, and unresolved once a read that holds its claim shows a newer attempt in
 * its place. A Merge settled after its answer was lost names no attempt: it ends with the one a
 * read holding its claim shows.
 */
function mergeSettled(
  read: ProjectionReads,
  intent: ChangePressIntent,
  receipt: OperationReceipt,
): Settlement | null {
  if (intent.kind !== "merge-reviewed-change" || intent.variant !== "code") return null;
  if (receipt.acceptance.kind !== "accepted") return null;
  const { result, committed = [] } = receipt.acceptance;
  const claimed = result !== undefined && "merge" in result ? result.merge : undefined;
  const { appId, number } = intent.link;
  // The record is read from the application's detail: nothing else the commit moved need arrive.
  const claim = committed.filter(
    ({ scope }) => scope.kind === "app-detail" && scope.appId === appId,
  );
  const claimRead = claim.length > 0 && committedReached(read, intent.orgId, claim);
  const fact = read.fact("hqAppDetail", `${appId}/changes`);
  const record =
    fact.kind === "known" && fact.value.kind === "changes"
      ? fact.value.value.find((change) => change.number === number)
      : undefined;
  let attempt = claimed;
  if (attempt === undefined || attempt.state === "claimed" || attempt.state === "unknown") {
    const latest = record?.merge;
    if (latest === undefined) return null;
    // Another attempt in a read that already holds this claim is a newer one that took its
    // place: its end is that attempt's, never this press's. Before that, it is an older one.
    if (attempt !== undefined && latest.id !== attempt.id)
      return claimRead ? MERGE_DISPLACED : null;
    if (attempt === undefined && !claimRead) return null;
    attempt = latest;
  }
  if (attempt.state === "merged") {
    // Merged once the record the change's card stands from no longer offers it open: until
    // navigation's row catches up (or the detail's record is newer), every surface still draws
    // the old offers, so the hold stays on. Unread navigation draws no card at all.
    const told = knownAppChanges(read, appId);
    if (told === undefined) return { kind: "succeeded" };
    const listed = told.changes?.find((change) => change.number === number);
    return navigationRowDrawn(listed, record)?.state === "open" ? null : { kind: "succeeded" };
  }
  if (attempt.state !== "refused") return null;
  return {
    kind: "failed",
    reason: hqRefusalWords({ code: "conflict", reason: attempt.reason }),
    ...(attempt.reason === undefined ? {} : { code: attempt.reason }),
  };
}

function mergeObservedIn(intent: ChangePressIntent): DetailDemand | null {
  return intent.kind === "merge-reviewed-change" && intent.variant === "code"
    ? appDetail(intent.link.appId)
    : null;
}

export const FLOW_WRITE_KINDS = [
  releaseWrite,
  rollBackWrite,
  redeployWrite,
  addServiceWrite,
  pushTagAgainWrite,
  wakePreviewsWrite,
  ...changePresses,
] as const;

/** A flow write's intent, whichever it is. */
export type FlowWriteIntent = IntentOf<
  Exclude<(typeof FLOW_WRITE_KINDS)[number]["kind"], ChangePressKind>
>;
