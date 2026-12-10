import type { ProcessMate } from "../../../zerops/work/processSteps.ts";
import { applicationLadder } from "../../../zerops/applicationLadder.ts";
import { previewCheckUsualMs } from "../../../zerops/partLook.ts";
import type { ChangePlacement } from "../../../zerops/changeStatus.ts";
import type { ZeropsOrganization } from "../../../zerops/api/account.ts";
import type { MateMessageAbout } from "@t3tools/contracts";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import { changeWorkKey, workReference } from "@t3tools/shared/hqWork";
import type { ChangeLiveRelease } from "../../../zerops/changeHistory.ts";
import {
  stepStanding,
  type WorkNextRelease,
  type WorkStanding,
} from "../../../zerops/work/workCard.ts";
import { workStep } from "../../../zerops/work/workStep.ts";
import { workTitleOf } from "../../../zerops/work/workTitle.ts";
import { draftAtWork } from "../../../zerops/work/turnSubject.ts";
import type { WorkRungTone } from "../../../zerops/work/workLadder.ts";
import { releaseMeter, rolloutStepsOf } from "../../../zerops/work/releaseSteps.ts";
import { hqAppsScope, placementsScope } from "../../families/hqNavigation.ts";
import type { Projection } from "../../store.ts";
import { appEnvironments } from "../appEnvironments.ts";
import { appWork } from "../appWork.ts";
import { sameValue } from "../equal.ts";
import { hqAppDetail } from "../hqAppDetail.ts";
import { mateRow, projectMatesInOrder, readerReach } from "../mate/index.ts";
import { mateCardsOf, type MateCardFacts, type MateCardsRead } from "../mate/mateCard.ts";
import { hqProjectPerson } from "../hqProjectPeople.ts";
import { platformCapabilities, platformMembership } from "../platformCapabilities.ts";
import { productionPlaceOf as productionPlace } from "../place/productionPlace.ts";
import { spendTotalsOfPlaces as placeSpendTotals } from "../place/placeSpend.ts";
import { releasesEnded } from "../releasesEnded.ts";
import { zeropsPeople, zeropsViewerId } from "../zeropsPeople.ts";
import { knownWorkState, type WorkStop } from "../../../zerops/phaseWords.ts";
import { mateTurnsAtWork } from "./atWork.ts";
import type { DevWorkFacts, DevWorkKey } from "./devWork.ts";
import { draftMarkOf } from "./draftMark.ts";
import { noticeQuoteOf } from "./noticeQuote.ts";
import { setupChangeOf, workChangesOf } from "./workReading.ts";
import type { HqTaskProgress } from "@t3tools/shared/hqIntake";
import type { BoardMate } from "@t3tools/shared/zeropsPermissions";
import type { Lane } from "../../../zerops/work/boardLane.ts";
import type { BoardOrigin } from "../../../zerops/work/boardOrigin.ts";
import type { PullRequestLink, TaskStatus } from "../../../zerops/work/taskStatus.ts";
import type { WORK_ASK_PRESSES } from "../../../zerops/work/workStep.ts";
import type { WorkState } from "../../../zerops/phaseWords.ts";
import type { RowState, RowStateView } from "../../../zerops/work/rowState.ts";
import type { BoardWait } from "../boardWaits.ts";
/**
 * A work's door: the one module a surface imports for an answer about one application's changes
 * and tasks. Each export answers one question by its key and reads its own inputs; what it is made
 * of stays in this directory.
 *
 * @module data/projections/work
 */
// The place door draws the project's step, which reads Needs you, which reads this door's marks:
// these two read their own modules, so the doors form no cycle.
export type { HeadingAccept, HeadingPress } from "./boardHeadings.ts";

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
  /** The titles of the Drafts it holds, by number. */
  readonly named?: Readonly<Record<number, string>> | undefined;
  /** Its Mate is at work on it (`draftAtWork`), as the account holds the Mate's conversations. */
  readonly atWork?: true | undefined;
};

/** An application whose changes are placed. */
export interface ChangePlacementKey {
  readonly orgId: string;
  readonly appId: string;
}

/**
 * Where the application places a change: the ladder its environments make and the environments
 * themselves, as HQ's navigation delivers them.
 */
