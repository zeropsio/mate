/**
 * A change's sheet: what it says of the change's standing (`changeSheetVerdict`), the work's moment
 * as its card in the conversation draws it (`changeWorkProcess`), its line and the presses under its
 * steps. The work door's `changeSheet` answers its sources; the sheet joins them with what the tab
 * holds (the version read, a press on its way, the reader's clock) through `changeSheetOf`, and a
 * design state hands the same sources in.
 *
 * @module data/projections/work/changeSheet
 */
import type { ChangeMetadataResponse } from "@t3tools/shared/hqChanges";
import type { ZeropsOrganization } from "../../../zerops/api/account.ts";
import { withStageServices } from "../placedServices.ts";
import { baseNote, mergeNotes } from "../../../zerops/baseNote.ts";
import {
  actOnBasePress,
  askingPeople,
  changeReviewActions,
  type ReviewAction,
} from "../../../zerops/changeAct.ts";
import type { ChangeBasePress } from "../../../zerops/standingTable.ts";
import { changeReleaseHistory, type LandedRelease } from "../../../zerops/changeHistory.ts";
import { changeReadoutOfRecord } from "../../../zerops/changeReadout.ts";
import { changeReviewLook } from "../../../zerops/draftLook.ts";
import type { ChangeCardLinks } from "../../../zerops/changeSites.ts";
import type { AppProduction } from "../../../zerops/phaseWords.ts";
import { productionMoved } from "../placeOperations.ts";
import { appProductionOf } from "../project/projectProduction.ts";
import { previewBuildParts, previewCheckUsualMs } from "../../../zerops/partLook.ts";
import { reviewedRepo } from "../../../zerops/work/changeRepos.ts";
import { mirrorDivergedSince } from "../../../zerops/repoState.ts";
import { changeByline } from "../../../zerops/work/changeByline.ts";
import { changeReach, changeWorkProcess } from "../../../zerops/work/changeWork.ts";
import {
  changeSheetVerdict,
  reviewGithubCheck,
  reviewGithubRecovery,
  type ChangeReviewDelivery,
  type RelatedChange,
} from "../../../zerops/work/changeSheetWords.ts";
import {
  processSteps,
  type ProcessCrew,
  type ProcessMate,
  type ProcessPerson,
  type ProcessReader,
} from "../../../zerops/work/processSteps.ts";
import { sheetSendsBack } from "../../../zerops/work/changeCard.ts";
import { mergeAskPressesOf } from "../../../zerops/work/changeReviewOffers.ts";
import { sheetFootPresses } from "../../../zerops/work/actPresses.ts";
import {
  changeWorkPeople,
  previewCheckSteps,
  type WorkNextRelease,
} from "../../../zerops/work/workCard.ts";
import {
  workDropConfirmation,
  type ChangeWrite,
  type DropStage,
} from "../../../zerops/work/workDrop.ts";
import { workLine } from "../../../zerops/work/workLadder.ts";
import { changeWorkStep } from "../../../zerops/work/workStep.ts";
import { changeWorkTitle } from "../../../zerops/work/workTitle.ts";
import { hqStructuresScope } from "../../families/hqNavigation.ts";
import type { ProjectionReads } from "../../store.ts";
import { appEnvironments } from "../appEnvironments.ts";
import { appOpenChanges } from "../appOpenChanges.ts";
import { hqAppDetail } from "../hqAppDetail.ts";
import { mainPreviewBuilding, mateRow, matesStopped } from "../mate/index.ts";
import { projectPlacesOf } from "../project/places.ts";
import { releasesLanded } from "../releasesEnded.ts";
import { zeropsPeople } from "../zeropsPeople.ts";
import { mateCrewsInDrafts, mateTurnsAtWork } from "./atWork.ts";
import { draftAtWork, type DraftWork } from "../../../zerops/work/turnSubject.ts";
import { WORK_CARD_WORDS } from "../../../zerops/phaseWords.ts";
import type { ChangeFold } from "../../../zerops/work/changeFold.ts";

/** A change whose sheet is read, and the reader's organization as they see it. */
export interface ChangeSheetKey {
  readonly orgId: string;
  readonly appId: string;
  /** The Mate whose change it is: its Zerops project. */
  readonly mateProjectId: string;
  readonly number: number;
  readonly viewer: ZeropsOrganization | undefined;
}

