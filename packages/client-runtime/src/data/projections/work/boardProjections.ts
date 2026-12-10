/**
 * The Board's projections: its rows, changes, team, Needs you, headings and blockers. They read
 * what HQ asks the reader (needsYou), which reads a Draft's mark from this folder's index, so
 * they stand apart from the index: one import direction, no runtime cycle.
 */
import { applicationLadder } from "../../../zerops/applicationLadder.ts";
import { changeWorkKey, workReference } from "@t3tools/shared/hqWork";
import type { WorkRungTone } from "../../../zerops/work/workLadder.ts";
import { placementsScope } from "../../families/hqNavigation.ts";
import type { Projection } from "../../store.ts";
import { appEnvironments } from "../appEnvironments.ts";
import { appWork } from "../appWork.ts";
import { sameValue } from "../equal.ts";
import { hqAppDetail } from "../hqAppDetail.ts";
import { mateRow } from "../mate/index.ts";
import { zeropsPeople, zeropsViewerId } from "../zeropsPeople.ts";
import { boardRowsOf } from "./boardRows.ts";
import { boardOffers } from "../boardOffers.ts";
import { boardChangesOf } from "./boardChanges.ts";
import { boardTeamOf, boardWhoseOf, type TeamMate } from "./boardTeam.ts";
import { boardNeedsOf } from "./boardNeeds.ts";
import {
  boardBlockersOf,
  boardBlockerView,
  type BlockerOffers,
  type BoardBlockerView,
} from "./boardBlockers.ts";
import {
  boardHeadingsOf,
  boardHeadingView,
  headingAcceptOf,
  type BoardHeadingView,
  type HeadingOffers,
} from "./boardHeadings.ts";
import { organizationBilling } from "../billing.ts";
import { mateSignIn } from "../mate/mateSignIn.ts";
import { mateSignInNeeded } from "../../../zerops/mateSignIn.ts";
import { hqProjectPeople } from "../hqProjectPeople.ts";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";
import type { HqWorkAsk } from "@t3tools/shared/hqWork";
import type { ChangeStatus } from "../../../zerops/changeStatus.ts";
import type { ChangeStandingLine } from "../../../zerops/mateNextStep.ts";
import { flowChange, type FlowPullRequest } from "../../../zerops/projectFlow.ts";
import type { ReleaseStanding } from "../../../zerops/work/taskStatus.ts";
import type { HqAppTask, HqChannelView } from "@t3tools/shared/hqIntake";
import type { HqNavigationMateTask } from "@t3tools/shared/hqStream";
import { changeStandingLine } from "../../../zerops/mateNextStep.ts";
import { mateEntryVisibility } from "../../../zerops/mateAccess.ts";
import { lineChangeKey } from "../../../zerops/projectFlow.ts";
import type { Lane } from "../../../zerops/work/boardLane.ts";
import type { WorkState } from "../../../zerops/phaseWords.ts";
import type { RowState, RowStateView } from "../../../zerops/work/rowState.ts";
import { taskReleaseStanding, taskStageStanding, type WorkOf } from "../appWork.ts";
import { boardWaits } from "../boardWaits.ts";
import { hqPersonFacts } from "../hqNavigation.ts";
import { projectMates } from "../mate/index.ts";
import { taskSourceSetting } from "../hqTaskSources.ts";
import { needsYou } from "../viewer/index.ts";
import { draftMarks, type Board } from "./index.ts";

/** An application's Board, as a surface reads it with its clock and the reader's Mates at work. */
export interface BoardRowsKey {
  readonly orgId: string;
  readonly appId: string;
  /**
   * The surface's clock, the minute it ticks: rows say how long ago (`12m`, `3h ago`). A surface
   * hands in its clock, as `MateStatusClock` does.
   */
  readonly nowMs: number;
  /**
   * The reader's Mates at work now, by project, sorted and joined by ",": each Mate's own report over
   * this page's socket, which no store read holds, as its menu face says it (`menuFaceOf`).
   */
  readonly working: string;
}

