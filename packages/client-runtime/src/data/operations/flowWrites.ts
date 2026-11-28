/**
 * The writes that move an application's flow, each made at the organization's official HQ as the
 * person: a release of what its offer showed, production rolled back to an earlier release, a
 * deploy asked again, a service its tier declares added, a change merged or closed, its merge
 * asked or taken back. Flow writes can settle from HQ's records: the application's releases
 * listing the tag HQ made, the stage's newer job, the change no longer open. The revision and
 * version presses have their own receipts. HQ repeats the recorded answer by request id and the
 * change arriving in the stream describes the resulting work.
 *
 * @module data/operations/flowWrites
 */
import { ProjectId } from "@t3tools/contracts";
import type {
  AcceptChangeReceipt,
  AskMergeReceipt,
  ChangeLink,
  ChangeRevisionPin,
  ChangeVersionPin,
  CloseChangePin,
  CloseChangeReceipt,
  HandDraftAuthorPin,
  HandDraftAuthorReceipt,
  HqChange,
  HqMergeAsk,
  MergeChangePin,
  MergeRecipientPin,
  MergeVersionReceipt,
  RebuildChangeReceipt,
  StopBuildPin,
  StopBuildReceipt,
  TakeBackMergeReceipt,
} from "@t3tools/shared/hqChanges";
import type { HqDeliveryAnswer, HqDeployAnswer } from "@t3tools/shared/hqDeploys";
import type {
  HqGitReleasePreflight,
  HqReleaseTarget,
  Release,
  ReleaseServicePlan,
} from "@t3tools/shared/hqRelease";
import { releasePlanCreates, type ProductionShape } from "@t3tools/shared/hqRelease";
import type { HqNavigationEnvironment } from "@t3tools/shared/hqStream";

import { jobsByService } from "../../zerops/hq/environments.ts";
import { hqRefusalWords } from "../../zerops/hq/refusals.ts";
import { GIT_PREFLIGHT_PENDING } from "../../zerops/release.ts";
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
      /** Exact server-stored production plan shown before approval. */
      readonly planHash?: string;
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
      readonly groupHead: string;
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
    readonly "merge-change": {
      readonly orgId: string;
      readonly link: ChangeLink;
      /** The head the person was shown: HQ merges only that one. */
      readonly expectedHead: string;
    };
    readonly "stop-adding": {
      readonly orgId: string;
      readonly link: ChangeLink;
    };
    readonly "close-change": {
      readonly orgId: string;
      readonly link: ChangeLink;
      readonly expectedHead: string | null;
    };
    readonly "hand-change": {
      readonly orgId: string;
      readonly link: ChangeLink;
      /** The application's Mate the change whose Mate is gone becomes. */
      readonly mateProjectId: string;
    };
    /** An open change's merge asked of the people who merge its application. */
    readonly "ask-merge": { readonly orgId: string; readonly link: ChangeLink };
    /** That ask taken back. */
    readonly "take-back-merge-ask": { readonly orgId: string; readonly link: ChangeLink };
    readonly "accept-revision": ChangePressTarget & ChangeRevisionPin;
    readonly "stop-preview-build": ChangePressTarget & StopBuildPin;
    readonly "rebuild-version": ChangePressTarget & ChangeVersionPin;
    readonly "merge-reviewed-change": ChangePressTarget & MergeChangePin;
    readonly "ask-version-merge": ChangePressTarget & MergeRecipientPin;
    readonly "take-back-version-merge-ask": ChangePressTarget & ChangeVersionPin;
    readonly "close-reviewed-change": ChangePressTarget & CloseChangePin;
    readonly "hand-draft-author": ChangePressTarget & HandDraftAuthorPin;
  }
  interface OperationResults {
    /** The release HQ made, by its tag, and where its deploys stand as HQ answered. */
    readonly release: FlowAnswer;
    readonly "roll-back": FlowAnswer;
    readonly redeploy: { readonly deploys: HqDeployAnswer | undefined };
    readonly "add-service": { readonly deploys: HqDeployAnswer | undefined };
    /** The commit it squashed into main names the merge's rollout. */
    readonly "merge-change": {
      readonly deploys: HqDeployAnswer | undefined;
      readonly mergedSha: string | null;
      readonly state: HqChange["state"];
    };
    /** The ask as HQ's answer holds it: the first one kept, whoever asked it. */
    readonly "ask-merge": MergeAskAnswer;
    /** `null`: the change stands with nothing asked. */
    readonly "take-back-merge-ask": MergeAskAnswer;
    readonly "accept-revision": AcceptChangeReceipt;
    readonly "stop-preview-build": StopBuildReceipt;
    readonly "rebuild-version": RebuildChangeReceipt;
    readonly "merge-reviewed-change": MergeVersionReceipt | Asked<HqChange>;
    readonly "ask-version-merge": AskMergeReceipt;
    readonly "take-back-version-merge-ask": TakeBackMergeReceipt;
    readonly "close-reviewed-change": CloseChangeReceipt;
    readonly "hand-draft-author": HandDraftAuthorReceipt;
  }
}