/** What a change's sheet reads beside the change's own record. */
export interface ChangeSheetSources {
  /** The Mate whose change it is: its project, HQ's name and face. */
  readonly mate: ProcessMate;
  /** Everyone the organization's member list names, by Zerops user id, as every surface calls them. */
  readonly people: Readonly<Record<string, string>>;
  /** The platform's picture of each of them who has one, by Zerops user id. */
  readonly pictures: Readonly<Record<string, string>>;
  /** The Stages a merge feeds, and their deploys. */
  readonly delivery: ChangeReviewDelivery | undefined;
  /** The application's next release, which may carry it once merged. */
  readonly nextRelease: WorkNextRelease | undefined;
  /** The application's releases that landed in Production: its way through them. */
  readonly releasesLanded: ReadonlyArray<LandedRelease>;
  /** Its Mate is at work on it (`draftAtWork`): its steps say so and offer no Accept. */
  readonly atWork: DraftWork | null;
  /**
   * The application's Production as its environments say it (`appProductionOf`), which says where a
   * merged setup change goes, as its card in the conversation says it.
   */
  readonly appProduction?: AppProduction | undefined;
  /** One of its Mate's main's previews builds main now (`mainPreviewBuilding`). */
  readonly mainBuilding?: boolean | undefined;
  /** Where its card says it runs (`changeCardLinksOf`), which its sheet lists part by part. */
  readonly links: ChangeCardLinks | undefined;
  /** Where HQ's open copy runs, by its runs' own slot (`openCopyAt`); unknown while unread. */
  readonly copyAt: "draft" | "preview" | undefined;
  /** How long its first repository's Preview check usually takes, as its card's check is paced. */
  readonly checkUsualMs?: number | undefined;
  /** The application's repositories whose GitHub mirror is paused. */
  readonly pausedRepos: ReadonlyArray<string>;
  /** The application's setting that a person's Drop also deletes the GitHub branch; off keeps it. */
  readonly dropDeletesBranch: boolean;
  /** The application's changes a note of it may name, by number, with their Work titles. */
  readonly related: ReadonlyArray<RelatedChange & { readonly number: number }>;
  /**
   * The crew whose last run worked in it (`mateCrewsInDrafts`): while the run is on its steps are
   * the crew's; once it ended, the crew's part is a step of its history.
   */
  readonly crew?: ProcessCrew | undefined;
  /** The change its work went into (`appChangeFolds`): folded into it, or carried by its landing. */
  readonly fold?: ChangeFold | undefined;
}

/** What the tab holds of a sheet: the version read, the reader, their clock and a press on its way. */
export interface ChangeSheetAsk {
  readonly selectedVersion: number | undefined;
  readonly viewerId: string | undefined;
  readonly now: number;
  /** The reader's clock for a step's time. */
  readonly clock: ProcessReader["clock"];
  /** The reader watches its Mate's conversation, without writing to it. */
  readonly watching: boolean | undefined;
  /** The reader may ask its Mate to repair it (a base, a paused mirror). */
  readonly asksMate: boolean;
  /** The reader may ask its Mate to change it, or to fix it. */
  readonly asksChange: boolean;
  /** Its Mate needs the reader's sign-in before it can be asked: the ask's press is Sign in. */
  readonly signsIn?: boolean | undefined;
  /** The sheet opens the change it builds on. */
  readonly canViewBase: boolean;
  /** HQ refused the last write, or the base repair could not be handed over. */
  readonly writeRefused: boolean;
  /** It changed since the reader opened it. */
  readonly moved: boolean;
  /** Its Merge is on its way to HQ. */
  readonly merging: boolean;
  /** Its card's presses stand at its foot in every step; on its own page they stand on their step. */
  readonly footed?: boolean | undefined;
  /** How long its Mate's run worked to build it, where the conversation that opened it knows. */
  readonly builtMs: number | undefined;
}

/** A change's record as HQ answers its sheet: the change, its versions and its review. */
export type ChangeSheetDetail = ChangeMetadataResponse;

/** A press the sheet sends HQ for its change. */
export type ChangeSheetWrite = ChangeWrite;

/** A change named beside the sheet's own: its application and its number there. */
export type ChangeSheetLink = Pick<ChangeSheetKey, "appId" | "number">;