/** The Board's rows, or where HQ's tasks of the application stand while they are not in hand. */
export type BoardRowsRead =
  | { readonly state: "reading" }
  | { readonly state: "none" }
  | { readonly state: "failed"; readonly words: string }
  | {
      readonly state: "known";
      readonly board: Board;
      /** HQ said where each merged task's change stands: no row moves lanes as that lands. */
      readonly placed: boolean;
    };

const READING_ROWS: BoardRowsRead = { state: "reading" };
const NO_ROWS: BoardRowsRead = { state: "none" };

/**
 * `task.*`, `work.ask`, `work.stands`, `mate.task`, `mate.automated`, `person.entry` · HQ's tasks of
 * the application, what navigation says of the tasks its automated Mates are on, its changes'
 * standing labels and Work (where each merged task's change stands), what HQ asks the reader, the
 * organization's people and the Mates that open for the reader · each task's row in its lane
 * (`boardRowsOf`), as of the surface's clock, with the reader's Mates at work; none while HQ's
 * tasks are not in hand.
 */
export const boardRows: Projection<BoardRowsKey, BoardRowsRead> = {
  name: "boardRows",
  keyOf: ({ orgId, appId, nowMs, working }) => JSON.stringify([orgId, appId, nowMs, working]),
  derive: (read, { orgId, appId, nowMs, working }) => {
    const { setting } = taskSourceSetting.derive(read, { family: "hqAppTasks", orgId, appId });
    if (setting.state === "failed") return { state: "failed", words: setting.words };
    if (setting.state === "withheld") return NO_ROWS;
    if (setting.state !== "known") return READING_ROWS;
    const tasks = setting.held as ReadonlyArray<HqAppTask>;
    const automated = (projectMates.derive(read, { orgId, groupId: appId }) ?? []).flatMap(
      (member) => (member.automated && member.projectId !== null ? [member.projectId] : []),
    );
    const placed = new Set(read.members(placementsScope(orgId)).ids);
    const live = new Map<string, HqNavigationMateTask>();
    for (const projectId of automated) {
      const placement = placed.has(projectId) ? read.fact("placement", projectId) : undefined;
      const task = placement?.kind === "known" ? placement.value.mate?.task : undefined;
      if (task != null) live.set(task.id, task);
    }
    const detail = hqAppDetail.derive(read, { orgId, appId }).changes;
    const own = new Map(
      (detail ?? []).flatMap((change) =>
        change.work === undefined
          ? []
          : [[changeWorkKey(change.repo, change.number), change.work] as const],
      ),
    );
    const rows = appWork.derive(read, { orgId, appId }).rows;
    const workOf: WorkOf = (key) => own.get(key) ?? rows.get(key);
    const released = (task: HqAppTask) => taskReleaseStanding(workOf, task);
    const asked = needsYou
      .derive(read, orgId)
      .items.filter((item) => "appId" in item && item.appId === appId);
    const asks = new Map(
      asked.flatMap((item) => (item.kind === "work" ? [[item.sourceKey, item.ask] as const] : [])),
    );
    const waitingTasks = new Set(
      asked.flatMap((item) => {
        const task = item.kind === "work" ? workReference(item.sourceKey).task : null;
        return task === null ? [] : [task];
      }),
    );
    const answers = boardWaits
      .derive(read, orgId)
      .items.flatMap((ask) =>
        ask.appId === appId && ask.kind === "task" && ask.answer !== undefined ? [ask.answer] : [],
      );
    const people = zeropsPeople(read, orgId);
    const entries = hqPersonFacts.derive(read, orgId);
    const opens = (projectId: string) => mateEntryVisibility(entries[projectId]?.entry) === "open";
    const atWork = new Set(working.split(","));
    const offers = boardOffers.derive(read, { orgId, appId });
    const board = boardRowsOf(tasks, nowMs, {
      appId,
      inLine: automated.length > 0,
      live,
      answers,
      waitingTasks,
      asks,
      changeLabels: new Map(
        detail?.map((change) => [
          lineChangeKey({ repository: change.repo, number: change.number }),
          changeStandingLine(change)?.numberLabel ?? `#${String(change.number)}`,
        ]),
      ),
      released,
      onStage: (task) => taskStageStanding(workOf, task),
      viewerId: zeropsViewerId(read, orgId),
      personName: (userId) => people.get(userId)?.called,
      mateName: (projectId) =>
        opens(projectId) ? mateRow.derive(read, { orgId, projectId }).name : undefined,
      working: (projectId) => atWork.has(projectId),
      mayMarkDone: (taskId) => offers?.tasks?.[taskId]?.done === true,
      mateOpens: opens,
    });
    return {
      state: "known",
      board,
      placed: tasks.every((task) => task.state !== "merged" || released(task) !== undefined),
    };
  },
  equals: sameValue,
  // Held while drawn: HQ's detail labels and stands the changes, its Work rows place merged tasks.
  demand: (_read, { appId }) => [
    { family: "hqAppDetail", ownerId: appId },
    { family: "hqAppWork", ownerId: appId },
  ],
};

