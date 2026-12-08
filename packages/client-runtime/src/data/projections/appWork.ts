import type { EnvironmentId } from "@t3tools/contracts";
import { releasePermission } from "@t3tools/shared/zeropsPermissions";
import { APP_WORK_PROTOCOL } from "@t3tools/shared/hqStream";
import { changeWorkKey, workReference, type HqWork, type HqWorkRow } from "@t3tools/shared/hqWork";
import { mayCreateProjects } from "@t3tools/shared/zeropsRoles";
import type { ChangeLink, HqChange } from "@t3tools/shared/hqChanges";
import type { HqAppTask } from "@t3tools/shared/hqIntake";

import { changePastActor, stageWorkStatus } from "../../zerops/changeStatus.ts";
import { nameUnderApp } from "../../zerops/groups.ts";
import type { FlowPullRequest } from "../../zerops/projectFlow.ts";
import { appWorkRecordId, hqAppWorkScope } from "../families/hqAppWork.ts";
import { changeReadOwner } from "../families/hqChangeRead.ts";
import { hqAppsScope, type HqAppValue } from "../families/hqNavigation.ts";
import { hqProtocolOf } from "../families/hqProtocol.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { sameValue } from "./equal.ts";
import { scopeFreshness } from "./freshness.ts";
import { placementName } from "./hqNavigation.ts";
import { hqAppDetail } from "./hqAppDetail.ts";
import { hqChangeMetadata } from "./hqChangeMetadata.ts";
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

type TaskChanges = Pick<HqAppTask, "change" | "changes" | "work">;
export type ReleaseStanding = "live" | "waiting" | "final" | "merged";
export type ReleaseStandingOf = (task: TaskChanges) => ReleaseStanding | undefined;

/** What a release standing reads of a Work: a listed `app-work` row, or a change's own verdict. */
type WorkStanding = Pick<AppWorkRow, "state" | "stands">;

export function workReleaseStanding(row: WorkStanding | undefined): ReleaseStanding | undefined {
  if (row === undefined || row.state === "unknown") return undefined;
  if (row.state === "live") return "live";
  if (row.state !== "merged") return undefined;
  if (row.stands?.reason === "outside-production" || row.stands?.reason === "not-production")
    return "final";
  if (row.stands?.release === "carried" || row.stands?.release === "pending") return "waiting";
  return "merged";
}