/** The sheet's own reading of a change, for its tab. */
export function changeSheetOf(
  detail: Pick<ChangeSheetDetail, "change" | "review">,
  sources: ChangeSheetSources,
  ask: ChangeSheetAsk,
) {
  const change = { ...detail.change, copyAt: sources.copyAt };
  const mateName = sources.mate.name;
  const nameOf = (id: string): string | undefined => sources.people[id];
  const pictureOf = (id: string): string | undefined => sources.pictures[id];
  const relatedChange = (number: number) =>
    sources.related.find((related) => related.number === number);
  const pausedRepo = change.repos.find(({ repo }) => sources.pausedRepos.includes(repo))?.repo;
  const look = changeReviewLook(change, ask.selectedVersion, ask.asksMate);
  const parts = previewBuildParts(change.previewBuild);
  const githubCheck = reviewGithubCheck(change, look);
  const githubRecovery = ask.asksMate ? reviewGithubRecovery(change, pausedRepo) : undefined;
  const words = changeSheetVerdict(change, look, {
    canViewBase: ask.canViewBase,
    conflictCount: detail.review.conflictPaths.length,
    delivery: sources.delivery,
    mate: sources.mate,
    mateName,
    mirrorPaused: pausedRepo !== undefined,
    nameOf,
    now: ask.now,
    clock: ask.clock,
    parts,
    relatedChange,
    viewerId: ask.viewerId,
    watching: ask.watching,
    writeRefused: ask.writeRefused,
  });
  const { firstAccept, writes } = words;
  const mergeOffered = writes.some((action) => action.press === "merge");
  const standingReader = {
    mateName,
    userId: ask.viewerId,
    person: nameOf,
    picture: pictureOf,
    watching: ask.watching,
  };
  // Where HQ stands its work, read as every surface reads it (`changeWorkStep`).
  const step = changeWorkStep(change, standingReader);
  // Who it names, as the work's card in the conversation names them (`changeWorkPeople`).
  // Merge is the reader's only where this read offers it: its Work and its offers are one record.
  const people = changeWorkPeople(
    change,
    { accept: firstAccept !== undefined, merge: mergeOffered, waits: step.waits },
    standingReader,
  );
  const reader: ProcessReader = {
    person: people.reader,
    now: ask.now,
    clock: ask.clock,
    ...(ask.asksChange ? {} : { asks: false }),
    ...(ask.signsIn === true ? { signIn: true } : {}),
  };
  // The same moment, and the same hold, the work's card in the conversation draws: its steps offer
  // no Drop, which is the sheet's ··· (`menu`), and no site, which the sheet never opens. Where
  // main already holds all of it, Drop is the one press left, so its step offers it as the card does.
  const nothingLeft =
    !mergeOffered &&
    change.repos.length > 0 &&
    change.repos.every(({ mergeability }) => mergeability === "empty");
  const moment = changeWorkProcess(
    {
      ...change,
      nextRelease: sources.nextRelease,
      releases: changeReleaseHistory(change.number, change.work, sources.releasesLanded),
    },
    {
      step,
      people,
      presses: [
        ...writes.flatMap(({ press }) => (press === "drop" && !nothingLeft ? [] : [press])),
        ...mergeAskPressesOf(look),
      ],
    },
    {
      mateName,
      person: nameOf,
      picture: pictureOf,
      mate: { ...sources.mate, id: change.mateProjectId },
    },
    {
      builtMs: ask.builtMs,
      ladder: sources.delivery?.ladder,
      crew: sources.crew,
      mergeSays: writes.find((action) => action.press === "merge")?.sentence,
      merging: ask.merging,
      atWork: sources.atWork,
    },
  );
  const hold = moment.hold;
  const process = moment.process ?? undefined;
  // A Work state HQ has not said stands nowhere: no stop, no step.
  const stopAt =
    step.state === undefined || step.state === "unknown"
      ? { stops: [], at: -1 }
      : workLine(step.state, changeReach(change));
  const steps = process === undefined ? [] : processSteps(process, reader).steps;
  // Its stop is the one HQ's Work state lights, as the work's card stands it: one moment, one line.
  const tone: "danger" | "neutral" =
    words.tone === "failed" || hold?.failed === true ? "danger" : "neutral";
  const line =
    stopAt.stops.length === 0
      ? undefined
      : {
          stops: stopAt.stops.map((stop) => stop.name),
          at: stopAt.at,
          tone,
          pulse: words.tone === "busy" && hold === undefined,
        };
  // What the block draws no step for stays the sheet's: the standing's own words and presses.
  const unmapped = process === undefined && !ask.moved;
  // Where the block draws GitHub's lost connection (C13), its hold carries Reconnect GitHub.
  const footReconnect = process !== undefined && step.cell === "C13" ? undefined : words.reconnect;
  return {
    look,
    words,
    githubCheck,
    githubRecovery,
    pausedRepo,
    mateName,
    nameOf,
    pictureOf,
    relatedChange,
    reader,
    hold,
    process,
    steps,
    tone,
    line,
    unmapped,
    footReconnect,
    asker: changeAsker(change, {
      userId: ask.viewerId,
      person: nameOf,
      picture: pictureOf,
      mateName,
    }),
    // A sheet that moved says only that: the notes are of the standing it no longer names.
    notes: ask.moved ? [] : words.notes,
    stage: ask.moved ? undefined : words.stage,
    // Its Merge's own step says that HQ still compares it with main.
    speaks: unmapped || (!ask.moved && words.speaks && step.cell !== "C3-judging"),
    // A hold step says the standing's own word and whom it waits on ("No longer builds on main",
    // "Not on the Preview yet", a clash, GitHub's lost connection), so under the steps stands only
    // why.
    heading:
      sources.fold !== undefined
        ? WORK_CARD_WORDS.foldedInto(sources.fold)
        : steps.some((item) => item.key === "hold")
          ? undefined
          : words.title,
    footPresses: sheetFootPresses(writes, {
      unmapped,
      steps,
      ...(process === undefined ? {} : { sendsBack: sheetSendsBack(process, reader, ask.footed) }),
    }),
    /** What its path says of the changes it was built on or clashes with, each once. */
    // Held, it is part of the Draft that holds it: HQ's `heldBy` on this record, or the fold's for
    // the moment this record and the one the fold read disagree.
    relations: mergeNotes(
      baseNote({
        ...change,
        heldBy: change.heldBy ?? (sources.fold?.carried === true ? undefined : sources.fold?.into),
      }),
    ),
    /**
     * Its check phase by phase for the Checks fold; none while the check shows its progress under
     * Now, nor on a Draft, whose last build checked an earlier version.
     */
    checkSteps:
      words.previewProgress === undefined && process?.at !== "draft"
        ? previewCheckSteps(change.previewBuild)
        : [],
    /** Its files and history as HQ recorded them, where no comparison was read. */
    readout: changeReadoutOfRecord(change, detail.review),
    /** Drop's question and consequences for the drop the reader pressed. */
    dropConfirmation: (action: ChangeSheetWrite) =>
      workDropConfirmation({
        action,
        change,
        title: look.title,
        mateName,
        deletesBranch: sources.dropDeletesBranch,
        stage: dropStageOf(sources.delivery),
      }),
    /**
     * A press about asking for its merge, asking whom the reader picked: it stands on the card
     * alone, never among the sheet's writes. None where HQ offers none, or nobody is picked.
     */
    askWrite: (press: string, people: ReadonlyArray<string> | undefined) => {
      const offer = changeReviewActions(change, look, ask.viewerId).find(
        (action): action is Extract<ReviewAction, { readonly write: unknown }> =>
          "write" in action && action.press === press,
      );
      return offer && askingPeople(offer, people);
    },
    /** Acts on a press under its path: opens the change it names, or asks its Mate to repair it. */
    actOnBase: (
      press: ChangeBasePress,
      to: {
        readonly askMate: (mateProjectId: string, prompt: string, link: ChangeSheetLink) => void;
        readonly view: (link: ChangeSheetLink) => void;
      },
    ) =>
      actOnBasePress(change, press, {
        mate: mateName,
        title: `"${look.title}"`,
        titleOf: (number) => relatedChange(number)?.title,
        ...to,
      }),
  };
}