/** One of the application's changes as its Board row draws it. */
export interface BoardChangeRow {
  readonly pull: FlowPullRequest;
  /** Its Work title (`workTitleOf`), which its row is titled by. */
  readonly title: string;
  /** The Work section HQ stands it in: the lane it stands in. */
  readonly state: WorkState;
  /**
   * Who holds its move now, its row's lead: a person (the reader, `name` "you"), its Mate, or
   * nobody — work that merged, went live or ended, or a move a role holds (`words`).
   */
  readonly holder:
    | { readonly kind: "person"; readonly userId: string; readonly name: string }
    | { readonly kind: "mate" }
    | { readonly kind: "nobody"; readonly words?: string };
  readonly who: string;
  /**
   * Its number as every lane says it: "#8", or "docs #8" where another row of the Board has the
   * same number in another repository.
   */
  readonly numberLabel: string;
  /**
   * Where it stands. An open change's row says its named state (`view`) instead, so its status
   * names no time: the Board's rows never read the reader's clock.
   */
  readonly status: ChangeStatus;
  /**
   * An open change's named state as the reader reads it (`changeRowState`, `rowStateView`): its row's
   * one word, whom it waits on included; none for merged work, which its gate and Stage say.
   */
  readonly view?: RowStateView | undefined;
  /** An open change's named state (`changeRowState`), which `view` words: whom it waits on, by id. */
  readonly rowState?: RowState | undefined;
  /** HQ's Work ask of the reader: their row ends in the act it needs (`workNeedWord`). */
  readonly need?: HqWorkAsk["kind"];
  /** The reader's one press, where the move is theirs: their row says what it asks. */
  readonly button: ChangeStandingLine["button"];
  /**
   * Where its Work stands, as every surface of a change inks it (`workRungTone`): failed (it
   * conflicts with main, its checks or a build failed), the reader's turn, busy, or quiet.
   */
  readonly tone: WorkRungTone;
}

/** A merged change's row, with where it stands in production. */
export interface LandedChangeRow extends BoardChangeRow {
  readonly release: ReleaseStanding;
}

/** The application's change rows by the lane each stands in. */
export interface BoardChanges {
  readonly inProgress: ReadonlyArray<BoardChangeRow>;
  readonly inReview: ReadonlyArray<BoardChangeRow>;
  readonly merged: ReadonlyArray<LandedChangeRow>;
}

export interface BoardChangesKey {
  readonly orgId: string;
  readonly appId: string;
  /** The organization's official HQ, whose addresses name its changes. */
  readonly hqAddress: string;
}

/** The Board's change rows; `"reading"` until HQ said the application's changes and their Work. */
export type BoardChangesRead = BoardChanges | "reading";

/** No time a row says is read: an open row says its named state, a merged one its build. */
const UNTOLD = (iso: string) => iso;

/**
 * `change.*`, `work.stands`, `work.ask`, `project.mates`, `mate.automated`, `person.entry` ·
 * HQ's changes of the application (but its recipe's), its open Work keys and build rows, what HQ
 * asks the reader, its Mates and people, and where its environments stand · each change's row in
 * its lane (`boardChangesOf`), with its named state; reading while HQ's detail or Work is not in
 * hand.
 */