export const changePlacement: Projection<ChangePlacementKey, ChangePlacement> = {
  name: "changePlacement",
  keyOf: ({ orgId, appId }) => JSON.stringify([orgId, appId]),
  derive: (read, { orgId, appId }) => {
    const environments = appEnvironments.derive(read, { orgId, appId });
    return {
      ladder: applicationLadder(environments),
      environments: environments.environments,
    };
  },
  equals: sameValue,
};

/**
 * The application's next release as its Work answer plans it, and how far it is on its way as its
 * steps stand in Production as HQ says them (`releaseMeter`): the tag a merged change goes out in. Holds the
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
    // HQ's steps of the next release in production while it is on its way: a merged change's line measures it.
    const steps =
      inFlight === null
        ? undefined
        : rolloutStepsOf(productionPlace.derive(read, key)?.release, inFlight);
    return { release, meter: releaseMeter(steps) };
  },
  equals: sameValue,
  demand: (_read, { appId }) => [{ family: "hqAppWork", ownerId: appId }],
};

/** A Mate's Draft, by its organization, application, the Mate's project, repository and number. */
export interface MateDraftKey {
  readonly orgId: string;
  readonly appId: string;
  readonly mateProjectId: string;
  readonly repo: string;
  readonly number: number;
}

/**
 * HQ's Mate overview (its environment) and its report of the Mate's work, the rows and held records
 * of the Mate's conversations · whether its Mate is at work on the Draft (`draftAtWork`): what its
 * side panel holds its Accept on, as its card does.
 */
export const changeAtWork: Projection<MateDraftKey, boolean> = {
  name: "changeAtWork",
  keyOf: ({ orgId, appId, mateProjectId, repo, number }) =>
    JSON.stringify([orgId, appId, mateProjectId, repo, number]),
  derive: (read, { repo, number, ...mate }) =>
    draftAtWork({ repository: repo, number }, mateTurnsAtWork(read, mate)),
  equals: sameValue,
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
  /** The platform's picture of each of them who has one, by Zerops user id. */
  readonly pictures: Readonly<Record<string, string>>;
}

/**
 * `work.state`, `work.holder`, `work.merger`, `work.mergeRoute`, `work.acceptedBy`, `work.check`,
 * `work.stage`, `work.release`, `work.reach`, `work.title` · HQ's navigation of the application
 * and its detail, its Work answer and the release on its way while a change is asked, the
 * releases' ends for a change that went live, the Mate's row, its conversations as the account
 * holds them and the organization's people · each asked change of a Mate joined once from
 * navigation's row (its offers) and its detail record (its Work verdict, its task, who set it, how
 * it ended), with the release that carries it and whether its Mate is at work on it
 * (`draftAtWork`), for the reader; none while navigation has not listed the application's changes.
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
    const turns = mateTurnsAtWork(read, { orgId, appId, mateProjectId });
    const changes =
      key.changes.length === 0
        ? []
        : workChangesOf(key.changes, {
            rows,
            ended: hqAppDetail.derive(read, { orgId, appId }).changes,
            nextRelease: nextRelease.derive(read, { orgId, appId }),
            releasesEnded: () => releasesEnded.derive(read, { orgId, appId, viewer: key.viewer }),
          }).map((change) =>
            draftAtWork({ repository: change.repo, number: change.number }, turns)
              ? { ...change, atWork: true as const }
              : change,
          );
    const row = mateRow.derive(read, { orgId, projectId: mateProjectId });
    const people: Record<string, string> = {};
    const pictures: Record<string, string> = {};
    for (const [id, { called, avatarUrl }] of zeropsPeople(read, orgId)) {
      people[id] = called;
      if (avatarUrl !== null) pictures[id] = avatarUrl;
    }
    return {
      changes,
      setup: setupChangeOf(rows),
      placement: changePlacement.derive(read, { orgId, appId }),
      mate: { id: mateProjectId, name: row.name, tint: row.face.tint, shape: row.face.shape },
      userId: key.userId,
      people,
      pictures,
    };
  },
  equals: sameValue,
  // The Work answer is held only while a change is asked: its next release is read for a change.
  demand: (read, { orgId, appId, changes }) =>
    changes.length === 0 ? [] : (nextRelease.demand?.(read, { orgId, appId }) ?? []),
};

/** An open Draft of the application, as its work card names and stands it. */
export interface DraftStanding {
  /** The Mate whose Draft it is: its Zerops project. */
  readonly mateProjectId: string;
  readonly repo: string;
  readonly number: number;
  /** Its Work title, else its number (`workTitleOf`). */
  readonly title: string;
  /** Where its work card stands it (`stepStanding` of `workStep`); none where HQ has not stood it. */
  readonly standing: WorkStanding | undefined;
}

