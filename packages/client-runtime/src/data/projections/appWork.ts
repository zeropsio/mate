import type { EnvironmentId } from "@t3tools/contracts";
import { releasePermission } from "@t3tools/shared/zeropsPermissions";
import { APP_WORK_PROTOCOL } from "@t3tools/shared/hqStream";
import { changeWorkKey, workReference, type HqWork, type HqWorkRow } from "@t3tools/shared/hqWork";
import { mayCreateProjects } from "@t3tools/shared/zeropsRoles";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqAppTask } from "@t3tools/shared/hqIntake";

import { changePastActor, stageWorkStatus } from "../../zerops/changeStatus.ts";
import { nameUnderApp } from "../../zerops/groups.ts";
import type { FlowPullRequest } from "../../zerops/projectFlow.ts";
import { appWorkRecordId, hqAppWorkScope } from "../families/hqAppWork.ts";
import { hqAppsScope, type HqAppValue } from "../families/hqNavigation.ts";
import { hqProtocolOf } from "../families/hqProtocol.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { sameValue } from "./equal.ts";
import { scopeFreshness } from "./freshness.ts";
import { placementName } from "./hqNavigation.ts";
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
  readonly acceptedByName?: string;
  readonly askedOfName?: string;
  readonly liveAt?: string;
  readonly liveTag?: string;
  readonly changeEvidence?: Pick<HqChange, "standing">;
};

export { changeWorkKey, workReference };

