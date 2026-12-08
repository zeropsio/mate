/**
 * A work's door: the one module a surface imports for an answer about one application's changes
 * and tasks. Each export answers one question by its key and reads its own inputs; what it is made
 * of stays in this directory.
 *
 * @module data/projections/work
 */
import type { ProcessMate } from "../../../zerops/work/processSteps.ts";
import { applicationLadder } from "../../../zerops/applicationLadder.ts";
import type { ChangePlacement } from "../../../zerops/changeStatus.ts";
import type { ZeropsOrganization } from "../../../zerops/api/account.ts";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import type { ChangeLiveRelease } from "../../../zerops/changeHistory.ts";
import type { WorkNextRelease } from "../../../zerops/work/workCard.ts";
import { releaseMeterOf } from "../../../zerops/work/releaseSteps.ts";
import { hqAppsScope, placementsScope } from "../../families/hqNavigation.ts";
import type { Projection } from "../../store.ts";
import { appEnvironments } from "../appEnvironments.ts";
import { appWork } from "../appWork.ts";
import { sameValue } from "../equal.ts";
import { hqAppDetail } from "../hqAppDetail.ts";
import { mateRow } from "../mate/index.ts";
import { productionPlace } from "../place/index.ts";
import { releasesEnded } from "../releasesEnded.ts";
import { zeropsPeople } from "../zeropsPeople.ts";
import { setupChangeOf, workChangesOf } from "./workReading.ts";

/** A change as its card draws it: a navigation row or, once navigation dropped it, its detail record. */
export type WorkChange = (HqNavigationChange | HqChange) & {
  /** HQ's Work verdict: its detail record's, which navigation never carries. */
  readonly work?: HqChange["work"] | undefined;
  readonly mergedAt?: HqChange["mergedAt"] | undefined;
  /** The release it went live in, and when that release went live. */
  readonly live?: ChangeLiveRelease | undefined;
  /** The application's next release and how far it is on its way: the tag a merged change goes out in. */
  readonly nextRelease?: WorkNextRelease | undefined;
  /** The Board task HQ links it to: its chapter, where its card stands. */
  readonly task?: HqChange["task"];
};

/** An application, and the Mate whose changes are placed in it where a surface names one. */
export interface ChangePlacementKey {
  readonly orgId: string;
  readonly appId: string;
  readonly mateProjectId: string | undefined;
}

/**
 * Where the application places a change: HQ's Preview observations for its Mate, the ladder its
 * environments make and the environments themselves, as HQ's navigation delivers them.
 */
export const changePlacement: Projection<ChangePlacementKey, ChangePlacement> = {
  name: "changePlacement",
  keyOf: ({ orgId, appId, mateProjectId }) => JSON.stringify([orgId, appId, mateProjectId]),
  derive: (read, { orgId, appId, mateProjectId }) => {
    const environments = appEnvironments.derive(read, { orgId, appId });
    const placement =
      mateProjectId !== undefined &&
      read.members(placementsScope(orgId)).ids.includes(mateProjectId)
        ? read.fact("placement", mateProjectId)
        : undefined;
    const previews =
      placement?.kind === "known" && placement.value.appId === appId
        ? placement.value.mate?.preview
        : undefined;
    return {
      previews,
      ladder: applicationLadder(environments),
      environments: environments.environments,
    };
  },
  equals: sameValue,
};

/**
 * The application's next release as its Work answer plans it, and how far it is on its way as its
 * steps stand in Production (`releaseMeterOf`): the tag a merged change goes out in. Holds the
 * application's Work while drawn.
 */
export const nextRelease: Projection<
  { readonly orgId: string; readonly appId: string },
  WorkNextRelease
> = {
  name: "nextRelease",
  keyOf: ({ orgId, appId }) => JSON.stringify([orgId, appId]),
  derive: (read, key) => {
    const release = appWork.derive(read, key).answer?.release;
    const inFlight = release?.inFlight ?? null;
    // The next release's steps in production while it is on its way: a merged change's line measures it.
    const jobs = inFlight === null ? [] : (productionPlace.derive(read, key)?.jobs ?? []);
    return { release, meter: releaseMeterOf(jobs, inFlight) };
  },
  equals: sameValue,
  demand: (_read, { appId }) => [{ family: "hqAppWork", ownerId: appId }],
};