export const boardChanges: Projection<BoardChangesKey, BoardChangesRead> = {
  name: "boardChanges",
  keyOf: ({ orgId, appId, hqAddress }) => JSON.stringify([orgId, appId, hqAddress]),
  derive: (read, { orgId, appId, hqAddress }) => {
    const detail = hqAppDetail.derive(read, { orgId, appId });
    const work = appWork.derive(read, { orgId, appId });
    if (
      (detail.read !== "read" && detail.failure === null) ||
      (work.answer === undefined && !work.unavailable)
    )
      return "reading";
    const phases = work.answer?.phases;
    const asks = new Map(
      needsYou
        .derive(read, orgId)
        .items.flatMap((item) =>
          "appId" in item && item.appId === appId && item.kind === "work"
            ? [[item.sourceKey, item.ask] as const]
            : [],
        ),
    );
    const mates = new Map(
      (projectMates.derive(read, { orgId, groupId: appId }) ?? []).flatMap((member) => {
        const mate = member.placement?.mate;
        if (member.projectId === null || mate == null) return [];
        return [
          [
            member.projectId,
            {
              name: mateRow.derive(read, { orgId, projectId: member.projectId }).name,
              mine: member.placement?.person?.mine,
              automated: mate.automated === true,
            },
          ] as const,
        ];
      }),
    );
    const people = zeropsPeople(read, orgId);
    return boardChangesOf({
      changes: detail.changes
        ?.filter(({ repo }) => repo !== RECIPE_REPO)
        .map((change) => flowChange(change, hqAddress)),
      workAsks: asks,
      workRows: work.rows,
      listed: phases === undefined ? undefined : new Set([...phases.making, ...phases.checked]),
      marks: draftMarks.derive(read, { orgId, appId }),
      mateOf: (projectId) => mates.get(projectId),
      ladder: applicationLadder(appEnvironments.derive(read, { orgId, appId })),
      reader: {
        userId: zeropsViewerId(read, orgId),
        person: (userId) => people.get(userId)?.called,
        clock: UNTOLD,
      },
    });
  },
  equals: sameValue,
  // Held while drawn: HQ's detail holds the changes, its Work their lanes and builds, and each
  // open Draft's card its mark.
  demand: (read, { orgId, appId }) => [
    { family: "hqAppWork", ownerId: appId },
    ...(draftMarks.demand?.(read, { orgId, appId }) ?? []),
  ],
};

/** One entry of the Board's team line: a person, or an automated Mate, with its one status. */
export type TeamEntry =
  | {
      readonly kind: "person";
      readonly userId: string;
      readonly name: string;
      /** The reader: their entry's waits are theirs, in the warning ink. */
      readonly you: boolean;
      /** "2 wait on you", "1 waits on Ales", "Hana on #7", "free". */
      readonly words: string;
      readonly tone: "neutral" | "warning";
      /** How many rows wait on them: a phone marks it with a dot. */
      readonly waits: number;
    }
  | {
      readonly kind: "mate";
      readonly projectId: string;
      readonly name: string;
      /** "on #24", "free", "stopped". */
      readonly words: string;
      /** Stopped by a project blocker: a problem, in the failed ink. */
      readonly tone: "neutral" | "danger";
      /** It is on a row now: its face is awake. */
      readonly busy: boolean;
    };

/** The team line, or reading while the Board's rows are not in hand. */
export type BoardTeamRead = ReadonlyArray<TeamEntry> | "reading";

/**
 * `boardRows`, `boardChanges`, `project.mates`, `mate.automated`, `mate.owner` · the Board's
 * task and change rows, the application's Mates and whom each works for, the organization's
 * people · the team line (`boardTeamOf`); reading until both row sets are in hand.
 */
export const boardTeam: Projection<BoardRowsKey & { readonly hqAddress: string }, BoardTeamRead> = {
  name: "boardTeam",
  keyOf: ({ orgId, appId, nowMs, working, hqAddress }) =>
    JSON.stringify([orgId, appId, nowMs, working, hqAddress]),
  derive: (read, key) => {
    const { orgId, appId, hqAddress } = key;
    const rows = boardRows.derive(read, key);
    const changes = boardChanges.derive(read, { orgId, appId, hqAddress });
    if (rows.state === "reading" || rows.state === "failed" || changes === "reading")
      return "reading";
    const mates = teamMates(read, orgId, appId);
    const people = zeropsPeople(read, orgId);
    return boardTeamOf(
      rows.state === "known" ? Object.values(rows.board.lanes).flat() : [],
      [...changes.inProgress, ...changes.inReview],
      {
        viewerId: zeropsViewerId(read, orgId),
        personName: (userId) => people.get(userId)?.called,
        mates,
        stopped: creditOut(read, orgId),
      },
    );
  },
  equals: sameValue,
  demand: (_read, { appId }) => [
    { family: "hqAppDetail", ownerId: appId },
    { family: "hqAppWork", ownerId: appId },
  ],
};