/** The Stages a merge feeds, as Drop's question names them. */
function dropStageOf(delivery: ChangeReviewDelivery | undefined): DropStage {
  const fed = delivery?.ladder?.mainStages ?? [];
  if (fed.length === 0) return "none";
  const byHand = fed.every(
    ({ id }) =>
      delivery?.environments?.find((environment) => environment.id === id)?.stage?.follow
        .afterMerge === "manual",
  );
  return byHand ? "by-hand" : "follows";
}

/**
 * Who asked for a change, as its sheet's title row says it: "You" or their name, with the face its
 * steps draw for the same person (`changeWorkPeople`: their name and picture from the sheet's own
 * read), or its Mate where no person asked.
 */
type ChangeAsker =
  | { readonly kind: "person"; readonly words: string; readonly face: ProcessPerson }
  | { readonly kind: "mate"; readonly words: string };

function changeAsker(
  change: { readonly authorUserId?: string | null | undefined },
  reader: {
    readonly userId?: string | undefined;
    readonly person: (userId: string) => string | undefined;
    readonly picture: (userId: string) => string | undefined;
    readonly mateName: string;
  },
): ChangeAsker {
  const { by } = changeByline(change, reader);
  if (by.kind === "mate") return { kind: "mate", words: by.name };
  return {
    kind: "person",
    words: by.name,
    face: {
      id: by.userId,
      name: reader.person(by.userId) ?? by.name,
      picture: reader.picture(by.userId),
    },
  };
}

