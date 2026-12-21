import type { HqProblem } from "@t3tools/shared/hqProblems";
import type { CreateReleaseRequest, ReleaseServicePlan } from "@t3tools/shared/hqRelease";
/** Release and environment presses keep their progress in the account data layer. */
import { RegistryContext } from "@effect/atom-react";
import {
  flowAnswer,
  releaseRequestOf,
  type FlowWriteIntent,
  type GitReleaseCut,
} from "@t3tools/client-runtime/data";
import { canOpenNamedChange, flowVerbKey, type FlowVerb } from "@t3tools/client-runtime/zerops";
import {
  HQ_WRITE_UNCERTAIN,
  hqRefusalWords,
  type AppDeployRollout,
} from "@t3tools/client-runtime/zerops/hq";
import type { HqDeployAnswer } from "@t3tools/shared/hqDeploys";
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import { useCallback, useContext, useMemo, useSyncExternalStore } from "react";

import { useAccountOperations, type AccountOperations } from "./accountOperations";
import type { ZeropsProjectFlow } from "./projectFlows";
import type { ReviewTarget } from "./review";
import { useAccountDataOptional } from "./ZeropsAccountData";

export type ChangeVerb = "draft" | "accept" | "merge";
type ChangeOffer = Pick<HqNavigationChange, "number" | "standing" | "may" | "asks">;

/** Chat references open a readable change. Named writes require HQ's offer. */
export function changeReviewTarget(
  groupId: string,
  change: ChangeOffer | undefined,
  verb?: ChangeVerb,
): Extract<ReviewTarget, { kind: "change" }> | undefined {
  if (change === undefined || !canOpenNamedChange(change, verb)) return undefined;
  return { kind: "change", groupId, number: change.number };
}

/**
 * How a verb went, for the surface it was pressed on: the review stays open and says what
 * happened (pass 16, R6). A refusal carries the sentence `trouble` says too.
 */
export type FlowVerbOutcome =
  /**
   * Taken; a release and a roll back name the tag they made, which their review follows. A verb that
   * asked for deploys carries where HQ answered they stand; none where its answer was lost and HQ's
   * records showed it — HQ's navigation brings the jobs either way.
   */
  | {
      readonly ok: true;
      readonly requestId: string;
      readonly tag?: string | undefined;
      readonly deploys?: HqDeployAnswer | undefined;
      /** The rollout its deploys are of: what an answer that handed planning over follows. */
      readonly rollout?: AppDeployRollout | undefined;
    }
  | {
      readonly ok: false;
      readonly reason: string;
      readonly problems?: ReadonlyArray<HqProblem>;
      /** HQ's code for it, where the verb's operation keeps one (a merge's `too_large`). */
      readonly code?: string;
    };

export interface FlowVerbs {
  /** The verbs on their way, by `flowVerbKey`: a row shows its own and takes no second press. */
  readonly pending: ReadonlySet<string>;
  /** What the last verb's refusal said, until the next verb. */
  readonly trouble: string | null;
  /**
   * A release of what the flow's offer shows: its `entries`, named its chosen tag (the next patch
   * by default), tagging the `groupHead` it was read with.
   */
  readonly release: (
    flow: ZeropsProjectFlow,
    tag?: string,
    plan?: ReleaseServicePlan,
    candidateKey?: string,
    reviewed?: CreateReleaseRequest,
    /** A branch production's release of chosen merges, with HQ's preflight of that cut. */
    gitCut?: GitReleaseCut,
  ) => Promise<FlowVerbOutcome>;
  readonly askRollback: (flow: ZeropsProjectFlow, tag: string) => Promise<FlowVerbOutcome>;
  /** Push tag again: the release `tag`'s tag in the code repository `repo`, to GitHub once more. */
  readonly pushTagAgain: (
    flow: ZeropsProjectFlow,
    tag: string,
    repo: string,
  ) => Promise<FlowVerbOutcome>;
  /** A new release listing an earlier release's entries (guide 5.6). */
  readonly rollBack: (flow: ZeropsProjectFlow, tag: string) => Promise<FlowVerbOutcome>;
  /**
   * "Run again": the environment `projectId`'s newest deploy of `service`, at `sha`, asked again;
   * on its way until HQ's navigation brings a newer job than `after`.
   */
  readonly redeploy: (
    flow: ZeropsProjectFlow,
    projectId: string,
    deploy: { readonly service: string; readonly sha: string; readonly after: string },
  ) => Promise<FlowVerbOutcome>;
  /** "Add <service>": a service the environment's tier declares and its project lacks. */
  readonly addService: (
    flow: ZeropsProjectFlow,
    projectId: string,
    service: string,
  ) => Promise<FlowVerbOutcome>;
}

