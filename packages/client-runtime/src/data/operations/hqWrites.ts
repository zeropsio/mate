/**
 * The writes a creation makes at HQ, which HQ executes and answers at once: a Mate's birth, the Continue of an operation waiting for its maker, a project attached to an
 * application, a Mate's hand-over. After a lost answer, HQ's navigation showing the write's effect —
 * absent at the send — adopts it; a start, which HQ runs once under its own id, is also sent again
 * under it, and nothing else is sent again blindly.
 *
 * @module data/operations/hqWrites
 */
import type { HqAutoUpdatePolicy } from "@t3tools/shared/mateAutoUpdatePolicy";
import type { HqDeployAnswer } from "@t3tools/shared/hqDeploys";
import {
  hqStructuresScope,
  knownAppDeploys,
  knownStructure,
  type HqAppValue,
} from "../families/hqNavigation.ts";
import type {
  HqCreateBirth,
  HqEnvironmentStart,
  HqProjectMoveStart,
  HqPutLiveStart,
  MateAsks,
} from "../../zerops/hq/client.ts";
import type { HqDeletionChoice } from "../../zerops/hq/deletionPlan.ts";
import { removedForViewer, type OperationIntent } from "../model.ts";
import { operationById } from "../projections/placeOperations.ts";
import type { ProjectionReads } from "../store.ts";
import type { IntentOf, OperationKind, Settlement } from "./kind.ts";
import { keptProjectPress, type ProjectPressKind } from "./projectPress.ts";
import { shownInFacts } from "./shownInFacts.ts";
import { birthDeletionAcknowledgementId } from "../projections/birthDeletion.ts";
import { operationFailureWords } from "../../zerops/hq/operationFailure.ts";
import type { HqFollowValue } from "@t3tools/shared/hqFollow";

/** A Stage of an application, by its environment's name. */
interface StageTarget {
  readonly orgId: string;
  readonly appId: string;
  readonly name: string;
}

interface MateOperationStart {
  readonly orgId: string;
  readonly projectId: string;
  readonly id: string;
}