/**
 * `work.state`, `work.ask`, `work.holder`, `work.title` · HQ's detail of the application (its open
 * changes) and its Work rows, the Mate's row and the organization's people · each open change HQ
 * lists, in HQ's order, with its Work title and where its work card stands it for the reader;
 * none while HQ's detail has not listed the application's changes.
 */
export const openDrafts: Projection<
  { readonly orgId: string; readonly appId: string },
  ReadonlyArray<DraftStanding> | undefined
> = {
  name: "openDrafts",
  keyOf: ({ orgId, appId }) => JSON.stringify([orgId, appId]),
  derive: (read, key) => {
    const open = hqAppDetail.derive(read, key).openChanges;
    if (open === undefined) return undefined;
    const rows = [...appWork.derive(read, key).rows.values()];
    const people = zeropsPeople(read, key.orgId);
    const userId = zeropsViewerId(read, key.orgId);
    return open.map(({ repo, number, mateProjectId }): DraftStanding => {
      const work = rows.find(({ change }) => change?.repo === repo && change.number === number);
      const step = workStep(work ?? { change: { repo, number } }, {
        mateName: mateRow.derive(read, { orgId: key.orgId, projectId: mateProjectId }).name,
        userId,
        person: (id) => people.get(id)?.called,
      });
      const { state } = step;
      return {
        mateProjectId,
        repo,
        number,
        title: workTitleOf(number, work),
        standing:
          state === "making" || state === "checked" || state === "merged" || state === "live"
            ? stepStanding({ ...step, state })
            : undefined,
      };
    });
  },
  equals: sameValue,
  // Held while drawn: HQ's detail lists the open changes, its Work rows stand them.
  demand: (_read, { appId }) => [
    { family: "hqAppDetail", ownerId: appId },
    { family: "hqAppWork", ownerId: appId },
  ],
};

/**
 * `dev.work` (its store half) · HQ's Mates of the application in their list order
 * (`projectMatesInOrder`), each one's name and face, whether the reader's Zerops role reads its
 * project, and the application's open Drafts as their work cards stand them (`openDrafts`) · what
 * `devWorkOf` joins the application's addresses to; unread while HQ's Mates are.
 */
export const devWork: Projection<DevWorkKey, DevWorkFacts | undefined> = {
  name: "devWork",
  keyOf: ({ orgId, groupId }) => JSON.stringify([orgId, groupId]),
  derive: (read, { orgId, groupId }) => {
    const members = projectMatesInOrder.derive(read, { orgId, groupId });
    if (members === undefined) return undefined;
    // Unread membership reads as no reach: a Mate's addresses are then never said absent.
    const { viewer } = platformMembership.derive(read, orgId);
    return {
      mates: members.flatMap(({ projectId }) => {
        if (projectId === null) return [];
        const row = mateRow.derive(read, { orgId, projectId });
        return [
          {
            projectId,
            name: row.name,
            face: row.face,
            readable: platformCapabilities.derive(read, { orgId, projectId, viewer }).read,
          },
        ];
      }),
      drafts: openDrafts.derive(read, { orgId, appId: groupId }),
    };
  },
  equals: sameValue,
  demand: (read, { orgId, groupId }) => openDrafts.demand?.(read, { orgId, appId: groupId }) ?? [],
};

/** The Mates of one application as cards, with what each cost where cost is the topic. */
export interface MateCardsKey {
  readonly orgId: string;
  /** HQ's application. */
  readonly groupId: string;
  /** Read billing for each Mate's Zerops project: on the Mates tab and Dev, not on Overview. */
  readonly cost: boolean;
}