/** Where a merged change stands, by the Work verdict on its own record. */
export function mergedWorkPlace(
  change: Pick<FlowPullRequest, "repository" | "number" | "title" | "work">,
) {
  const { work } = change;
  const release = workReleaseStanding(work);
  if (release === "live") {
    const tag = work?.stands?.liveIn;
    return tag == null
      ? { kind: "live" as const }
      : { kind: "released" as const, tag, live: true as const };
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

/** A change's Work by its key, as far as the reader holds that change's own record or its listed row. */
export type WorkOf = (key: string) => WorkStanding | undefined;

function taskWorks(workOf: WorkOf, { change, changes }: TaskChanges) {
  return [...(change === null ? [] : [change]), ...(changes ?? [])].map(({ repo, number }) =>
    workOf(changeWorkKey(repo, number)),
  );
}

/**
 * Where a task's changes stand in production: each change's own Work where it is held; while one is
 * not, HQ's verdict on the task's work (`task.work`), which stands for the task as the Board reads it.
 */
export function taskReleaseStanding(
  workOf: WorkOf,
  task: TaskChanges,
): ReleaseStanding | undefined {
  const works = taskWorks(workOf, task);
  if (works.some((work) => work === undefined))
    return works.length === 0 ? undefined : workReleaseStanding(task.work);
  const words = works.map(workReleaseStanding);
  if (words.length === 0 || words.some((word) => word === undefined)) return undefined;
  if (words.every((word) => word === "live")) return "live";
  if (words.includes("waiting")) return "waiting";
  if (words.every((word) => word === "live" || word === "final")) return "final";
  return "merged";
}

export function taskStageStanding(workOf: WorkOf, task: TaskChanges): boolean {
  const works = taskWorks(workOf, task);
  const onStage = (work: WorkStanding | undefined) => work?.stands?.stage === true;
  if (works.some((work) => work === undefined)) return onStage(task.work);
  return works.length > 0 && works.every(onStage);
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

/** The application Work's release action and the reader's permission for it, read independently of its rows. */
function appWorkRelease(read: ProjectionReads, orgId: string, appId: string) {
  const summary = read.fact("hqAppWork", appWorkRecordId(appId, "work"));
  if (summary.kind !== "known" || summary.value.kind !== "summary") return undefined;
  const { candidate, gate, reason } = summary.value.value.release;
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
  return { releaseAction, mayRelease };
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

/** HQ's verdict on a named change's Work, as its own record carries it: its title and standing. */
export type NamedWork = NonNullable<HqChange["work"]>;

export interface NamedWorkRead {
  /** Each asked change's verdict by its Work key, once its own record is read. */
  readonly works: ReadonlyMap<string, NamedWork>;
  /**
   * The metadata read (`hqChangeMetadata` owner) of each asked change the application's detail does
   * not list, once that detail is read: its open changes and its newest settled ones answer the rest.
   */
  readonly unlisted: ReadonlyArray<string>;
}

/**
 * A named change's Work from its own record: the application's detail (`changes[].work`), else
 * the change's own metadata read, which the surface naming it demands (`unlisted`). Never an
 * `app-work` row: those hold only the lists the panel draws.
 */
export const namedWork: Projection<
  { readonly orgId: string; readonly appId: string; readonly keys: ReadonlyArray<string> },
  NamedWorkRead
> = {
  name: "namedWork",
  keyOf: ({ orgId, appId, keys }) => JSON.stringify([orgId, appId, keys]),
  derive: (read, { orgId, appId, keys }) => {
    const detail = hqAppDetail.derive(read, { orgId, appId });
    const listed = new Map(
      (detail.changes ?? []).map((change) => [changeWorkKey(change.repo, change.number), change]),
    );
    const works = new Map<string, NamedWork>();
    const unlisted: Array<string> = [];
    for (const key of keys) {
      const own = listed.get(key);
      if (own !== undefined) {
        if (own.work !== undefined) works.set(key, own.work);
        continue;
      }
      const change = workReference(key).change;
      if (change === null || detail.read !== "read") continue;
      const link: ChangeLink = { appId, repo: change.repo, number: change.number };
      const owner = changeReadOwner({ link });
      unlisted.push(owner);
      const metadata = hqChangeMetadata.derive(read, { orgId, owner });
      if (metadata.kind === "read" && metadata.detail.change.work !== undefined)
        works.set(key, metadata.detail.change.work);
    }
    return { works, unlisted };
  },
  equals: (before, after) =>
    sameValue(before.unlisted, after.unlisted) &&
    before.works.size === after.works.size &&
    [...before.works].every(([key, work]) => sameValue(work, after.works.get(key))),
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
      const live = answer.live;
      const liveKeys = new Set(answer.phases.live ?? []);
      const rowPrefix = appWorkRecordId(appId, "work:");
      // Only the lists the panel draws: a named change reads its own record (`namedWork`).
      const keys = new Set([
        ...answer.notStarted,
        ...answer.phases.making,
        ...answer.phases.checked,
        ...liveKeys,
        ...(answer.release.carries ?? []),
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
          rows.set(
            key,
            unreadRow(key, fact.kind === "known" || !liveKeys.has(key) ? undefined : live),
          );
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
        const landed = row.state === "live" && liveKeys.has(key) ? live : null;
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
          ...(landed == null ? {} : { liveTag: landed.tag }),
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
                  live: answer.phases.live === null ? null : admitted(answer.phases.live),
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