declare module "../model.ts" {
  interface OperationIntents {
    readonly "set-auto-update-policy": { readonly orgId: string; readonly enabled: boolean };
    readonly "update-mate-face": {
      readonly orgId: string;
      readonly projectId: string;
      readonly face: string;
    };
    /** Whether the Mate's stage, its main's preview, follows main (HQ's Stage). */
    readonly "set-mate-stage-follows": {
      readonly orgId: string;
      readonly projectId: string;
      readonly follows: boolean;
    };
    /** Who may ask the Mate (`MateAsks`), set by its owner. */
    readonly "set-mate-asks": {
      readonly orgId: string;
      readonly projectId: string;
      readonly asks: MateAsks;
    };
    readonly "answer-mate-services": {
      readonly orgId: string;
      readonly projectId: string;
      readonly answer: "create" | "not_now";
      readonly asks: ReadonlyArray<string>;
    };
    /** Today's main on the Mate's held stage (HQ's Update). */
    readonly "update-mate-stage": { readonly orgId: string; readonly projectId: string };
    /** A Stage's own After merge rule, `null` for as its application's. */
    readonly "set-stage-rule": StageTarget & { readonly value: HqFollowValue | null };
    /** What a Stage builds from: a branch, or `null` for `main`. */
    readonly "set-stage-source": StageTarget & { readonly branch: string | null };
    /** A Stage built from its source's head now (HQ's Update of that Stage). */
    readonly "update-stage": StageTarget;
    readonly "create-birth": HqCreateBirth & { readonly orgId: string };
    /**
     * An operation waiting for its maker (a birth's: its id), given their current access token;
     * `projectId` where it is the operation HQ shows on that project (a Mate's deletion), `appId`
     * where HQ shows it on that application or one of its productions (its deletion, a removal);
     * `row` where it is known only as the organization's waiting row, which waits `since` then.
     */
    readonly "continue-operation": {
      readonly orgId: string;
      readonly id: string;
      readonly row?: true;
      readonly since?: string;
      readonly projectId?: string;
      readonly appId?: string;
    };
    /**
     * The end of the waiting operation `id` HQ offers this reader, shown on the application `appId`,
     * its production included, on the project `projectId`, or on birth `birthId` in `appId`.
     */
    readonly "end-operation": {
      readonly orgId: string;
      readonly id: string;
    } & (
      | { readonly appId: string; readonly birthId?: string; readonly projectId?: undefined }
      | { readonly projectId: string; readonly appId?: undefined; readonly birthId?: undefined }
    );
    /**
     * A Mate's deletion, which HQ runs as its operation `id` on the person's token; `keptGit: "keep"`
     * keeps its application's Git once its last Mate is gone. `elsewhere`: the person was told
     * another organization has its project, so HQ only drops its records.
     */
    readonly "start-mate-deletion": {
      readonly orgId: string;
      readonly projectId: string;
      readonly id: string;
      readonly keptGit?: "keep";
      readonly elsewhere?: true;
      /** As reviewed on its project's page: the plan's application, basis and choices. */
      readonly review?: {
        readonly appId: string;
        readonly basis: string;
        readonly choices: ReadonlyArray<HqDeletionChoice>;
      };
    };
    /** A Mate's restart, which HQ runs as its operation `id` on the person's token. */
    readonly "start-mate-restart": MateOperationStart;
    readonly "start-mate-stop": MateOperationStart;
    readonly "start-mate-start": MateOperationStart;
    readonly "start-mate-rename": MateOperationStart & { readonly name: string };
    /**
     * A production's removal, which HQ runs as its operation `id` on the person's token, deleting
     * its project too where `deleteProject` (the fate the person reviewed).
     */
    readonly "start-production-removal": {
      readonly orgId: string;
      readonly appId: string;
      readonly projectId: string;
      readonly id: string;
      readonly deleteProject: boolean;
    };
    /**
     * A Zerops Stage's removal by its environment's name, which HQ runs as its operation `id` on
     * the person's token (`stage_removal` on the application): its project goes with its services
     * and data where `deleteProject`, and `environmentId` binds it to the Stage the person read.
     */
    readonly "start-stage-removal": StageTarget & {
      readonly id: string;
      readonly deleteProject: boolean;
      readonly environmentId: string;
    };
    /**
     * An application's deletion as the person reviewed it, which HQ runs as its operation `id` on
     * their token: `basis` names HQ's plan and `choices` what they set in it.
     */
    readonly "start-app-deletion": {
      readonly orgId: string;
      readonly appId: string;
      readonly id: string;
      readonly basis: string;
      readonly choices: ReadonlyArray<HqDeletionChoice>;
    };
    /**
     * A stage or a production added to the application, which HQ runs as its `environment`
     * operation `start.id` on the person's token.
     */
    readonly "start-environment": {
      readonly orgId: string;
      readonly appId: string;
      readonly start: HqEnvironmentStart;
    };
    /**
     * The deploy key of the application's environment `name` set up or renewed, which HQ runs as
     * its `deploy_key` operation `id` on the person's token.
     */
    readonly "start-deploy-key": {
      readonly orgId: string;
      readonly appId: string;
      readonly name: string;
      readonly id: string;
    };
    /**
     * The application's *Put live*, which HQ runs as its `put_live` operation `start.id` on the
     * person's token: its production made, then released to.
     */
    readonly "start-put-live": {
      readonly orgId: string;
      readonly appId: string;
      readonly start: HqPutLiveStart;
    };
    /**
     * A project's move, which HQ runs as its operation `id` on the person's token: its placement
     * (with `newApp`, into a new application) at once, its Zerops name after its application then.
     */
    readonly "start-project-move": HqProjectMoveStart & {
      readonly orgId: string;
      readonly projectId: string;
    };
    /**
     * An application's rename, which HQ runs as its operation `id` on the person's token: its name
     * at once, each of its projects' Zerops names after it then.
     */
    readonly "start-app-rename": {
      readonly orgId: string;
      readonly appId: string;
      readonly id: string;
      readonly name: string;
    };
    readonly "delete-birth": {
      readonly orgId: string;
      readonly appId: string;
      readonly birthId: string;
      readonly id: string;
    };
    readonly "acknowledge-birth-deletion": {
      readonly orgId: string;
      readonly id: string;
      readonly settlement: Settlement;
    };
    /** A Mate's hand-over to `ownerUserId` (a person's id), which HQ runs as its operation `id` on the person's token. */
    readonly "start-mate-handover": {
      readonly orgId: string;
      readonly projectId: string;
      readonly id: string;
      readonly ownerUserId: string;
    };
  }
  interface OperationResults {
    readonly "set-auto-update-policy": { readonly policy: HqAutoUpdatePolicy };
    readonly "create-birth": { readonly appId: string; readonly birthId: string };
    /** The rollout HQ handed the Update over to. */
    readonly "update-stage": { readonly deploys: HqDeployAnswer | undefined };
  }
}