/**
 * `mate.card` · HQ's Mates of the application in their list order (`projectMatesInOrder`), each
 * one's person facts and reach, the application's open Drafts and, with `cost`, billing's read of
 * each Mate's project · each Mate as its card says it (`mateCardsOf`). It lives on the work door
 * because a card reads both a Mate and its Drafts, and the Mate door is read by this one.
 */
export const mateCards: Projection<MateCardsKey, MateCardsRead> = {
  name: "mateCards",
  keyOf: ({ orgId, groupId, cost }) => JSON.stringify([orgId, groupId, cost]),
  demand: (read, { orgId, groupId, cost }) =>
    cost
      ? (projectMatesInOrder.derive(read, { orgId, groupId }) ?? []).flatMap(({ projectId }) =>
          projectId === null ? [] : [{ family: "projectSpend" as const, ownerId: projectId }],
        )
      : [],
  derive: (read, { orgId, groupId, cost }) => {
    const members = projectMatesInOrder.derive(read, { orgId, groupId });
    if (members === undefined) return mateCardsOf(undefined);
    const drafts = openDrafts.derive(read, { orgId, appId: groupId });
    const projectIds = members.flatMap(({ projectId }) => (projectId === null ? [] : [projectId]));
    const totals = cost ? placeSpendTotals.derive(read, { orgId, projectIds }) : {};
    return mateCardsOf(
      members.map((member): MateCardFacts => {
        const { projectId } = member;
        const key = projectId === null ? undefined : { orgId, projectId };
        const reach = key === undefined ? undefined : readerReach.derive(read, key);
        return {
          key: member.key,
          projectId,
          name: key === undefined ? member.name : mateRow.derive(read, key).name,
          automated: member.automated,
          listed: member.visibility === "listed",
          person: key === undefined ? undefined : hqProjectPerson.derive(read, key),
          reach:
            reach === undefined || !reach.said
              ? undefined
              : { work: reach.doors.work, operate: reach.doors.operate },
          drafts: drafts
            ?.filter(({ mateProjectId }) => mateProjectId === projectId)
            .map(({ number, title }) => ({ number, title })),
          costCents: projectId === null ? undefined : totals[projectId],
        };
      }),
    );
  },
  equals: sameValue,
};

/** A Draft, by its application, repository and number. */
export interface DraftKey {
  readonly orgId: string;
  readonly appId: string;
  readonly repo: string;
  readonly number: number;
}

/** Where a Draft's card stands, in what a chip or a row beside its number draws. */
export interface DraftMark {
  readonly title: string;
  /** Its card's stop: 1 In progress, 2 In review, 3 Merged, 4 Live. */
  readonly stop: WorkStop;
  /** Its phase's ink, failed included: the one answer to whether it failed, wherever it is drawn. */
  readonly tone: WorkStanding["tone"];
  /** Its row's ink on a ladder of rows (the Board): failed, the reader's turn, busy or quiet. */
  readonly rung: WorkRungTone;
  /** Its step is the reader's: the one answer to whether it waits on them. */
  readonly waits: boolean;
  /** Its card's short word while it is open (In progress, In review); none once it is merged. */
  readonly word?: string;
  /** Its Mate is at work on it (`draftAtWork`): its card holds its Accept until the turn stops. */
  readonly atWork?: true;
}

/**
 * Navigation's and the detail's record of a Draft, its Mate's reading of it for the reader and its
 * Work verdict · where its card stands for the reader: its title, stop, ink, whether its step is
 * the reader's and, while open, its card's word · the release on its way, as `workReading` holds.
 */