/** The application's Mates by project, each with its name and the person it works for. */
function teamMates(
  read: Parameters<typeof boardRows.derive>[0],
  orgId: string,
  appId: string,
): ReadonlyMap<string, TeamMate> {
  const owners = hqProjectPeople.derive(read, orgId);
  return new Map(
    (projectMates.derive(read, { orgId, groupId: appId }) ?? []).flatMap((member) =>
      member.projectId === null
        ? []
        : [
            [
              member.projectId,
              {
                name: mateRow.derive(read, { orgId, projectId: member.projectId }).name,
                owner: member.automated ? null : (owners[member.projectId]?.owner?.userId ?? null),
                automated: member.automated,
              },
            ] as const,
          ],
    ),
  );
}

/** The Board filtered to one person: who they are, and the Work keys of their rows. */
export interface BoardWhose {
  readonly userId: string;
  /** What every surface calls them. */
  readonly name: string;
  /** The reader. */
  readonly you: boolean;
  /** Every row they asked, their Mate does, or that waits on them, by its Work key. */
  readonly keys: ReadonlyArray<string>;
}

/** The Board filtered to one person, or reading while its rows are not in hand. */
export type BoardWhoseRead = BoardWhose | "reading";

/**
 * `boardRows`, `boardChanges`, `project.mates`, `mate.owner`, `person.entry` · the Board's rows in
 * every phase, whom each Mate works for, the organization's people · the rows of person `who`
 * (`boardWhoseOf`), the Board's person filter (`?who=`); reading until both row sets are in hand.
 */
export const boardWhose: Projection<
  BoardRowsKey & { readonly hqAddress: string; readonly who: string },
  BoardWhoseRead
> = {
  name: "boardWhose",
  keyOf: ({ orgId, appId, nowMs, working, hqAddress, who }) =>
    JSON.stringify([orgId, appId, nowMs, working, hqAddress, who]),
  derive: (read, key) => {
    const { orgId, appId, hqAddress, who } = key;
    const rows = boardRows.derive(read, key);
    const changes = boardChanges.derive(read, { orgId, appId, hqAddress });
    if (rows.state === "reading" || rows.state === "failed" || changes === "reading")
      return "reading";
    const mates = teamMates(read, orgId, appId);
    return {
      userId: who,
      name: zeropsPeople(read, orgId).get(who)?.called ?? "Someone",
      you: who === zeropsViewerId(read, orgId),
      keys: boardWhoseOf(
        rows.state === "known" ? Object.values(rows.board.lanes).flat() : [],
        [...changes.inProgress, ...changes.inReview, ...changes.merged],
        who,
        (projectId) => mates.get(projectId)?.owner ?? null,
      ),
    };
  },
  equals: sameValue,
  demand: (_read, { appId }) => [
    { family: "hqAppDetail", ownerId: appId },
    { family: "hqAppWork", ownerId: appId },
  ],
};

/** One thing the Board's Needs you lists: the card it opens, as its row says it. */
export interface NeedOnBoard {
  /** The Work key of the card it opens. */
  readonly key: string;
  readonly title: string;
  /** Its number as its row says it ("#14"); `null` before it made a change. */
  readonly number: string | null;
  /** Its row's state as the reader reads it: the words Needs you says. */
  readonly view: RowStateView;
  /** What its one press does once its card is open (`needAct`): answer, review, or open it. */
  readonly act: NeedAct;
}

/** A Needs you item's press, by what its card asks of the reader. */
export type NeedAct = "answer" | "review" | "open";

/** The Board's Needs you, or reading while its rows are not in hand. */
export type BoardNeedsRead = ReadonlyArray<NeedOnBoard> | "reading";