const appOf = (read: ProjectionReads, appId: string): HqAppValue | undefined => {
  const app = read.fact("hqApp", appId);
  return app.kind === "known" ? app.value : undefined;
};
const placementOf = (read: ProjectionReads, projectId: string) => {
  const placement = read.fact("placement", projectId);
  return placement.kind === "known" ? placement.value : undefined;
};
const structureOf = knownStructure;
const birthsOf = (read: ProjectionReads, appId: string) => structureOf(read, appId)?.births ?? [];

/** A kind whose effect a fact of HQ's navigation shows, and whose answer is its end. */
function shown<Kind extends keyof import("../model.ts").OperationIntents & string>(
  kind: Kind,
  targetOf: (intent: IntentOf<Kind>) => string,
  shows: (read: ProjectionReads, intent: IntentOf<Kind>) => boolean,
): OperationKind<Kind> {
  return { kind, executor: "hq", ...shownInFacts(targetOf, shows) };
}

/**
 * A start HQ runs once under its own id, however often it is sent: the same person's same start sent
 * again is answered as the first one was (mate-hq `startReplay`).
 */
function started<Kind extends keyof import("../model.ts").OperationIntents & string>(
  ...declared: Parameters<typeof shown<Kind>>
): OperationKind<Kind> {
  return { ...shown(...declared), replayByRequestId: true };
}

/** A start whose answer the window waits for across a reload (`PROJECT_PRESS_KINDS`). */
function startedPress<Kind extends ProjectPressKind>(
  ...declared: Parameters<typeof started<Kind>>
): OperationKind<Kind> {
  return { ...started(...declared), keptPress: keptProjectPress };
}

/** The birth whose operation is `id`, in whichever application of the organization holds it. */
const operationBirth = (read: ProjectionReads, orgId: string, id: string) =>
  read
    .members(hqStructuresScope(orgId))
    .ids.flatMap((appId) => birthsOf(read, appId))
    .find((birth) => birth.id === id);

/** The operation `id` as HQ shows it on the application or on one of its environments. */
const appOperation = (read: ProjectionReads, appId: string, id: string) => {
  const structure = structureOf(read, appId);
  return operationById(
    {
      ...(structure?.operation === undefined ? {} : { operation: structure.operation }),
      ...(structure?.places === undefined ? {} : { places: structure.places }),
      environments: (knownAppDeploys(read, appId)?.environments ?? []).map((environment) => ({
        name: environment.name,
        ...("operation" in environment && environment.operation !== undefined
          ? { operation: environment.operation }
          : {}),
      })),
    },
    id,
  );
};

const createBirth: OperationKind<"create-birth"> = {
  kind: "create-birth",
  executor: "hq",
  replayByRequestId: true,
  keptPress: keptProjectPress,
  // In the application it names, or, for a new one, the application HQ answered with; a Mate on a
  // project that exists, where HQ places it: the project's open birth holds the id.
  reflected: (read, intent, receipt) => {
    const result = receipt.acceptance.kind === "accepted" ? receipt.acceptance.result : undefined;
    const appId =
      intent.appId ?? (result !== undefined && "appId" in result ? result.appId : undefined);
    if (appId !== undefined && birthsOf(read, appId).some((birth) => birth.id === intent.id))
      return true;
    return (
      intent.projectId !== undefined &&
      (placementOf(read, intent.projectId)?.mate?.birthId === intent.id ||
        operationBirth(read, intent.orgId, intent.id)?.projectId === intent.projectId)
    );
  },
};

/**
 * HQ's answer is its end. Its operation — a birth's, an access change's `access:<id>`, or one HQ
 * shows on a project or an application — waiting for nobody's Continue shows it: HQ took the fresh
 * token, and a lost answer is adopted once navigation shows that (`continueBy` was present at the
 * send, or Continue was not offered). A project's operation also shows it by giving way to another,
 * or by its project no longer placed: it ran on to its end.
 */
