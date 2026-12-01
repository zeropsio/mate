/**
 * What waits for a review in a project, as its row's tags say it: *Review 1* (one item, opened at
 * once), *Review N* (a popover of them), *Release* (what waits for production).
 */
import type { EnvironmentId } from "@t3tools/contracts";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import {
  changeStandingLine,
  flowNavigationChange,
  type FlowPullRequest,
  type MateStandingLine,
  REVIEW_LABEL,
  waitingHead,
  type ChangeStandingLine,
  type MateWorkRows,
  type StandingReader,
} from "@t3tools/client-runtime/zerops";

import type { ReviewTarget } from "~/zerops/review";
import { reviewQueueOrder, type QueuedTarget } from "~/zerops/reviewQueue.logic";
import type { OwnerMark } from "./SidebarMateRow.logic";
import { overviewSections } from "./projectAutomation/boardChanges.logic";

/** The changes the application menu and Board show for review. */
export function applicationChangeStandings<Change extends Pick<HqNavigationChange, "repo">>(
  changes: ReadonlyArray<Change> | undefined,
): ReadonlyArray<Change> | undefined {
  return changes?.filter(({ repo }) => repo !== RECIPE_REPO);
}

/** The application's row counts the changes that ask the reader in the Board's For you lane. */
export function applicationWaitingCount(changes: ReadonlyArray<HqNavigationChange> | undefined) {
  const { waiting } = overviewSections({
    changes: changes?.map((change) => flowNavigationChange(change)),
    reader: { person: () => undefined, clock: (at) => at },
  });
  return waiting.length || undefined;
}

export interface ProjectReviewItem {
  /** Stable: a change's `changeRowKey(pull)`, a crew task's `crew:<environmentId>:<taskId>`. */
  readonly key: string;
  readonly target: ReviewTarget;
  readonly title: string;
  readonly standingLine?: ChangeStandingLine | undefined;
  /** Who made it: its Mate, or a crewmate with its Mate's name (`crewOf`) — "Sid, in Ada's crew". */
  readonly by:
    | {
        readonly name: string;
        readonly tint: MateTintId;
        readonly shape: MateShapeId;
        /** A colleague's Mate: what its owner is called (`ZeropsPerson.called`, "Vira · Theo's"). */
        readonly ownerName?: string | undefined;
        /**
         * A colleague's Mate: its owner's mark as the menu's row draws it (`ownerMark`), picture
         * and hue. Absent, the mark is drawn from `ownerName`.
         */
        readonly owner?: OwnerMark | undefined;
        readonly crewOf?: string | undefined;
      }
    | undefined;
  /** "#12", with its repository where the project's changes span several. */
  readonly label: string;
  /** HQ says this change asks this reader, or the crew task waits on their Land. */
  readonly asks: boolean;
  readonly mateProjectId?: string | undefined;
  readonly baseNumber?: number | undefined;
}

/** A change's row, as the menu keys it and the jump box finds it: `repository#number`. */
export function changeRowKey(pull: Pick<FlowPullRequest, "repository" | "number">): string {
  return `${pull.repository}#${String(pull.number)}`;
}

export function menuStandingItem(input: {
  readonly change: HqNavigationChange;
  readonly among: ReadonlyArray<HqNavigationChange>;
  readonly groupId: string;
  readonly by: ProjectReviewItem["by"];
  readonly reader: StandingReader;
}): ProjectReviewItem | undefined {
  const { change, among, groupId, by, reader } = input;
  const line = changeStandingLine(change, reader);
  if (line === undefined) return undefined;
  const number = `#${String(line.number)}`;
  return {
    key: changeRowKey(line),
    target: { kind: "change", groupId, repository: line.repository, number: line.number },
    title: line.title,
    label: among.some((other) => other.repo !== change.repo)
      ? `${line.repository} ${number}`
      : number,
    by,
    asks: line.tone === "asks",
    mateProjectId: change.mateProjectId,
    standingLine: line,
    baseNumber: change.base?.number,
  };
}

/** A crew task waiting for the viewer's Land, as a review item: its crewmate in its Mate's crew. */
export function crewTaskReviewItem(input: {
  readonly environmentId: EnvironmentId;
  readonly taskId: string;
  readonly title: string;
  readonly by: ProjectReviewItem["by"];
  readonly asks: boolean;
  /** The Mate whose crew it is, by its Zerops project. */
  readonly mateProjectId?: string | undefined;
}): ProjectReviewItem {
  return {
    key: `crew:${input.environmentId}:${input.taskId}`,
    target: { kind: "crew-task", environmentId: input.environmentId, taskId: input.taskId },
    title: input.title,
    by: input.by,
    label: "",
    asks: input.asks,
    mateProjectId: input.mateProjectId,
  };
}