export const draftMark: Projection<DraftKey, DraftMark | undefined> = {
  name: "draftMark",
  keyOf: ({ orgId, appId, repo, number }) => JSON.stringify([orgId, appId, repo, number]),
  derive: (read, { orgId, appId, repo, number }) => {
    if (!read.members(hqAppsScope(orgId)).ids.includes(appId)) return undefined;
    const app = read.fact("hqApp", appId);
    // Its Mate's reading is none until navigation lists the application's changes.
    if (app.kind !== "known" || app.value.changes === undefined) return undefined;
    const same = (change: { readonly repo: string; readonly number: number }) =>
      change.repo === repo && change.number === number;
    const listed =
      app.value.changes.find(same) ??
      hqAppDetail.derive(read, { orgId, appId }).changes?.find(same);
    if (listed === undefined) return undefined;
    const reading = workReading.derive(read, {
      orgId,
      appId,
      mateProjectId: listed.mateProjectId,
      changes: [{ repo, number }],
      userId: zeropsViewerId(read, orgId),
      // The organization as the reader sees it names a live Draft's release, which no mark says.
      viewer: undefined,
    });
    return reading === undefined ? undefined : draftMarkOf(reading, { repo, number });
  },
  equals: sameValue,
  demand: (read, { orgId, appId }) => nextRelease.demand?.(read, { orgId, appId }) ?? [],
};

/**
 * HQ's navigation of the application and its detail, its Mates' overviews and reports of their
 * work, the rows and held records of their conversations and the organization's people · each
 * open change navigation lists in the application, by Work key, with its card's mark
 * (`draftMark`): what the pill's rows and the Board's rows read of whether it failed, waits on the
 * reader or is at its Mate's hands, as its card does. Holds the application's detail and Work while
 * drawn: a change's Work verdict, its ask included, is its detail record's.
 */
export const draftMarks: Projection<
  { readonly orgId: string; readonly appId: string },
  Readonly<Record<string, DraftMark>>
> = {
  name: "draftMarks",
  keyOf: ({ orgId, appId }) => JSON.stringify([orgId, appId]),
  derive: (read, { orgId, appId }) => {
    const marks: Record<string, DraftMark> = {};
    if (!read.members(hqAppsScope(orgId)).ids.includes(appId)) return marks;
    const app = read.fact("hqApp", appId);
    if (app.kind !== "known" || app.value.changes === undefined) return marks;
    // One reading per Mate, of all its changes the application lists.
    const byMate = new Map<string, Array<{ readonly repo: string; readonly number: number }>>();
    for (const { repo, number, mateProjectId } of app.value.changes) {
      const changes = byMate.get(mateProjectId) ?? [];
      changes.push({ repo, number });
      byMate.set(mateProjectId, changes);
    }
    const userId = zeropsViewerId(read, orgId);
    for (const [mateProjectId, changes] of byMate) {
      const reading = workReading.derive(read, {
        orgId,
        appId,
        mateProjectId,
        changes,
        userId,
        viewer: undefined,
      });
      if (reading === undefined) continue;
      for (const change of changes) {
        const mark = draftMarkOf(reading, change);
        if (mark !== undefined) marks[changeWorkKey(change.repo, change.number)] = mark;
      }
    }
    return marks;
  },
  equals: sameValue,
  demand: (read, { orgId, appId }) => [
    { family: "hqAppDetail", ownerId: appId },
    ...(nextRelease.demand?.(read, { orgId, appId }) ?? []),
  ],
};

/**
 * The application's changes HQ sent that this build could not read (`hqAppDetail.unreadChanges`),
 * as far as a detail surface holds the application: every surface that counts or lists its changes
 * says so in one sentence (`unreadChangesWords`); a surface that read none of them says nothing.
 * Holds nothing.
 */
export const unreadChanges: Projection<{ readonly orgId: string; readonly appId: string }, number> =
  {
    name: "unreadChanges",
    keyOf: ({ orgId, appId }) => JSON.stringify([orgId, appId]),
    derive: (read, key) => hqAppDetail.derive(read, key).unreadChanges,
    equals: (before, after) => before === after,
  };

/** A repository of one application, as its Preview check is timed. */
export interface PreviewRepoKey {
  readonly orgId: string;
  readonly appId: string;
  readonly repo: string;
}

/**
 * How long a repository's Preview check usually takes (`previewCheckUsualMs`), so a running
 * check's bar is paced by it; none before one has passed. Holds the application's detail.
 */
export const previewCheckUsual: Projection<PreviewRepoKey, number | undefined> = {
  name: "previewCheckUsual",
  keyOf: ({ orgId, appId, repo }) => JSON.stringify([orgId, appId, repo]),
  derive: (read, { orgId, appId, repo }) =>
    previewCheckUsualMs(hqAppDetail.derive(read, { orgId, appId }).changes, repo),
  equals: (before, after) => before === after,
  demand: (_read, { appId }) => [{ family: "hqAppDetail", ownerId: appId }],
};

