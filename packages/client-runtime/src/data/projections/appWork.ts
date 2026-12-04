import type { EnvironmentId } from "@t3tools/contracts";
import { releasePermission } from "@t3tools/shared/zeropsPermissions";
import { APP_WORK_PROTOCOL } from "@t3tools/shared/hqStream";
import { changeWorkKey, workReference, type HqWork, type HqWorkRow } from "@t3tools/shared/hqWork";
import { mayCreateProjects } from "@t3tools/shared/zeropsRoles";
import type { HqChange } from "@t3tools/shared/hqChanges";

import { changeReviewActions, type ReviewAction } from "../../zerops/changeAct.ts";
import { changePastActor } from "../../zerops/changeStatus.ts";
import { changeReviewLook } from "../../zerops/draftLook.ts";
import { nameUnderApp } from "../../zerops/groups.ts";
import type { WorkChangeEvidence } from "../../zerops/work/workStep.ts";
import { appWorkRecordId, hqAppWorkScope } from "../families/hqAppWork.ts";
import { hqProtocolOf } from "../families/hqProtocol.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { sameValue } from "./equal.ts";
import { scopeFreshness } from "./freshness.ts";
import { hqAppMateWork, placementName } from "./hqNavigation.ts";
import { hqMateOverview } from "./hqMates.ts";
import {
  applicationFacts,
  applicationProjects,
  decided,
  livePermissionFacts,
} from "./permissionFacts.ts";
import { zeropsPeople, zeropsViewerId } from "./zeropsPeople.ts";
import { platformMembership } from "./platformCapabilities.ts";

export type AppWorkRow = Omit<HqWorkRow, "state"> & {
  readonly state: HqWorkRow["state"] | "unknown";
  readonly key: string;
  readonly holderName?: string;
  readonly holderOwner?: string;
  readonly holderOwnerId?: string;
  readonly holderIsMine?: boolean;
  readonly conversationId?: string;
  readonly conversationEnvironmentId?: EnvironmentId;
  readonly updatedAt?: string;
  readonly acceptedAt?: string;
  readonly acceptedByName?: string;
  readonly askedOfName?: string;
  readonly liveAt?: string;
  readonly liveTag?: string;
  readonly batch?: AppWorkBatchOffer;
  readonly changeEvidence?: WorkChangeEvidence;
};

type AppWorkBatchWrite = Extract<
  Extract<ReviewAction, { readonly write: unknown }>["write"],
  { readonly kind: "accept-revision" | "merge-reviewed-change" }
>;

interface AppWorkBatchOffer {
  readonly write: AppWorkBatchWrite;
  readonly baseNumber: number | undefined;
}

/** Batch writes use the same offered revision or version pin as the single-work review. */
export function appWorkBatchOffer(
  row: Pick<AppWorkRow, "state" | "ask" | "failed">,
  change: HqChange | undefined,
): AppWorkBatchOffer | undefined {
  if (change === undefined || row.failed.length > 0) return undefined;
  const merge = row.state === "checked" && row.ask?.kind === "merge";
  const accept = row.state === "making" && row.ask?.kind === "accept";
  if (!merge && !accept) return undefined;
  const look = changeReviewLook(change, merge ? change.acceptedVersion?.number : undefined);
  if (accept && !look.draft) return undefined;
  const write = changeReviewActions(change, look)
    .map((offer) => ("write" in offer ? offer.write : undefined))
    .find((write): write is AppWorkBatchWrite =>
      merge
        ? write?.kind === "merge-reviewed-change"
        : write?.kind === "accept-revision" && write.wish === "change",
    );
  return write === undefined ? undefined : { write, baseNumber: change.base?.number };
}

export { changeWorkKey, workReference };

function unreadRow(key: string, live?: HqWork["live"]): AppWorkRow {
  const ref = workReference(key);
  return {
    key,
    ...ref,
    title: "Work details unavailable",
    state: live == null ? "unknown" : "live",
    ask: null,
    mine: false,
    holder: null,
    busy: [],
    failed: [],
    stands: null,
    ...(live == null ? {} : { liveTag: live.tag }),
    ...(live?.at == null ? {} : { liveAt: live.at }),
  };
}

export interface AppWorkRead {
  readonly answer?: HqWork;
  readonly rows: ReadonlyMap<string, AppWorkRow>;
  readonly releaseAction?: "release" | "put-live";
  readonly mayRelease?: boolean;
  readonly unavailable: boolean;
  readonly reconnecting: boolean;
}

export const EMPTY_APP_WORK: AppWorkRead = {
  rows: new Map(),
  unavailable: false,
  reconnecting: false,
};

export function appWorkIsReading(work: AppWorkRead): boolean {
  return work.answer === undefined && !work.unavailable;
}

export function appWorkRows(
  work: AppWorkRead,
  keys: ReadonlyArray<string> | null | undefined,
  mine = false,
) {
  const rows = (keys ?? []).map((key) => work.rows.get(key) ?? unreadRow(key));
  return mine ? rows.filter((row) => row.mine) : rows;
}