/** One Mate's changes in its application, as a reader asks for them. */
export interface WorkKey {
  readonly orgId: string;
  readonly appId: string;
  /** The Mate whose changes they are: its Zerops project. */
  readonly mateProjectId: string;
  /** The changes asked for, by repository and number. */
  readonly changes: ReadonlyArray<{ readonly repo: string; readonly number: number }>;
  /** The reader: their Zerops user id, and the organization as they see it. */
  readonly userId: string | undefined;
  readonly viewer: ZeropsOrganization | undefined;
}

/** A Mate's changes as HQ reads them for the reader, and who they are read for. */
export interface WorkReading {
  /** Each asked change HQ lists, in the order asked; a change HQ lists nowhere is absent. */
  readonly changes: ReadonlyArray<WorkChange>;
  /** The application's open setup change, the first by number: what a stopped stand-up waits on. */
  readonly setup: HqNavigationChange | undefined;
  readonly placement: ChangePlacement;
  /** The Mate whose changes they are: its project, HQ's name and face. */
  readonly mate: ProcessMate;
  /** The reader's Zerops user id. */
  readonly userId: string | undefined;
  /** Everyone the organization's member list names, by Zerops user id, as every surface calls them. */
  readonly people: Readonly<Record<string, string>>;
}

/**
 * `work.state`, `work.holder`, `work.merger`, `work.mergeRoute`, `work.acceptedBy`, `work.check`,
 * `work.stage`, `work.release`, `work.reach`, `work.title` · HQ's navigation of the application
 * and its detail, its Work answer and the release on its way while a change is asked, the
 * releases' ends for a change that went live, the Mate's row and the organization's people · each
 * asked change of a Mate joined once from navigation's row (its offers) and its detail record (its
 * Work verdict, its task, who set it, how it ended), with the release that carries it, for the
 * reader; none while navigation has not listed the application's changes.
 */
export const workReading: Projection<WorkKey, WorkReading | undefined> = {
  name: "workReading",
  keyOf: ({ orgId, appId, mateProjectId, changes, userId, viewer }) =>
    JSON.stringify([
      orgId,
      appId,
      mateProjectId,
      changes.map(({ repo, number }) => [repo, number]),
      userId,
      viewer,
    ]),
  derive: (read, key) => {
    const { orgId, appId, mateProjectId } = key;
    if (!read.members(hqAppsScope(orgId)).ids.includes(appId)) return undefined;
    const app = read.fact("hqApp", appId);
    if (app.kind !== "known" || app.value.changes === undefined) return undefined;
    const rows = app.value.changes;
    const changes =
      key.changes.length === 0
        ? []
        : workChangesOf(key.changes, {
            rows,
            ended: hqAppDetail.derive(read, { orgId, appId }).changes,
            nextRelease: nextRelease.derive(read, { orgId, appId }),
            releasesEnded: () => releasesEnded.derive(read, { orgId, appId, viewer: key.viewer }),
          });
    const row = mateRow.derive(read, { orgId, projectId: mateProjectId });
    const people: Record<string, string> = {};
    for (const [id, { called }] of zeropsPeople(read, orgId)) people[id] = called;
    return {
      changes,
      setup: setupChangeOf(rows),
      placement: changePlacement.derive(read, { orgId, appId, mateProjectId }),
      mate: { id: mateProjectId, name: row.name, tint: row.face.tint, shape: row.face.shape },
      userId: key.userId,
      people,
    };
  },
  equals: sameValue,
  // The Work answer is held only while a change is asked: its next release is read for a change.
  demand: (read, { orgId, appId, changes }) =>
    changes.length === 0 ? [] : (nextRelease.demand?.(read, { orgId, appId }) ?? []),
};