const continueOperation = shown(
  "continue-operation",
  (intent) => intent.id,
  (read, intent) => {
    if (intent.row === true) {
      const waits = read.fact("hqOrgWaits", intent.orgId);
      return (
        waits.kind === "known" &&
        !(waits.value.rows ?? []).some(
          (row) =>
            row.kind === "operation" &&
            row.key === intent.id &&
            // Stopped again since: this Continue was taken.
            (intent.since === undefined || row.since === intent.since),
        )
      );
    }
    if (intent.appId !== undefined) {
      const app = read.fact("hqApp", intent.appId);
      if (removedForViewer(app)) return true;
      if (app.kind !== "known") return false;
      return appOperation(read, intent.appId, intent.id)?.continueBy === undefined;
    }
    if (intent.projectId === undefined) {
      const deletion = read.fact("hqBirthDeletion", intent.id);
      if (deletion.kind === "known") return deletion.value.operation.continueBy === undefined;
      const birth = operationBirth(read, intent.orgId, intent.id);
      if (birth !== undefined)
        return birth.operation !== undefined && birth.operation.continueBy === undefined;
      const access = read.fact("hqAccessOperation", intent.id);
      return (
        access.kind === "known" &&
        access.value.operation !== null &&
        access.value.operation.continueBy === undefined
      );
    }
    const placement = read.fact("placement", intent.projectId);
    if (removedForViewer(placement)) return true;
    if (placement.kind !== "known") return false;
    const operation = placement.value.operation;
    return operation?.id !== intent.id || operation.continueBy === undefined;
  },
);

/** Whether what a holder shows says its operation `id` ended: gone from it, or failed `ended`. */
const endedOn = (
  operation: { readonly id: string; readonly failure?: { readonly code: string } } | undefined,
  id: string,
) => operation?.id !== id || operation.failure?.code === "ended";

/**
 * HQ's answer is its end. The application, its production or the project showing the operation
 * ended (its failure `ended`), or no longer showing it, or no longer there, adopts a lost answer.
 * A birth's disappearance does not prove its End: HQ also stops showing an unbound Chief birth
 * to another reader when its maker continues it. One shown running or still waiting is not ended.
 */
const endOperation = shown(
  "end-operation",
  (intent) => intent.id,
  (read, intent) => {
    if (intent.appId !== undefined) {
      // A reader's navigation may hide the birth even while it continues. Only HQ's answer proves
      // this End; a lost answer remains uncertain.
      if (intent.birthId !== undefined) return false;
      const app = read.fact("hqApp", intent.appId);
      if (removedForViewer(app)) return true;
      if (app.kind !== "known") return false;
      return endedOn(appOperation(read, intent.appId, intent.id), intent.id);
    }
    const placement = read.fact("placement", intent.projectId);
    if (removedForViewer(placement)) return true;
    return placement.kind === "known" && endedOn(placement.value.operation, intent.id);
  },
);

/**
 * HQ's answer is its end: its operation runs on without the tab. Navigation showing this operation's id on the project, whatever its state, or the project
 * no longer placed, adopts a lost answer.
 */
const startMateDeletion = startedPress(
  "start-mate-deletion",
  (intent) => intent.projectId,
  (read, intent) => {
    const placement = read.fact("placement", intent.projectId);
    if (removedForViewer(placement)) return true;
    const operation = placement.kind === "known" ? placement.value.operation : undefined;
    return operation?.id === intent.id;
  },
);

/**
 * HQ's answer is its end. Navigation showing the restart under its id on the project, open or
 * ended, or the project no longer placed, adopts a lost answer.
 */
const startMateRestart = started(
  "start-mate-restart",
  (intent) => intent.projectId,
  (read, intent) => {
    const placement = read.fact("placement", intent.projectId);
    if (removedForViewer(placement)) return true;
    return placement.kind === "known" && placement.value.operation?.id === intent.id;
  },
);

/** After a lost answer, only the operation with the id of the press proves HQ took it. */
const mateStartShown = (read: ProjectionReads, intent: MateOperationStart): boolean =>
  placementOf(read, intent.projectId)?.operation?.id === intent.id;

const startMateStop = started("start-mate-stop", (intent) => intent.projectId, mateStartShown);
const startMateStart = started("start-mate-start", (intent) => intent.projectId, mateStartShown);
const startMateRename = started("start-mate-rename", (intent) => intent.projectId, mateStartShown);

/**
 * HQ's answer is its end. Navigation showing the production's removal open, or the production no
 * longer among its application's environments, adopts a lost answer.
 */
const startProductionRemoval = startedPress(
  "start-production-removal",
  (intent) => intent.projectId,
  (read, intent) => {
    const app = read.fact("hqApp", intent.appId);
    if (removedForViewer(app)) return true;
    const environments = knownAppDeploys(read, intent.appId)?.environments;
    if (app.kind !== "known" || environments === undefined) return false;
    const production = environments.find(
      (environment) =>
        environment.tier === "production" &&
        environment.target.kind === "zerops" &&
        environment.target.projectId === intent.projectId,
    );
    if (production === undefined) return true;
    const operation = "operation" in production ? production.operation : undefined;
    return operation?.kind === "production_removal" && operation.failure === undefined;
  },
);