/** What a second press of a verb that is still on its way says: the first one is the one that counts. */
const VERB_ALREADY_RUNNING = "It is already on its way.";
/** What a verb says when its project's flow has not been read at all. */
const NOT_READ_YET = "This project has not been read yet.";
/** What a release says while the recipe has nothing on `main` to tag: HQ's own words for it. */
const NO_GROUP_MAIN = hqRefusalWords({ code: "conflict", reason: "no_group_main" });

const refused = (reason: string): FlowVerbOutcome => ({ ok: false, reason });

/** The verbs on their way and the last refusal, for one account's operations. */
interface Board {
  pending: ReadonlySet<string>;
  trouble: string | null;
  readonly listeners: Set<() => void>;
}

const boards = new WeakMap<AccountOperations, Board>();

function boardOf(operations: AccountOperations): Board {
  let board = boards.get(operations);
  if (board === undefined) {
    board = { pending: new Set(), trouble: null, listeners: new Set() };
    boards.set(operations, board);
  }
  return board;
}

function publish(board: Board, change: Partial<Pick<Board, "pending" | "trouble">>): void {
  Object.assign(board, change);
  for (const listener of board.listeners) listener();
}

export function useFlowVerbs(): FlowVerbs {
  const operations = useAccountOperations();
  const account = useAccountDataOptional();
  const registry = useContext(RegistryContext);
  const orgId = account?.orgId ?? null;
  const data = account?.data;
  const board = boardOf(operations);
  const subscribe = useCallback(
    (listener: () => void) => {
      board.listeners.add(listener);
      return () => {
        board.listeners.delete(listener);
      };
    },
    [board],
  );
  const pending = useSyncExternalStore(subscribe, () => board.pending);
  const trouble = useSyncExternalStore(subscribe, () => board.trouble);

  /**
   * Sends the verb's intent as the account's operation, the verb on its way from the press until
   * its end. HQ's refusal is handed back in its words — and said where the verbs are, for a verb
   * whose refusal `says` — and its answer is the outcome.
   */
  const run = useCallback(
    async (
      verb: FlowVerb,
      intent: (orgId: string) => FlowWriteIntent,
      says: boolean,
    ): Promise<FlowVerbOutcome> => {
      if (orgId === null || data === undefined) return refused(NOT_READ_YET);
      const key = flowVerbKey(verb);
      if (board.pending.has(key)) return refused(VERB_ALREADY_RUNNING);
      publish(board, { pending: new Set(board.pending).add(key) });
      const done = () => {
        const next = new Set(board.pending);
        next.delete(key);
        publish(board, { pending: next });
      };
      const { requestId, progress } = await operations.submit(intent(orgId)).catch((cause) => {
        done();
        throw cause;
      });
      const reason =
        progress.stage === "refused"
          ? progress.reason
          : progress.stage === "unsent"
            ? (progress.reason ?? "HQ could not be reached.")
            : progress.stage === "uncertain"
              ? HQ_WRITE_UNCERTAIN
              : null;
      // Nothing was taken: nothing is on its way.
      if (progress.stage === "refused" || progress.stage === "unsent") done();
      else void operations.untilEnd(requestId, orgId).then(done);
      if (reason !== null) {
        if (says) publish(board, { trouble: reason });
        return {
          ok: false,
          reason,
          ...(progress.stage === "refused" && progress.problems !== undefined
            ? { problems: progress.problems }
            : {}),
          ...(progress.stage === "refused" && progress.code !== undefined
            ? { code: progress.code }
            : {}),
        };
      }
      if (says) publish(board, { trouble: null });
      const answer = registry.get(data.project(flowAnswer, requestId));
      return {
        ok: true,
        requestId,
        tag: answer?.tag,
        deploys: answer?.deploys,
        rollout: answer?.rollout,
      };
    },
    [board, data, operations, orgId, registry],
  );

  /** Says a refusal decided before anything is sent, where the verbs are. */
  const refuse = useCallback(
    (reason: string): FlowVerbOutcome => {
      publish(board, { trouble: reason });
      return refused(reason);
    },
    [board],
  );

  const release = useCallback(
    (
      flow: ZeropsProjectFlow,
      tag?: string,
      plan?: ReleaseServicePlan,
      candidateKey?: string,
      reviewed?: CreateReleaseRequest,
      gitCut?: GitReleaseCut,
    ): Promise<FlowVerbOutcome> => {
      // HQ keeps the shape its review named on production: a release naming none follows it.
      const request = releaseRequestOf(
        flow.release,
        tag,
        plan,
        undefined,
        candidateKey,
        reviewed,
        gitCut,
      );
      if ("refused" in request)
        return Promise.resolve(request.says ? refuse(request.refused) : refused(request.refused));
      return run(
        { kind: "release", groupId: flow.groupId },
        (orgId) => ({ ...request, orgId, appId: flow.groupId }),
        true,
      );
    },
    [refuse, run],
  );

  const askRollback = useCallback(
    (flow: ZeropsProjectFlow, tag: string): Promise<FlowVerbOutcome> =>
      run(
        { kind: "ask-rollback", groupId: flow.groupId, tag },
        (orgId) => ({ kind: "ask-rollback", orgId, appId: flow.groupId, tag }),
        false,
      ),
    [run],
  );

  const pushTagAgain = useCallback(
    (flow: ZeropsProjectFlow, tag: string, repo: string): Promise<FlowVerbOutcome> =>
      run(
        { kind: "push-tag-again", groupId: flow.groupId, tag, repo },
        (orgId) => ({ kind: "push-tag-again", orgId, appId: flow.groupId, tag, repo }),
        false,
      ),
    [run],
  );

  const rollBack = useCallback(
    (flow: ZeropsProjectFlow, earlier: string): Promise<FlowVerbOutcome> => {
      if (flow.release.git !== undefined)
        return Promise.resolve(refused("A branch production offers no roll back."));
      const groupHead = flow.repos?.find((repo) => repo.name === RECIPE_REPO)?.mainHead;
      if (groupHead == null) return Promise.resolve(refuse(NO_GROUP_MAIN));
      return run(
        { kind: "roll-back", groupId: flow.groupId, tag: earlier },
        (orgId) => ({ kind: "roll-back", orgId, appId: flow.groupId, tag: earlier, groupHead }),
        true,
      );
    },
    [refuse, run],
  );

  const redeploy = useCallback(
    (
      flow: ZeropsProjectFlow,
      projectId: string,
      deploy: { readonly service: string; readonly sha: string; readonly after: string },
    ): Promise<FlowVerbOutcome> => {
      const row = flow.environmentInputs.find(
        (entry) => entry.target.kind === "zerops" && entry.target.projectId === projectId,
      );
      if (row === undefined || row.target.kind !== "zerops")
        return Promise.resolve(refused(NOT_READ_YET));
      const target = row.target;
      return run(
        { kind: "redeploy", groupId: flow.groupId, projectId, service: deploy.service },
        (orgId) => ({
          kind: "redeploy",
          orgId,
          appId: flow.groupId,
          projectId: target.projectId,
          environment: row.environment,
          ...deploy,
        }),
        false,
      );
    },
    [run],
  );

  const addService = useCallback(
    (flow: ZeropsProjectFlow, projectId: string, service: string): Promise<FlowVerbOutcome> => {
      const row = flow.environmentInputs.find(
        (entry) => entry.target.kind === "zerops" && entry.target.projectId === projectId,
      );
      if (row === undefined || row.target.kind !== "zerops")
        return Promise.resolve(refused(NOT_READ_YET));
      const target = row.target;
      return run(
        { kind: "add-service", groupId: flow.groupId, projectId, service },
        (orgId) => ({
          kind: "add-service",
          orgId,
          appId: flow.groupId,
          projectId: target.projectId,
          environment: row.environment,
          service,
        }),
        false,
      );
    },
    [run],
  );

  return useMemo(
    () => ({
      pending,
      trouble,
      release,
      askRollback,
      pushTagAgain,
      rollBack,
      redeploy,
      addService,
    }),
    [addService, askRollback, pending, pushTagAgain, redeploy, release, rollBack, trouble],
  );
}