/** The line under an item's title: who made it, whose Mate that is, its number. */
export function reviewItemByline(item: ProjectReviewItem): string {
  const parts: string[] = [];
  const { by } = item;
  if (by !== undefined) {
    parts.push(by.crewOf === undefined ? by.name : `${by.name}, in ${by.crewOf}'s crew`);
    if (by.ownerName !== undefined) parts.push(`${by.ownerName}'s`);
  }
  if (item.label.length > 0) parts.push(item.label);
  if (item.standingLine?.words !== undefined) parts.push(item.standingLine.words);
  return parts.join(" · ");
}

export interface HeaderInventory {
  readonly rows: MateWorkRows["notDraftYet"];
  readonly mateName: string;
  readonly lastSeen: string | null;
}

export interface MateHeaderReview {
  readonly rows: ReadonlyArray<MateStandingLine>;
  readonly inventory: HeaderInventory | undefined;
  readonly word: "Review" | "View";
  readonly quiet: boolean;
  readonly count: number | undefined;
  readonly label: string;
  readonly waiting:
    | {
        readonly words: string;
        readonly queue: ReadonlyArray<MateStandingLine>;
      }
    | undefined;
}

/** The count follows HQ's asks or, when quiet, the standing rows. */
export function mateHeaderReview(
  rows: ReadonlyArray<MateStandingLine>,
  mateName: string,
  inventory?: HeaderInventory,
): MateHeaderReview | undefined {
  const [first] = rows;
  if (inventory === undefined && !rows.some((row) => row.phraseKey !== "working")) return undefined;
  const head = waitingHead(rows);
  const quiet = !head.asks;
  const word = quiet ? "View" : "Review";
  const count = quiet ? countPast(head.count) : head.count;
  const subject =
    rows.length > 1 ? `${mateName}'s drafts and changes` : (first?.title ?? `${mateName}'s work`);
  return {
    rows,
    inventory,
    word,
    quiet,
    count,
    label: `${word}${count === undefined ? "" : ` ${String(count)}`} ${subject}`,
    waiting: quiet
      ? undefined
      : {
          words: head.words,
          queue: head.press === "review-all" ? rows.filter((row) => row.asks) : [],
        },
  };
}

/** What the Review tag says to somebody who cannot see it. */
export function reviewTagLabel(
  items: ReadonlyArray<Pick<ProjectReviewItem, "title">>,
  projectName: string,
): string {
  const [only] = items;
  if (items.length === 1 && only !== undefined) return `Review ${only.title}`;
  return `${String(items.length)} to review in ${projectName}`;
}

/** The button uses the shared change row. Crew reviews keep their own door. */
export function reviewItemButton(item: ProjectReviewItem): "Review" | "View" | undefined {
  if (item.target.kind === "crew-task") return item.asks ? "Review" : "View";
  return item.standingLine?.button;
}

/** The changes HQ asks this viewer to review, ordered by what they build on. */
export function reviewTogether(
  items: ReadonlyArray<ProjectReviewItem>,
): ReadonlyArray<QueuedTarget> {
  const queue = reviewQueueOrder(
    items.flatMap((item) =>
      item.target.kind === "change" && item.asks && reviewItemButton(item) !== undefined
        ? [{ target: item.target, baseNumber: item.baseNumber }]
        : [],
    ),
  );
  return queue.length < 2 ? [] : queue;
}

export interface ReviewTagRead {
  readonly word: string;
  readonly quiet: boolean;
  readonly count: number | undefined;
  readonly counted: number;
  readonly label: string;
  readonly listed: ReadonlyArray<ProjectReviewItem>;
}

const countPast = (count: number) => (count > 1 ? count : undefined);

export function reviewTagOf(
  items: ReadonlyArray<ProjectReviewItem>,
  projectName: string,
): ReviewTagRead {
  const asks = items.filter((item) => item.asks);
  const quiet = asks.length === 0;
  const counted = quiet ? items.length : asks.length;
  const [only] = items;
  return {
    word: quiet ? (items.length === 1 ? "Change" : "Changes") : REVIEW_LABEL,
    quiet,
    count: quiet ? countPast(counted) : counted,
    counted,
    label: quiet
      ? only !== undefined && items.length === 1
        ? `Open ${only.title}`
        : `${String(counted)} changes in ${projectName}`
      : reviewTagLabel(asks, projectName),
    listed: [...asks, ...items.filter((item) => !item.asks)],
  };
}