/** The memberships shown by Working on and Checked. */
export function appWorkActiveRows(work: AppWorkRead) {
  return {
    making: appWorkRows(work, work.answer?.phases.making),
    checked: appWorkRows(work, work.answer?.phases.checked),
    notStarted: appWorkRows(work, work.answer?.notStarted),
  };
}

/** Use the Mate's reported holder of each work copy. A helper is never the work's conversation. */
function conversationHolders(observations: ReturnType<typeof hqAppMateWork.derive>) {
  return new Map(
    Object.entries(observations).map(([mateId, { work }]) => {
      const byWork = new Map<string, Set<string>>();
      for (const { kind, repo, change, holder } of work.lines) {
        if (kind === "helper" || holder?.conversationId === undefined) continue;
        const key =
          change === undefined
            ? holder.taskId === undefined
              ? undefined
              : `t:${holder.taskId}`
            : changeWorkKey(repo, change);
        if (key === undefined) continue;
        const ids = byWork.get(key) ?? new Set<string>();
        ids.add(holder.conversationId);
        byWork.set(key, ids);
      }
      return [mateId, byWork] as const;
    }),
  );
}

/** The application Work release offer can be read independently of its rows. */
export function appWorkRelease(read: ProjectionReads, orgId: string, appId: string) {
  const summary = read.fact("hqAppWork", appWorkRecordId(appId, "work"));
  if (summary.kind !== "known" || summary.value.kind !== "summary") return undefined;
  const { candidate, gate, reason } = summary.value.value.release;
  const app = read.fact("hqApp", appId);
  if (app.kind !== "known" || candidate === null) return undefined;

  const facts = applicationFacts(
    app.value,
    (app.value.projectIds ?? []).map((projectId) => ({ projectId, kind: "" })),
  );
  let releaseAction: AppWorkRead["releaseAction"];
  let mayRelease: boolean | undefined;
  if (gate === "open" && facts.production !== null) {
    const permission = decided(
      livePermissionFacts(read, orgId),
      applicationProjects(facts),
      (role) => releasePermission(role, facts.projectIds, facts.production, facts.mergers),
    );
    mayRelease = permission?.allow;
    if (mayRelease === true) releaseAction = "release";
  } else if (reason === "first-setup" && facts.production === null) {
    const { viewer } = platformMembership.derive(read, orgId);
    mayRelease = viewer === undefined ? undefined : mayCreateProjects(viewer);
    if (mayRelease === true) releaseAction = "put-live";
  }
  return { candidate, releaseAction, mayRelease };
}