/**
 * HQ's answer is its end. Navigation showing this removal's id on the application, or the Stage no
 * longer among its application's environments, adopts a lost answer.
 */
const startStageRemoval = startedPress(
  "start-stage-removal",
  (intent) => intent.appId,
  (read, intent) => {
    const app = read.fact("hqApp", intent.appId);
    if (removedForViewer(app)) return true;
    if (appOperation(read, intent.appId, intent.id) !== undefined) return true;
    const environments = knownAppDeploys(read, intent.appId)?.environments;
    return (
      environments !== undefined &&
      !environments.some((environment) => environment.name === intent.name)
    );
  },
);

/**
 * HQ's answer is its end. Navigation showing this operation's id on the application, whatever its state, or the
 * application gone, adopts a lost answer.
 */
const startAppDeletion = startedPress(
  "start-app-deletion",
  (intent) => intent.appId,
  (read, intent) => {
    const app = read.fact("hqApp", intent.appId);
    if (removedForViewer(app)) return true;
    return structureOf(read, intent.appId)?.operation?.id === intent.id;
  },
);

/**
 * HQ's answer is its end: its operation runs on without the tab. Navigation showing the operation
 * under its id on the application, open or ended, adopts a lost answer; the same id sent again is
 * answered as taken.
 */
const startEnvironment = startedPress(
  "start-environment",
  (intent) => intent.appId,
  (read, { appId, start }) => appOperation(read, appId, start.id) !== undefined,
);

const startDeployKey = started(
  "start-deploy-key",
  (intent) => intent.appId,
  (read, intent) => structureOf(read, intent.appId)?.operation?.id === intent.id,
);

const startPutLive = started(
  "start-put-live",
  (intent) => intent.appId,
  (read, intent) => appOperation(read, intent.appId, intent.start.id) !== undefined,
);

/**
 * HQ's answer is its end: its operation runs on without the tab. Navigation showing the project
 * with this move (`id`), or placed where it moves in an application that stands (the start writes
 * the placement, and a move that ended done shows no operation), adopts a lost answer.
 */
const startProjectMove = startedPress(
  "start-project-move",
  (intent) => intent.projectId,
  (read, intent) => {
    const placement = placementOf(read, intent.projectId);
    return (
      placement?.operation?.id === intent.id ||
      (intent.to.appId !== null &&
        placement?.appId === intent.to.appId &&
        placement.kind === intent.to.kind)
    );
  },
);

/**
 * HQ's answer is its end. Navigation showing the application with this rename (`id`), or with the
 * new name (the start writes it, and a rename that ended done shows no operation), adopts a lost
 * answer.
 */
const startAppRename: OperationKind<"start-app-rename"> = {
  kind: "start-app-rename",
  executor: "hq",
  replayByRequestId: true,
  ...shownInFacts<IntentOf<"start-app-rename">>(
    (intent) => intent.appId,
    (read, intent) => {
      return (
        structureOf(read, intent.appId)?.operation?.id === intent.id ||
        appOf(read, intent.appId)?.name === intent.name
      );
    },
  ),
  effectHandles: (read, intent) => {
    if (structureOf(read, intent.appId)?.operation?.id === intent.id) return [intent.id];
    return appOf(read, intent.appId)?.name === intent.name ? [intent.appId] : [];
  },
};

/** The start is only accepted until HQ's own retained outcome says how it ended. */
const deleteBirth: OperationKind<"delete-birth"> = {
  kind: "delete-birth",
  executor: "hq",
  replayByRequestId: true,
  keptPress: keptProjectPress,
  reflected: (read, intent) => {
    const fact = read.fact("hqBirthDeletion", intent.id);
    return fact.kind === "known" && fact.value.birthId === intent.birthId;
  },
  settledBy: (read, intent) => {
    const fact = read.fact("hqBirthDeletion", intent.id);
    if (fact.kind !== "known" || fact.value.birthId !== intent.birthId) {
      const acknowledgement = read.operation(
        birthDeletionAcknowledgementId(intent.orgId, intent.id),
      );
      return acknowledgement?.intent.kind === "acknowledge-birth-deletion"
        ? acknowledgement.intent.settlement
        : null;
    }
    const { operation, outcome } = fact.value;
    if (operation.failure !== undefined && operation.continueBy === undefined)
      return { kind: "failed", reason: operationFailureWords(operation.failure, "birth_deletion") };
    return outcome === "done" || outcome === "unconfirmed_setup" ? { kind: "succeeded" } : null;
  },
  effectHandles: (read, intent) => {
    const fact = read.fact("hqBirthDeletion", intent.id);
    return fact.kind === "known" && fact.value.birthId === intent.birthId ? [intent.id] : [];
  },
};