/**
 * `needsYou`, `boardRows`, `boardChanges` · what HQ asks the reader in the application, and its
 * rows · the Board's Needs you (`boardNeedsOf`), each item pointing to its card in its row's words;
 * reading until both row sets are in hand.
 */
export const boardNeeds: Projection<BoardRowsKey & { readonly hqAddress: string }, BoardNeedsRead> =
  {
    name: "boardNeeds",
    keyOf: ({ orgId, appId, nowMs, working, hqAddress }) =>
      JSON.stringify([orgId, appId, nowMs, working, hqAddress]),
    derive: (read, key) => {
      const { orgId, appId, hqAddress } = key;
      const rows = boardRows.derive(read, key);
      const changes = boardChanges.derive(read, { orgId, appId, hqAddress });
      if (rows.state === "reading" || rows.state === "failed" || changes === "reading")
        return "reading";
      return boardNeedsOf(
        needsYou
          .derive(read, orgId)
          .items.flatMap((item) => (item.kind === "work" && item.appId === appId ? [item] : [])),
        rows.state === "known" ? Object.values(rows.board.lanes).flat() : [],
        [...changes.inProgress, ...changes.inReview, ...changes.merged],
        zeropsViewerId(read, orgId),
      );
    },
    equals: sameValue,
    demand: (_read, { appId }) => [
      { family: "hqAppDetail", ownerId: appId },
      { family: "hqAppWork", ownerId: appId },
    ],
  };

/** The organization is out of credit, as its billing says it: Zerops stops its Mates. */
function creditOut(read: Parameters<typeof boardRows.derive>[0], orgId: string): boolean {
  const billing = organizationBilling.derive(read, orgId);
  return billing.kind === "known" && billing.tone === "out";
}

/** The phases' headings as the reader reads them, by phase, or reading while the rows are not in hand. */
export type BoardHeadingsRead = Readonly<Partial<Record<Lane, BoardHeadingView>>> | "reading";

/** A phase heading as the Board draws it (`boardHeadings`'s answer for one phase). */
export type HeadingLineView = NonNullable<Exclude<BoardHeadingsRead, "reading">[Lane]>;

/**
 * `boardRows`, `boardChanges`, `project.mates`, `mate.automated`, `mate.owner`,
 * `organization.billing` · the Board's rows by phase, the application's Mates and whom each works
 * for, the organization's credit · each phase's heading (`boardHeadingsOf`) in its words and press
 * for a reader who may add Mates as `addMates` says (`boardHeadingView`); reading until both row
 * sets are in hand.
 */
export const boardHeadings: Projection<
  BoardRowsKey & { readonly hqAddress: string } & HeadingOffers,
  BoardHeadingsRead
> = {
  name: "boardHeadings",
  keyOf: ({ orgId, appId, nowMs, working, hqAddress, addMates }) =>
    JSON.stringify([orgId, appId, nowMs, working, hqAddress, addMates]),
  derive: (read, key) => {
    const { orgId, appId, hqAddress } = key;
    const rows = boardRows.derive(read, key);
    const changes = boardChanges.derive(read, { orgId, appId, hqAddress });
    if (rows.state === "reading" || rows.state === "failed" || changes === "reading")
      return "reading";
    const lanes = rows.state === "known" ? rows.board.lanes : undefined;
    const viewer = zeropsViewerId(read, orgId);
    const mates = [...teamMates(read, orgId, appId).values()];
    // The Drafts that wait on the reader's own Accept, each pinned to what HQ offers now.
    const acceptsOf = (rows: ReadonlyArray<BoardChangeRow>) =>
      rows.flatMap((row) => {
        const state = row.rowState;
        if (state?.s !== "accept" || state.of.kind !== "person" || state.of.person.id !== viewer)
          return [];
        const accept = headingAcceptOf(appId, row.pull);
        return accept === null ? [] : [accept];
      });
    // The Backlog's top task, which the next Mate takes; one named for a Mate waits for it alone.
    const top = lanes?.queued[0]?.state;
    const headings = boardHeadingsOf({
      queued: lanes?.queued.length ?? 0,
      progress: (lanes?.progress.length ?? 0) + changes.inProgress.length,
      changes: {
        progress: changes.inProgress.map((row) => row.rowState),
        review: changes.inReview.map((row) => row.rowState),
      },
      automated: mates.flatMap((mate) => (mate.automated ? [mate.name] : [])),
      own: mates.flatMap((mate) =>
        viewer !== undefined && mate.owner === viewer ? [mate.name] : [],
      ),
      creditOut: creditOut(read, orgId),
      topFor: top?.s === "queued" ? top.forMate : null,
      signedOut: [...teamMates(read, orgId, appId)].flatMap(([projectId, mate]) =>
        viewer !== undefined &&
        mateSignInNeeded(mateSignIn.derive(read, { orgId, projectId, viewer }))
          ? [mate.name]
          : [],
      ),
      accepts: { progress: acceptsOf(changes.inProgress), review: acceptsOf(changes.inReview) },
    });
    const offers = { addMates: key.addMates };
    return Object.fromEntries(
      Object.entries(headings).map(([lane, heading]) => [lane, boardHeadingView(heading, offers)]),
    );
  },
  equals: sameValue,
  demand: (_read, { appId }) => [
    { family: "hqAppDetail", ownerId: appId },
    { family: "hqAppWork", ownerId: appId },
  ],
};