/** Whether a Mate's current Work (HQ's selection) failed, as every surface of the Mate says it. */
export interface MateWorkMark {
  /** It failed: where its card stands failed (`draftMark`), the one verdict its card reads. */
  readonly failed: boolean;
}

/** A step's ink names nobody: whether a work failed reads no name. */
const STEP_READER = { mateName: "", userId: undefined, person: () => undefined };

/**
 * HQ's navigation of every application, each placed Mate's current Work (HQ's selection), its
 * application's held detail and the Mate's conversations · each placed Mate whose current Work HQ
 * names, by its project, with whether that Work failed: where a change's card stands failed
 * (`draftMark`) once its Work verdict is read, else where its step over HQ's selection and
 * navigation's record of the change stands failed, as the card's step reads them. The menu's row
 * of the Mate and its page read it. Holds nothing: the menu holds no application's Work.
 */
export const mateWorkMarks: Projection<string, Readonly<Record<string, MateWorkMark>>> = {
  name: "mateWorkMarks",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const marks: Record<string, MateWorkMark> = {};
    const apps = read.members(hqAppsScope(orgId)).ids;
    for (const projectId of read.members(placementsScope(orgId)).ids) {
      const placement = read.fact("placement", projectId);
      if (placement.kind !== "known") continue;
      const { appId, mate } = placement.value;
      const work = mate?.work;
      if (appId == null || work == null) continue;
      const change = workReference(work.key).change;
      const card =
        change === null ? undefined : draftMark.derive(read, { orgId, appId, ...change });
      if (card !== undefined) {
        marks[projectId] = { failed: card.tone === "failed" };
        continue;
      }
      const app = apps.includes(appId) ? read.fact("hqApp", appId) : undefined;
      const told =
        change === null || app?.kind !== "known"
          ? undefined
          : app.value.changes?.find(
              ({ repo, number }) => repo === change.repo && number === change.number,
            );
      const step = workStep(
        {
          ...work,
          ...workReference(work.key),
          state: knownWorkState(work.state) ?? "unknown",
          liveTag: work.liveTag ?? undefined,
          changeEvidence: told,
        },
        STEP_READER,
      );
      marks[projectId] = { failed: step.tone === "failed" };
    }
    return marks;
  },
  equals: sameValue,
};

/** A notice HQ sent a Mate about one of its Drafts, in the organization it was sent in. */
export interface NoticeKey {
  readonly orgId: string;
  /** The notice's change and what HQ asks the Mate to fix, as the notice carries it. */
  readonly about: typeof MateMessageAbout.Type;
}

/**
 * The words a turn quotes under the Draft's number for the HQ notice that woke it · the notice and
 * the Draft's Preview build on navigation's row, else on its detail record · it conflicts with
 * main, its check failed (with the reason of the build the notice names), GitHub's checks failed.
 */
export const noticeQuote: Projection<NoticeKey, string> = {
  name: "noticeQuote",
  keyOf: ({ orgId, about }) =>
    JSON.stringify([
      orgId,
      about.appId,
      about.repo,
      about.number,
      "conflict" in about ? "conflict" : about.failed,
      "buildId" in about ? about.buildId : null,
    ]),
  derive: (read, { orgId, about }) => {
    const { appId, repo, number } = about;
    const named = (change: { readonly repo: string; readonly number: number }) =>
      change.repo === repo && change.number === number;
    const app = read.members(hqAppsScope(orgId)).ids.includes(appId)
      ? read.fact("hqApp", appId)
      : undefined;
    const row = app?.kind === "known" ? app.value.changes?.find(named) : undefined;
    const change = row ?? hqAppDetail.derive(read, { orgId, appId }).changes?.find(named);
    return noticeQuoteOf(about, change?.previewBuild);
  },
  equals: sameValue,
};

export type { BoardOrigin, Lane };

/** A change as HQ's detail of the application records it: its Work verdict and Stage standing. */
export type DetailChange = HqChange;