export function reviewMarkOf(items: ReadonlyArray<ProjectReviewItem>, projectName: string) {
  const tag = reviewTagOf(items, projectName);
  return { asks: !tag.quiet, count: tag.counted, label: tag.label };
}

/**
 * The application mark (keyed by undefined) holds reviews without their own Mate row.
 * A solo Mate shares the application row, so one mark counts both sets when both are there.
 */
export function reviewItemsByRow(
  items: ReadonlyArray<ProjectReviewItem>,
  mateRows: ReadonlySet<string>,
  soloMateProjectId: string | undefined,
) {
  let matesWithMarks = mateRows;
  if (soloMateProjectId !== undefined) {
    const allOnMate = items.every(({ mateProjectId }) => mateProjectId === soloMateProjectId);
    matesWithMarks = new Set(allOnMate ? [soloMateProjectId] : []);
  }

  const byRow = new Map<string | undefined, ProjectReviewItem[]>();
  for (const item of items) {
    const { mateProjectId } = item;
    const row =
      mateProjectId !== undefined && matesWithMarks.has(mateProjectId) ? mateProjectId : undefined;
    const reviews = byRow.get(row);
    if (reviews === undefined) byRow.set(row, [item]);
    else reviews.push(item);
  }
  return byRow;
}

export function reviewPopoverTitle(
  items: ReadonlyArray<ProjectReviewItem>,
  projectName: string,
): string {
  const count = items.length;
  if (items.some((item) => item.target.kind === "crew-task")) {
    return `${String(items.filter((item) => item.asks).length)} to review in ${projectName}`;
  }
  return `${String(count)} ${count === 1 ? "change" : "changes"} in ${projectName}`;
}

/** What waits for production, as the menu's Release tag and mark tell it. */
export interface ReleaseWaiting {
  /** Commits on main production does not run. */
  readonly waiting: number;
  readonly atLeast: boolean;
  /** The changes among those commits, when HQ counted them. */
  readonly changeCount?: number | undefined;
  /**
   * The release is offered to the person but is not their move (`releaseWaitsOnViewer`): the
   * project is somebody else's. Its tag and mark stay a door, in the quiet ink, asking nothing.
   */
  readonly quiet?: true | undefined;
}

/**
 * The count the Release tag and mark show: the changes HQ counted, else the commits. A history
 * that was never released counts its changes, never every commit it brought along.
 */
export function releaseCount(release: ReleaseWaiting): {
  readonly count: number;
  readonly atLeast: boolean;
} {
  const { changeCount } = release;
  return changeCount === undefined || changeCount <= 0
    ? { count: release.waiting, atLeast: release.atLeast }
    : { count: changeCount, atLeast: false };
}

/** The Release tag's tooltip: what waits for production. */
export function releaseTagTip(release: ReleaseWaiting): string {
  const { count: waiting, atLeast } = releaseCount(release);
  if (waiting <= 0) return "Ready for production";
  const what = waiting === 1 ? "1 change waits" : `${String(waiting)} changes wait`;
  return `${atLeast ? "At least " : ""}${what} for production`;
}

interface ShownReviewItem {
  readonly item: ProjectReviewItem;
  /** It has left the project's list: it fades where it stood, then goes. */
  readonly leaving: boolean;
}

/**
 * The open popover's list after the project's items change: an item that left stays where it was,
 * leaving, so nothing under it jumps before it has faded; an item that arrives takes its place in
 * the flow's order, after the item it follows there.
 */
export function reviewListWithLeaving(
  shown: ReadonlyArray<ShownReviewItem>,
  items: ReadonlyArray<ProjectReviewItem>,
): ReadonlyArray<ShownReviewItem> {
  const next = new Map(items.map((item) => [item.key, item]));
  const result: ShownReviewItem[] = shown.map((entry) => {
    const item = next.get(entry.item.key);
    return item === undefined ? { item: entry.item, leaving: true } : { item, leaving: false };
  });
  const placed = new Set(result.map((entry) => entry.item.key));
  items.forEach((item, index) => {
    if (placed.has(item.key)) return;
    const before = items[index - 1];
    const at = before === undefined ? -1 : result.findIndex((e) => e.item.key === before.key);
    result.splice(at + 1, 0, { item, leaving: false });
    placed.add(item.key);
  });
  return result;
}