const acknowledgeBirthDeletion: OperationKind<"acknowledge-birth-deletion"> = {
  kind: "acknowledge-birth-deletion",
  executor: "hq",
  reflected: (_read, _intent, receipt) => receipt.outcome.kind === "succeeded",
};

const updateMateFace = shown(
  "update-mate-face",
  (intent) => intent.projectId,
  (read, intent) => placementOf(read, intent.projectId)?.mate?.face === intent.face,
);

/** Navigation showing the Mate's stage following, or held, as asked adopts a lost answer. */
const setMateStageFollows = shown(
  "set-mate-stage-follows",
  (intent) => intent.projectId,
  (read, intent) => placementOf(read, intent.projectId)?.mate?.stage?.follows === intent.follows,
);

/** Navigation showing the Mate asked as set adopts a lost answer. */
const setMateAsks = shown(
  "set-mate-asks",
  (intent) => intent.projectId,
  (read, intent) => (placementOf(read, intent.projectId)?.mate?.asks ?? "owner") === intent.asks,
);

/** HQ's answer is its end: the stage's row reads the deploy from the Mate's runs report. */
const updateMateStage: OperationKind<"update-mate-stage"> = {
  kind: "update-mate-stage",
  executor: "hq",
  reflected: (_read, _intent, receipt) => receipt.outcome.kind === "succeeded",
};

/**
 * HQ's answer is its end: its operation runs on without the tab. Navigation showing this
 * hand-over (`id`) on the project, or the project no longer placed, adopts a lost answer; a press
 * again sends the same id, which HQ answers again.
 */
const startMateHandover = started(
  "start-mate-handover",
  (intent) => intent.projectId,
  (read, intent) => {
    const placement = read.fact("placement", intent.projectId);
    if (removedForViewer(placement)) return true;
    return placement.kind === "known" && placement.value.operation?.id === intent.id;
  },
);

/** HQ's answer is a Stage write's end: navigation carries the Stage as it then stands. */
const answeredByHq = <Kind extends "set-stage-rule" | "set-stage-source" | "update-stage">(
  kind: Kind,
): OperationKind<Kind> => ({
  kind,
  executor: "hq",
  reflected: (_read, _intent, receipt) => receipt.outcome.kind === "succeeded",
});

/** Each HQ write's kind. */
const setAutoUpdatePolicy: OperationKind<"set-auto-update-policy"> = {
  kind: "set-auto-update-policy",
  executor: "hq",
  reflected: (read, intent, receipt) => {
    const policy = read.fact("hqAutoUpdatePolicy", intent.orgId);
    const result = receipt.acceptance.kind === "accepted" ? receipt.acceptance.result : undefined;
    return (
      policy.kind === "known" &&
      result !== undefined &&
      "policy" in result &&
      policy.value.revision >= result.policy.revision
    );
  },
  // No adoption predicate: another admin's identical write cannot settle our lost answer.
};
export const HQ_WRITE_KINDS = [
  setAutoUpdatePolicy,
  updateMateFace,
  setMateStageFollows,
  setMateAsks,
  shown(
    "answer-mate-services",
    (intent) => intent.projectId,
    (read, intent) => {
      const mate = placementOf(read, intent.projectId)?.mate;
      return (
        mate != null &&
        (mate.serviceAsks ?? []).every(
          ({ id, answer }) => !intent.asks.includes(id) || answer === intent.answer,
        )
      );
    },
  ),
  updateMateStage,
  answeredByHq("set-stage-rule"),
  answeredByHq("set-stage-source"),
  answeredByHq("update-stage"),
  createBirth,
  continueOperation,
  endOperation,
  startMateDeletion,
  startMateRestart,
  startMateStop,
  startMateStart,
  startMateRename,
  startProductionRemoval,
  startStageRemoval,
  startAppDeletion,
  startEnvironment,
  startDeployKey,
  startPutLive,
  startProjectMove,
  startAppRename,
  deleteBirth,
  acknowledgeBirthDeletion,
  startMateHandover,
] as const;

export type HqWriteIntent = Extract<
  OperationIntent,
  { readonly kind: (typeof HQ_WRITE_KINDS)[number]["kind"] }
>;