/** Where a change's ask to merge stands as HQ answered its write; `null` where nobody asks. */
export interface MergeAskAnswer {
  readonly mergeAsk: HqMergeAsk | null;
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

/** A change's write, by its repository and number: its handle. */
export const changeHandle = (link: ChangeLink): string => `${link.repo}#${String(link.number)}`;

const detailOf = (read: ProjectionReads, appId: string, key: "releases" | "changes") => {
  const fact = read.fact("hqAppDetail", `${appId}/${key}`);
  return fact.kind === "known" ? fact.value : undefined;
};
const releasesOf = (read: ProjectionReads, appId: string): ReadonlyArray<Release> => {
  const value = detailOf(read, appId, "releases");
  return value?.kind === "releases" ? value.value : [];
};
const changeOf = (read: ProjectionReads, link: ChangeLink): HqChange | undefined => {
  const value = detailOf(read, link.appId, "changes");
  return value?.kind === "changes"
    ? value.value.find(({ repo, number }) => repo === link.repo && number === link.number)
    : undefined;
};
/** The jobs HQ's navigation lists for one of the application's environments. */
const jobsOf = (read: ProjectionReads, appId: string, projectId: ProjectId) => {
  const app = read.fact("hqApp", appId);
  if (app.kind !== "known" || app.value.environments === undefined) return undefined;
  return app.value.environments.find(
    (entry): entry is HqNavigationEnvironment =>
      entry.target.kind === "zerops" && entry.target.projectId === projectId,
  );
};

/** What a release says while the recipe has nothing on `main` to tag: HQ's own words for it. */
const NO_GROUP_MAIN = hqRefusalWords({ code: "conflict", reason: "no_group_main" });

/**
 * What a release of the offer asks HQ — its entries, named `tag` (the offer's suggestion by
 * default), tagging the `groupHead` read with the offer, the reviewed `plan`'s hash and production
 * when that plan creates services, and for a branch production the attachment and HQ's ready
 * preflight HQ accepts it by — or why nothing is sent: what the offer's gate says, that the
 * preflight has not vouched for it yet, or that the recipe has nothing on `main`, which the verbs
 * say where they are. Without a reviewed plan HQ itself refuses a release that would create one
 * (`release_creation_review_required`).
 */
export function releaseRequestOf(
  offer: Pick<ZeropsReleaseOffer, "git" | "gate" | "groupHead" | "suggestion" | "entries"> &
    Partial<Pick<ZeropsReleaseOffer, "releaseTarget">>,
  tag?: string,
  plan?: ReleaseServicePlan,
  /** Who production is for, as the plan's review named it; sent where the plan creates. */
  shape?: ProductionShape,
):
  | Omit<IntentOf<"release">, "orgId" | "appId">
  | { readonly refused: string; readonly says: boolean } {
  if (offer.git !== undefined && offer.git.delivery?.release.allowed !== true)
    return {
      refused: offer.git.delivery?.release.reason ?? "Checking what can be released…",
      says: false,
    };
  if (!offer.gate.allowed) return { refused: offer.gate.reason, says: false };
  const creates = offer.git === undefined && plan !== undefined && releasePlanCreates(plan);
  if (offer.groupHead === undefined) return { refused: NO_GROUP_MAIN, says: true };
  if (offer.git !== undefined && offer.git.preflight === undefined)
    return { refused: offer.git.check ?? GIT_PREFLIGHT_PENDING, says: false };
  return {
    kind: "release",
    tag: tag ?? offer.suggestion,
    groupHead: offer.groupHead,
    entries: offer.entries.map(({ service, commit }) => ({ service, sha: commit })),
    ...(creates && plan !== undefined
      ? {
          planHash: plan.hash,
          ...(shape === undefined ? {} : { productionShape: shape }),
          ...(offer.releaseTarget === undefined ? {} : { releaseTarget: offer.releaseTarget }),
        }
      : {}),
    ...(offer.git?.preflight === undefined
      ? {}
      : { git: { releaseTarget: offer.git.attachment, preflight: offer.git.preflight } }),
  };
}

const appDetail = (appId: string): DetailDemand => ({ family: "hqAppDetail", ownerId: appId });

/** A release HQ lists under the receipt's tag: its end, approved or refused in HQ's words. */
function releaseListed(
  read: ProjectionReads,
  appId: string,
  receipt: OperationReceipt,
): Settlement | null {
  const listed = releasesOf(read, appId).find(({ tag }) => tag === receipt.operationId);
  if (listed === undefined) return null;
  return listed.state === "approved"
    ? { kind: "succeeded" }
    : { kind: "failed", reason: listed.reason ?? "HQ refused this release." };
}

const releaseWrite: OperationKind<"release"> = {
  kind: "release",
  executor: "hq",
  reflected: (read, intent, receipt) => releaseListed(read, intent.appId, receipt) !== null,
  settledBy: (read, intent, receipt) => releaseListed(read, intent.appId, receipt),
  observedIn: (intent) => appDetail(intent.appId),
  // After a lost answer: the release under the very name it asked for.
  effectHandles: (read, intent) =>
    releasesOf(read, intent.appId).flatMap(({ tag }) => (tag === intent.tag ? [tag] : [])),
};

const rollBackWrite: OperationKind<"roll-back"> = {
  kind: "roll-back",
  executor: "hq",
  reflected: (read, intent, receipt) => releaseListed(read, intent.appId, receipt) !== null,
  settledBy: (read, intent, receipt) => releaseListed(read, intent.appId, receipt),
  observedIn: (intent) => appDetail(intent.appId),
  // After a lost answer: a new release listing the earlier one's entries, named by HQ.
  effectHandles: (read, intent) =>
    releasesOf(read, intent.appId).flatMap(({ tag, rollbackOf }) =>
      rollbackOf === intent.tag ? [tag] : [],
    ),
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
  reflected: (read, intent) => askedAgain(read, intent),
  settledBy: (read, intent) => (askedAgain(read, intent) ? { kind: "succeeded" } : null),
  effectHandles: (read, intent) => (askedAgain(read, intent) ? [environmentHandle(intent)] : []),
};

/** Whether HQ's navigation lists a job adding the service to the environment. */
const added = (read: ProjectionReads, intent: IntentOf<"add-service">) =>
  jobsOf(read, intent.appId, ProjectId.make(intent.projectId))?.jobs.some(
    ({ cause, service }) => cause === "add_service" && service === intent.service,
  ) ?? false;

const addServiceWrite: OperationKind<"add-service"> = {
  kind: "add-service",
  executor: "hq",
  reflected: (read, intent) => added(read, intent),
  settledBy: (read, intent) => (added(read, intent) ? { kind: "succeeded" } : null),
  effectHandles: (read, intent) => (added(read, intent) ? [environmentHandle(intent)] : []),
};

const mergeChangeWrite: OperationKind<"merge-change"> = {
  kind: "merge-change",
  executor: "hq",
  reflected: (read, intent) => (changeOf(read, intent.link)?.state ?? "open") !== "open",
  settledBy: (read, intent) => {
    const state = changeOf(read, intent.link)?.state ?? "open";
    if (state === "open") return null;
    return state === "closed"
      ? { kind: "failed", reason: "The change was closed without merging." }
      : { kind: "succeeded" };
  },
  observedIn: (intent) => appDetail(intent.link.appId),
  effectHandles: (read, intent) => {
    const change = changeOf(read, intent.link);
    return change !== undefined &&
      (((change.state === "adding" || change.state === "merging") &&
        change.head === intent.expectedHead) ||
        (change.state === "merged" && change.landedHead === intent.expectedHead))
      ? [changeHandle(intent.link)]
      : [];
  },
};

const stopAddingWrite: OperationKind<"stop-adding"> = {
  kind: "stop-adding",
  executor: "hq",
  reflected: (read, intent) => {
    const state = changeOf(read, intent.link)?.state;
    return state !== undefined && state !== "adding" && state !== "merging";
  },
  settledBy: (read, intent) => {
    const state = changeOf(read, intent.link)?.state;
    if (state === undefined || state === "adding" || state === "merging") return null;
    return state === "open"
      ? { kind: "succeeded" }
      : { kind: "failed", reason: "The change ended before adding could be stopped." };
  },
  observedIn: (intent) => appDetail(intent.link.appId),
  effectHandles: (read, intent) =>
    changeOf(read, intent.link)?.state === "open" ? [changeHandle(intent.link)] : [],
};

const closeChangeWrite: OperationKind<"close-change"> = {
  kind: "close-change",
  executor: "hq",
  reflected: (read, intent) => {
    const state = changeOf(read, intent.link)?.state;
    return state === "closed" || state === "merged";
  },
  settledBy: (read, intent) => {
    const state = changeOf(read, intent.link)?.state ?? "open";
    if (state === "open" || state === "adding" || state === "merging") return null;
    return state === "closed"
      ? { kind: "succeeded" }
      : { kind: "failed", reason: "The change was merged instead of closed." };
  },
  observedIn: (intent) => appDetail(intent.link.appId),
  effectHandles: (read, intent) =>
    changeOf(read, intent.link)?.state === "closed" ? [changeHandle(intent.link)] : [],
};

/** Whether HQ's detail holds the change as the Mate's it was handed to. */
const handed = (read: ProjectionReads, intent: IntentOf<"hand-change">) =>
  changeOf(read, intent.link)?.mateProjectId === intent.mateProjectId;

const handChangeWrite: OperationKind<"hand-change"> = {
  kind: "hand-change",
  executor: "hq",
  reflected: (read, intent) => handed(read, intent),
  settledBy: (read, intent) => {
    if (handed(read, intent)) return { kind: "succeeded" };
    return (changeOf(read, intent.link)?.state ?? "open") === "open"
      ? null
      : { kind: "failed", reason: "The change is merged or closed already." };
  },
  observedIn: (intent) => appDetail(intent.link.appId),
  effectHandles: (read, intent) => (handed(read, intent) ? [changeHandle(intent.link)] : []),
};

/**
 * An ask to merge and its taking back end with HQ's answer, which is the change as it stands
 * after: nothing waits on its records. Reflected once the application's changes show it.
 */
export const askMergeWrite: OperationKind<"ask-merge"> = {
  kind: "ask-merge",
  executor: "hq",
  reflected: (read, intent) => changeOf(read, intent.link)?.mergeAsk !== undefined,
};

export const takeBackMergeAskWrite: OperationKind<"take-back-merge-ask"> = {
  kind: "take-back-merge-ask",
  executor: "hq",
  reflected: (read, intent) => {
    const change = changeOf(read, intent.link);
    return change !== undefined && change.mergeAsk === undefined;
  },
};

const CHANGE_PRESS_KINDS = [
  "accept-revision",
  "stop-preview-build",
  "rebuild-version",
  "merge-reviewed-change",
  "ask-version-merge",
  "take-back-version-merge-ask",
  "close-reviewed-change",
  "hand-draft-author",
] as const;

type ChangePressKind = (typeof CHANGE_PRESS_KINDS)[number];
export type ChangePressIntent = IntentOf<ChangePressKind>;
export const isChangePress = (intent: { readonly kind: string }): intent is ChangePressIntent =>
  CHANGE_PRESS_KINDS.some((kind) => kind === intent.kind);

const changePresses = CHANGE_PRESS_KINDS.map((kind): OperationKind<ChangePressKind> => ({
  kind,
  executor: "hq",
  replayByRequestId: true,
  reflected: () => false,
}));

export const FLOW_WRITE_KINDS = [
  releaseWrite,
  rollBackWrite,
  redeployWrite,
  addServiceWrite,
  mergeChangeWrite,
  stopAddingWrite,
  closeChangeWrite,
  handChangeWrite,
  askMergeWrite,
  takeBackMergeAskWrite,
  ...changePresses,
] as const;

/** A flow write's intent, whichever it is. */
export type FlowWriteIntent = IntentOf<
  Exclude<(typeof FLOW_WRITE_KINDS)[number]["kind"], ChangePressKind>
>;