/** Who has a task: a Mate of the pool, or a person and their own Mate. */
export type BoardHolder =
  | { readonly kind: "pool"; readonly projectId: string; readonly name: string | null }
  | {
      readonly kind: "person";
      readonly userId: string;
      /** What every surface calls them; "you" for the reader. */
      readonly name: string;
      /** Their name as the member list says it, for their face; `null` where it says none. */
      readonly called: string | null;
      readonly projectId: string;
      /** Their Mate's name, where the reader's list holds it. */
      readonly mate: string | null;
    };

/** One task a row's task needs, as its row says it. */
export interface BoardNeed {
  readonly taskId: string;
  /** Its title as HQ names it, else as the Board's read holds it; `null` where neither does. */
  readonly title: string | null;
  readonly state: "waiting" | "met" | "broken";
  /** A broken need's outcome ("failed", "stopped" or "dropped"), when known. */
  readonly ended: string | null;
}

/** A task the Board names beside another: one that waits for it. */
export interface BoardTaskRef {
  readonly taskId: string;
  readonly title: string;
}

/** One moment of a task, as its history says it: what happened, and how long ago. */
export interface BoardEvent {
  readonly kind: "put" | "taken" | "handed" | "asked" | "answered" | "ready" | "edited" | "ended";
  readonly words: string;
  /** "4m ago", "2d ago". */
  readonly at: string;
}