export const appWork: Projection<{ readonly orgId: string; readonly appId: string }, AppWorkRead> =
  {
    name: "appWork",
    keyOf: ({ orgId, appId }) => JSON.stringify([orgId, appId]),
    derive: (read, { orgId, appId }) => {
      const scope = hqAppWorkScope(orgId, appId);
      const summary = read.fact("hqAppWork", appWorkRecordId(appId, "work"));
      const freshness = scopeFreshness(read, scope);
      const core = hqProtocolOf(read, orgId);
      const unavailable =
        freshness.unavailableReason !== undefined ||
        (core !== null && core.appWork !== APP_WORK_PROTOCOL);
      if (summary.kind !== "known" || summary.value.kind !== "summary")
        return { ...EMPTY_APP_WORK, unavailable, reconnecting: freshness.reconnecting };

      const answer = summary.value.value;
      const liveReleases = answer.phases.live ?? [];
      const liveByKey = new Map(
        liveReleases.flatMap((release) =>
          (release.keys ?? []).map((key) => [key, release] as const),
        ),
      );
      const rowPrefix = appWorkRecordId(appId, "work:");
      const keys = new Set([
        ...answer.notStarted,
        ...answer.phases.making,
        ...answer.phases.checked,
        ...answer.phases.merged,
        ...liveByKey.keys(),
        ...(answer.release.carries ?? []),
        ...read
          .members(scope)
          .ids.flatMap((id) => (id.startsWith(rowPrefix) ? [id.slice(rowPrefix.length)] : [])),
      ]);
      const detail = read.fact("hqAppDetail", `${appId}/changes`);
      const changes =
        detail.kind === "known" && detail.value.kind === "changes" ? detail.value.value : undefined;
      const details = new Map(
        changes?.map((change) => [changeWorkKey(change.repo, change.number), change]),
      );
      const people = zeropsPeople(read, orgId);
      const reader = {
        userId: zeropsViewerId(read, orgId),
        person: (id: string) => people.get(id)?.called,
      };
      const observations = hqAppMateWork.derive(read, { orgId, appId });
      const holders = conversationHolders(observations);
      const environments = new Map(
        Array.from(
          holders.keys(),
          (projectId) =>
            [
              projectId,
              hqMateOverview.derive(read, { orgId, projectId })?.identity?.environmentId,
            ] as const,
        ),
      );
      const rows = new Map<string, AppWorkRow>();
      const withdrawn = new Set<string>();
      for (const key of keys) {
        const fact = read.fact("hqAppWork", `${rowPrefix}${key}`);
        if (fact.kind === "withheld" && fact.reason !== "unverified") {
          withdrawn.add(key);
          continue;
        }
        const row = fact.kind === "known" && fact.value.kind === "row" ? fact.value.value : null;
        if (row === null) {
          rows.set(key, unreadRow(key, fact.kind === "known" ? undefined : liveByKey.get(key)));
          continue;
        }
        const change = details.get(key);
        const mateProjectId =
          row.mate === undefined
            ? row.holder?.kind === "mate"
              ? row.holder.id
              : change?.mateProjectId
            : row.mate;
        const threads = mateProjectId == null ? undefined : holders.get(mateProjectId)?.get(key);
        const conversationId = threads?.size === 1 ? threads.values().next().value : undefined;
        const conversationEnvironmentId =
          mateProjectId == null || conversationId === undefined
            ? undefined
            : environments.get(mateProjectId);
        const mateHolderId = row.holder?.kind === "mate" ? row.holder.id : undefined;
        const mate = mateHolderId === undefined ? undefined : read.fact("placement", mateHolderId);
        const mateName =
          mateHolderId !== undefined && mate?.kind === "known"
            ? placementName(read, mateHolderId, mate.value.name)
            : undefined;
        const mateAppId = mate?.kind === "known" ? mate.value.appId : undefined;
        const mateApp = mateAppId == null ? undefined : read.fact("hqApp", mateAppId);
        const holderName =
          row.holder?.kind === "person"
            ? people.get(row.holder.id)?.called
            : mateName === undefined
              ? undefined
              : nameUnderApp(mateName, mateApp?.kind === "known" ? mateApp.value.name : undefined);
        const holderPerson = mate?.kind === "known" ? mate.value.person : undefined;
        const holderOwner =
          holderPerson?.ownerUserId == null
            ? undefined
            : people.get(holderPerson.ownerUserId)?.called;
        const accepted = change?.acceptedVersion;
        const acceptedByName = changePastActor(row.acceptedBy, reader);
        const askedOfName =
          row.askedOf === undefined
            ? undefined
            : (changePastActor(row.askedOf, reader) ?? "a merger");
        const landed = row.state === "live" ? liveByKey.get(key) : undefined;
        const batch = appWorkBatchOffer(row, change);
        rows.set(key, {
          ...row,
          key,
          ...(conversationId === undefined ? {} : { conversationId }),
          ...(conversationEnvironmentId === undefined ? {} : { conversationEnvironmentId }),
          ...(holderName === undefined ? {} : { holderName }),
          ...(holderOwner === undefined ? {} : { holderOwner }),
          ...(holderPerson?.ownerUserId == null ? {} : { holderOwnerId: holderPerson.ownerUserId }),
          ...(holderPerson?.mine === undefined ? {} : { holderIsMine: holderPerson.mine }),
          ...(change?.updatedAt === undefined ? {} : { updatedAt: change.updatedAt }),
          ...(change === undefined
            ? {}
            : {
                changeEvidence: {
                  standing: change.standing,
                  next: change.next,
                  may: change.may,
                  asks: change.asks,
                  merge: change.merge,
                  previewBuild: change.previewBuild,
                  pullRequest: change.pullRequest,
                  authorUserId: change.authorUserId,
                  repo: change.repo,
                },
              }),
          ...(accepted === undefined ? {} : { acceptedAt: accepted.acceptedAt }),
          ...(acceptedByName === undefined ? {} : { acceptedByName }),
          ...(askedOfName === undefined ? {} : { askedOfName }),
          ...(landed === undefined ? {} : { liveTag: landed.tag }),
          ...(landed?.at == null ? {} : { liveAt: landed.at }),
          ...(batch === undefined ? {} : { batch }),
        });
      }

      const { releaseAction, mayRelease } = appWorkRelease(read, orgId, appId) ?? {};
      const admitted = (keys: ReadonlyArray<string>) => keys.filter((key) => !withdrawn.has(key));
      return {
        answer:
          withdrawn.size === 0
            ? answer
            : {
                ...answer,
                notStarted: admitted(answer.notStarted),
                phases: {
                  making: admitted(answer.phases.making),
                  checked: admitted(answer.phases.checked),
                  merged: admitted(answer.phases.merged),
                  live:
                    answer.phases.live?.map((release) => ({
                      ...release,
                      keys: release.keys === null ? null : admitted(release.keys),
                    })) ?? null,
                },
                release: {
                  ...answer.release,
                  carries:
                    answer.release.carries === null ? null : admitted(answer.release.carries),
                },
              },
        rows,
        ...(releaseAction === undefined ? {} : { releaseAction }),
        ...(mayRelease === undefined ? {} : { mayRelease }),
        unavailable,
        reconnecting: freshness.reconnecting,
      };
    },
    equals: ({ rows: before, ...restBefore }, { rows: after, ...restAfter }) => {
      if (before.size !== after.size || !sameValue(restBefore, restAfter)) return false;
      for (const [key, row] of before) {
        if (!sameValue(row, after.get(key))) return false;
      }
      return true;
    },
  };