/** The project's blockers as the reader reads them, or reading while the Board's rows are not in hand. */
export type BoardBlockersRead = ReadonlyArray<BoardBlockerView> | "reading";

/**
 * `organization.billing`, `app.discord.health`, `change.next`, `change.asks`, `mate.signIn`,
 * `mate.owner` · the organization's credit, the application's Discord source and its health, its
 * open changes' next move, the reader's Mates holding work and their sign-in · the Board's blocker
 * band (`boardBlockersOf`), the worst first, in its words and presses for a reader who may act on
 * the organization's billing and task sources as `billing` and `sources` say (`boardBlockerView`);
 * reading until both row sets are in hand.
 */
export const boardBlockers: Projection<
  BoardRowsKey & { readonly hqAddress: string } & BlockerOffers,
  BoardBlockersRead
> = {
  name: "boardBlockers",
  keyOf: ({ orgId, appId, nowMs, working, hqAddress, billing, sources }) =>
    JSON.stringify([orgId, appId, nowMs, working, hqAddress, billing, sources]),
  derive: (read, key) => {
    const { orgId, appId, hqAddress } = key;
    const rows = boardRows.derive(read, key);
    const changes = boardChanges.derive(read, { orgId, appId, hqAddress });
    if (rows.state === "reading" || rows.state === "failed" || changes === "reading")
      return "reading";
    const open = [...changes.inProgress, ...changes.inReview];
    const tasks = rows.state === "known" ? Object.values(rows.board.lanes).flat() : [];
    // A Mate holds work while it holds an open task or an open change.
    const holding = new Set<string>(open.map((row) => row.pull.mateProjectId));
    for (const row of tasks)
      if (
        (row.lane === "queued" || row.lane === "progress" || row.lane === "review") &&
        row.holder?.kind === "person"
      )
        holding.add(row.holder.projectId);
    const viewer = zeropsViewerId(read, orgId);
    const discord = taskSourceSetting.derive(read, {
      family: "hqAppDiscord",
      orgId,
      appId,
    }).setting;
    const channel =
      discord.state === "known"
        ? (discord.held as { readonly channel: HqChannelView | null }).channel
        : null;
    const offers = { billing: key.billing, sources: key.sources };
    return boardBlockersOf({
      creditOut: creditOut(read, orgId),
      discord: channel === null ? null : { channel: channel.channel, health: channel.health },
      changes: open.map(({ pull }) => pull),
      mates: [...teamMates(read, orgId, appId)].flatMap(([projectId, mate]) =>
        viewer === undefined || mate.owner !== viewer
          ? []
          : [
              {
                projectId,
                name: mate.name,
                holdsWork: holding.has(projectId),
                signedOut: mateSignInNeeded(mateSignIn.derive(read, { orgId, projectId, viewer })),
              },
            ],
      ),
    }).map((blocker) => boardBlockerView(blocker, offers));
  },
  equals: sameValue,
  demand: (_read, { appId }) => [
    { family: "hqAppDetail", ownerId: appId },
    { family: "hqAppWork", ownerId: appId },
  ],
};