export interface BoardRow {
  readonly id: string;
  readonly lane: Lane;
  /** The Work section HQ stands it in: where its line is lit (`workLine`). */
  readonly work: WorkState;
  /** Whether its work can reach Production, as HQ says of its Work (`task.work`): its Live stop. */
  readonly reach?: { readonly production: boolean } | undefined;
  readonly status: TaskStatus;
  readonly linkedStanding?: WorkState | undefined;
  readonly title: string;
  readonly origin: BoardOrigin;
  readonly holder: BoardHolder | null;
  /** Its place in the queue while queued. */
  readonly position: number | null;
  /**
   * Its one named state where the task names it (`taskRowState`): whom it waits on, what it waits
   * for, No Draft yet, how it ended; `null` where its change's row or its phase says it.
   */
  readonly state: RowState | null;
  /** That state as every surface draws it for the reader (`rowStateView`); `null` with no state. */
  readonly view: RowStateView | null;
  /**
   * Whom its Mate asks while it waits on a person: "you", or the person who put it; "you" too where
   * its Mate answered it and the reader may mark it done (`answeredByItsMate`).
   */
  readonly asks: string | null;
  /** Whose and how long or when (`time`): "Sol · 12m", "Lark · 6d", "Pim · 3h ago", "4m". */
  readonly who: string;
  /**
   * How long or when alone: queued for "4m", its holder has had it for "12m", it ended "3h ago";
   * empty where not known.
   */
  readonly time: string;
  /**
   * Its row's end while no press is due: how long it has been queued or held, or since it ended,
   * short ("4m", "3h", "2d"); empty where not known.
   */
  readonly age: string;
  readonly endedAt?: string | undefined;
  /** How long its pool Mate reports it worked ("9m"), which is not how long it has had it; `null`: none. */
  readonly worked: string | null;
  /**
   * How long its Mate's runs worked on it, as its Mate reported to HQ: its Draft's build, which its
   * change's sheet says beside Worked; absent where none was reported.
   */
  readonly workedMs?: number | undefined;
  readonly cost: string;
  /** Its conversation in Mate, as an in-app path; `null` while none. */
  readonly route: string | null;
  /** The conversation of the person's Mate it was taken into, where the reader's page holds it. */
  readonly conversationId?: string | undefined;
  /**
   * A task a person took whose brief still waits in their Mate's conversation behind the turn under
   * way, as HQ says it (`nextOnItsMate`). Its row says Up next.
   */
  readonly briefQueued: boolean;
  readonly atWork: boolean;
  /** Its Mate answered it without a change (`answeredByItsMate`): its row says Replied. */
  readonly answered: boolean;
  /** HQ's identities of the task's linked changes, including where its door links to GitHub. */
  readonly changeKeys?: ReadonlyArray<string> | undefined;
  /**
   * The landed release HQ's Work on the task says brought it live (`workLiveSince`); absent where
   * HQ attributes it to none.
   */
  readonly liveSince?: string | undefined;
  /** Merged and waiting for production, its changes run on the stage, as HQ's positions say. */
  readonly onStage?: boolean | undefined;
  /**
   * Its work: its change in Mate, whether or not GitHub mirrors it; else, for a task with only a
   * pull request on GitHub, that pull request; `null` where it made neither.
   */
  readonly change: {
    readonly label: string;
    /** As its row's line says it, in the grammar of every change's row: "#14", or "PR #358". */
    readonly said: string;
    readonly href: string;
    readonly external: boolean;
    /** Its change in Mate, which its sheet is: absent for a pull request on GitHub alone. */
    readonly work?: { readonly repo: string; readonly number: number } | undefined;
  } | null;
  /** Its change's pull request on GitHub, where GitHub mirrors it ("PR #386"); `null`: none. */
  readonly pullRequest: PullRequestLink;
  /** Why it failed or stopped, as its Mate or the person who stopped it said; `null`: not said. */
  readonly why: string | null;
  /** What its Mate asks, while it waits on a person's answer; `null`: it asks nothing. */
  readonly question: string | null;
  /**
   * Its putter answers it here, in its row: a task put on the Board itself, which has no chat. A
   * task put from a conversation is answered on its card in that chat, never here.
   */
  readonly answer?: BoardWait | undefined;
  /** The tasks it needs, each with where that need stands; none for most. */
  readonly needs: ReadonlyArray<BoardNeed>;
  /** Its needs that broke: what Drop the need offers to drop. */
  readonly broken: ReadonlyArray<BoardNeed>;
  /** The Board's tasks that wait for this one. */
  readonly waiters: ReadonlyArray<BoardTaskRef>;
  /**
   * HQ's Work ask of the reader on the task itself, before any change (`retry`: let its Mate try
   * a failed run again); absent: it asks nothing of them.
   */
  readonly need?: keyof typeof WORK_ASK_PRESSES | undefined;
  /** Its brief, as its Mate gets it; `null` where HQ answered none. */
  readonly brief: string | null;
  /** What its Mate said it did once it was done, for everyone; `null`: it said nothing, or not yet. */
  readonly result: string | null;
  /** What happened to it so far, oldest first (`historyOf`). */
  readonly history: ReadonlyArray<BoardEvent>;
  /**
   * A taken task's crew, as its Mate last told HQ: where it stands and its count of pieces, the
   * Mate it works in, and whether that Mate opens for the reader, whose press then leads to its
   * Crew tab; `null` where its Mate told none.
   */
  readonly crew: {
    readonly state: HqTaskProgress["state"];
    readonly done: number;
    readonly total: number;
    readonly projectId: string;
    readonly opens: boolean;
  } | null;
}

export interface Board {
  /** Each lane's rows: Queued by place, History the latest ended first (the board shows the first few). */
  readonly lanes: Readonly<Record<Lane, ReadonlyArray<BoardRow>>>;
  /**
   * How many rows each ended lane shows until the rest are asked for: Merged and Live, the tasks
   * that merged this week (`LIVE_SHOWN_MS`); History, its latest few (`RECENT_SHOWN`).
   */
  readonly shown: Readonly<Record<"merged" | "live" | "history", number>>;
}

export type {
  BoardRowsKey,
  BoardRowsRead,
  BoardChangeRow,
  LandedChangeRow,
  BoardChanges,
  BoardChangesKey,
  BoardChangesRead,
  TeamEntry,
  BoardTeamRead,
  BoardWhose,
  BoardWhoseRead,
  NeedOnBoard,
  NeedAct,
  BoardNeedsRead,
  BoardHeadingsRead,
  HeadingLineView,
  BoardBlockersRead,
} from "./boardProjections.ts";

/** A Mate a task's Hand to… lists, with whose it is: the reader's own, a named person's, or nobody's. */
export interface HandMate extends BoardMate {
  /** Its owner as the organization's member list calls them; `undefined` automated or unnamed. */
  readonly owner: string | undefined;
  /** It is the reader's own Mate. */
  readonly yours: boolean;
}