function unreadRow(key: string, live?: HqWork["live"]): AppWorkRow {
  const ref = workReference(key);
  return {
    key,
    ...ref,
    title: "Work details unavailable",
    state: live == null ? "unknown" : "live",
    standing: null,
    ask: null,
    mine: false,
    holder: null,
    conversations: [],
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

type TaskChanges = Pick<HqAppTask, "change" | "changes">;
export type ReleaseStanding = "live" | "waiting" | "final" | "merged";
export type ReleaseStandingOf = (task: TaskChanges) => ReleaseStanding | undefined;

export function workReleaseStanding(
  row: Pick<AppWorkRow, "state" | "stands"> | undefined,
): ReleaseStanding | undefined {
  if (row === undefined || row.state === "unknown") return undefined;
  if (row.state === "live") return "live";
  if (row.state !== "merged") return undefined;
  if (row.stands?.reason === "outside-production" || row.stands?.reason === "not-production")
    return "final";
  if (row.stands?.release === "carried" || row.stands?.release === "pending") return "waiting";
  return "merged";
}

/** Where a merged change stands, using the verdict for its own Work. */
export function mergedWorkPlace(
  change: Pick<FlowPullRequest, "repository" | "number" | "title" | "work">,
  row: AppWorkRow | undefined,
) {
  const work = row ?? change.work;
  const release = workReleaseStanding(work);
  if (release === "live") {
    const tag = work?.stands?.liveIn ?? row?.liveTag;
    return tag == null
      ? { kind: "live" as const }
      : { kind: "released" as const, tag, live: true as const, at: row?.liveAt };
  }
  if (release === "final") return { kind: "on-main" as const };
  const stage = stageWorkStatus({ ...change, repo: change.repository, work }, {});
  if (stage?.kind === "failed") return { kind: "failed-on-stage" as const };
  if (stage?.kind === "building") return { kind: "deploying-to-stage" as const };
  if (stage?.kind === "arrived") return { kind: "on-stage" as const };
  return release === "waiting"
    ? { kind: "waits-for-production" as const }
    : { kind: "merged" as const };
}

function taskWorkRows(rows: AppWorkRead["rows"], { change, changes }: TaskChanges) {
  return [...(change === null ? [] : [change]), ...(changes ?? [])].map(({ repo, number }) =>
    rows.get(changeWorkKey(repo, number)),
  );
}

export function taskReleaseStanding(
  rows: AppWorkRead["rows"],
  task: TaskChanges,
): ReleaseStanding | undefined {
  const words = taskWorkRows(rows, task).map(workReleaseStanding);
  if (words.length === 0 || words.some((word) => word === undefined)) return undefined;
  if (words.every((word) => word === "live")) return "live";
  if (words.includes("waiting")) return "waiting";
  if (words.every((word) => word === "live" || word === "final")) return "final";
  return "merged";
}

export function taskStageStanding(rows: AppWorkRead["rows"], task: TaskChanges): boolean {
  const changes = taskWorkRows(rows, task);
  return changes.length > 0 && changes.every((row) => row?.stands?.stage === true);
}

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

/** The application Work release offer can be read independently of its rows. */
/** The application's facts, and whether the viewer may release it to its production now. */
function releaseStanding(read: ProjectionReads, orgId: string, app: HqAppValue) {
  const facts = applicationFacts(
    app,
    (app.projectIds ?? []).map((projectId) => ({ projectId, kind: "" })),
  );
  const mayRelease =
    facts.production === null
      ? undefined
      : decided(livePermissionFacts(read, orgId), applicationProjects(facts), (role) =>
          releasePermission(role, facts.projectIds, facts.production, facts.mergers),
        )?.allow;
  return { facts, mayRelease };
}

export function appWorkRelease(read: ProjectionReads, orgId: string, appId: string) {
  const summary = read.fact("hqAppWork", appWorkRecordId(appId, "work"));
  if (summary.kind !== "known" || summary.value.kind !== "summary") return undefined;
  const { candidate, carries, gate, reason } = summary.value.value.release;
  const app = read.fact("hqApp", appId);
  if (app.kind !== "known" || candidate === null) return undefined;

  const standing = releaseStanding(read, orgId, app.value);
  const { facts } = standing;
  let releaseAction: AppWorkRead["releaseAction"];
  let mayRelease: boolean | undefined;
  if (gate === "open" && facts.production !== null) {
    mayRelease = standing.mayRelease;
    if (mayRelease === true) releaseAction = "release";
  } else if (reason === "first-setup" && facts.production === null) {
    const { viewer } = platformMembership.derive(read, orgId);
    mayRelease = viewer === undefined ? undefined : mayCreateProjects(viewer);
    if (mayRelease === true) releaseAction = "put-live";
  }
  return { candidate, carries: carries?.length ?? 0, releaseAction, mayRelease };
}

/**
 * The applications whose next release the viewer may make now, each with how many changes it
 * carries: offers, never waits on them. Read from navigation's `releaseOffer` — its gate, its
 * release in flight and its summary's count, HQ's offer for every application — so the menu and
 * the overview hold no application's Work for it.
 */
export const releaseOffers: Projection<string, ReadonlyArray<readonly [string, number]>> = {
  name: "releaseOffers",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) =>
    read.members(hqAppsScope(orgId)).ids.flatMap((appId) => {
      const app = read.fact("hqApp", appId);
      if (app.kind !== "known") return [];
      const offer = app.value.releaseOffer;
      if (offer == null || !offer.gate.allow || offer.inFlight !== null) return [];
      return releaseStanding(read, orgId, app.value).mayRelease === true
        ? [[appId, offer.summary.changeCount] as const]
        : [];
    }),
  equals: sameValue,
};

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
      const people = zeropsPeople(read, orgId);
      const reader = {
        userId: zeropsViewerId(read, orgId),
        person: (id: string) => people.get(id)?.called,
      };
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
        const conversationId = row.conversations.length === 1 ? row.conversations[0] : undefined;
        const conversationEnvironmentId =
          row.mate == null || conversationId === undefined
            ? undefined
            : hqMateOverview.derive(read, { orgId, projectId: row.mate })?.identity?.environmentId;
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
        const acceptedByName = changePastActor(row.acceptedBy, reader);
        const askedOfName =
          row.askedOf === undefined
            ? undefined
            : (changePastActor(row.askedOf, reader) ?? "a merger");
        const landed = row.state === "live" ? liveByKey.get(key) : undefined;
        rows.set(key, {
          ...row,
          key,
          ...(conversationId === undefined ? {} : { conversationId }),
          ...(conversationEnvironmentId === undefined ? {} : { conversationEnvironmentId }),
          ...(holderName === undefined ? {} : { holderName }),
          ...(holderOwner === undefined ? {} : { holderOwner }),
          ...(holderPerson?.ownerUserId == null ? {} : { holderOwnerId: holderPerson.ownerUserId }),
          ...(holderPerson?.mine === undefined ? {} : { holderIsMine: holderPerson.mine }),
          ...(row.at === undefined ? {} : { updatedAt: row.at }),
          ...(row.standing === null ? {} : { changeEvidence: { standing: row.standing } }),
          ...(acceptedByName === undefined ? {} : { acceptedByName }),
          ...(askedOfName === undefined ? {} : { askedOfName }),
          ...(landed === undefined ? {} : { liveTag: landed.tag }),
          ...(landed?.at == null ? {} : { liveAt: landed.at }),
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