/** A change's sheet, as `changeSheetOf` reads it. */
export type ChangeSheetRead = ReturnType<typeof changeSheetOf>;

/** The sources of a change's sheet, as the account's store holds them. */
export function changeSheetSourcesOf(
  read: ProjectionReads,
  { orgId, appId, mateProjectId, number, viewer }: ChangeSheetKey,
): Omit<ChangeSheetSources, "nextRelease" | "links" | "copyAt"> {
  const row = read.derived(mateRow, { orgId, projectId: mateProjectId });
  const people: Record<string, string> = {};
  const pictures: Record<string, string> = {};
  for (const [id, { called, avatarUrl }] of zeropsPeople(read, orgId)) {
    people[id] = called;
    if (avatarUrl !== null) pictures[id] = avatarUrl;
  }
  const detail = read.derived(hqAppDetail, { orgId, appId });
  // The Stages a merge feeds are the project's answer (`projectPlaces` view `delivered`).
  const { delivered } = projectPlacesOf(read, { orgId, appId });
  const told = read.derived(appEnvironments, { orgId, appId });
  const environments = told.environments;
  const appProduction = appProductionOf(told, productionMoved(read, appId));
  const listed = read.derived(appOpenChanges, { orgId, appId }) ?? [];
  const structure = read.members(hqStructuresScope(orgId)).ids.includes(appId)
    ? read.fact("hqStructure", appId)
    : undefined;
  const crew = mateCrewsInDrafts(read, { orgId, mateProjectId }).get(number);
  const repo = reviewedRepo(
    detail.changes?.find((change) => change.number === number)?.repos ?? [],
  );
  const checkUsualMs = repo === undefined ? undefined : previewCheckUsualMs(detail.changes, repo);
  const related = [...(detail.changes ?? []), ...listed].map((change) => ({
    number: change.number,
    authorUserId: "authorUserId" in change ? change.authorUserId : undefined,
    mateProjectId: change.mateProjectId,
    title: changeWorkTitle(change),
  }));
  return {
    mate: {
      id: mateProjectId,
      name: row.name,
      tint: row.face.tint,
      shape: row.face.shape,
      ...(read.derived(matesStopped, orgId)[mateProjectId] === true
        ? { stopped: true as const }
        : {}),
    },
    people,
    pictures,
    delivery: {
      ladder: {
        mainStages: delivered.flatMap((place) =>
          place.kind === "stage" ? [{ id: place.environmentId }] : [],
        ),
      },
      environments:
        environments &&
        withStageServices(
          read,
          orgId,
          environments.filter((environment) => environment.target.kind === "zerops"),
        ),
    },
    releasesLanded: read.derived(releasesLanded, { orgId, appId, viewer }),
    atWork: draftAtWork({ appId, number }, mateTurnsAtWork(read, { orgId, appId, mateProjectId })),
    ...(crew === undefined ? {} : { crew }),
    ...(appProduction === undefined ? {} : { appProduction }),
    mainBuilding: read.derived(mainPreviewBuilding, { orgId, appId, mateProjectId }),
    ...(checkUsualMs === undefined ? {} : { checkUsualMs }),
    pausedRepos: (detail.repos ?? []).flatMap((repo) =>
      mirrorDivergedSince(repo) === undefined ? [] : [repo.name],
    ),
    related,
    dropDeletesBranch:
      structure?.kind === "known" && structure.value.dropDeletesBranch?.value === true,
  };
}
