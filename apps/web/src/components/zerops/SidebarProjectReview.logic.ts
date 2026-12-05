import { useAtomValue } from "@effect/atom-react";
import {
  accountReadsAtom,
  changeWorkKey,
  shownHqAppChangesAtom,
  shownHqNavigationAtom,
} from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";
import { useClientSettings } from "~/hooks/useSettings";
import { formatShortTimestamp } from "~/timestampFormat";
import { useAccountDataOptional } from "~/zerops/accountData";
import type { ZeropsMateIdentity } from "~/zerops/mateIdentities";
import { useMatePreview } from "~/zerops/projectFlows";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useHqAppDetails } from "~/zerops/useHqAppDetail";
import { useMateNeedsYou, workAsksOf } from "~/zerops/useNeedsYou";
import { useHqAppMateWork } from "~/zerops/useZeropsMateNextStep";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";

import { isBrowsableUrl } from "@t3tools/client-runtime/zerops/mateParts";
import type { HqMateWork } from "@t3tools/shared/hqStream";
import type { HqWorkAsk } from "@t3tools/shared/hqWork";
import {
  changeLineTone,
  changeStatus,
  changeStandingWords,
  changePressWords,
  displayChangeTitle,
  previewBuildTitle,
  type ChangePlacement,
  type ChangeStatus,
  changeReference,
  standingWords,
  type WaitingHead,
} from "@t3tools/client-runtime/zerops";
import { standingRow, type StandingPhraseKey } from "@t3tools/client-runtime/zerops/standingTable";
import type { MateFlowChange } from "@t3tools/client-runtime/zerops/projectFlow";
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
  type FlowPullRequest,
  REVIEW_LABEL,
  waitingHead,
  type ChangeStandingLine,
  type StandingReader,
} from "@t3tools/client-runtime/zerops";

import type { ReviewTarget } from "~/zerops/review";
import { reviewQueueOrder, type QueuedTarget } from "~/zerops/reviewQueue.logic";
import { workAskLabel } from "~/zerops/waiting.logic";
import type { OwnerMark } from "./SidebarMateRow.logic";

/** The changes the application menu and Board show for review. */
export function applicationChangeStandings<Change extends Pick<HqNavigationChange, "repo">>(
  changes: ReadonlyArray<Change> | undefined,
): ReadonlyArray<Change> | undefined {
  return changes?.filter(({ repo }) => repo !== RECIPE_REPO);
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
  readonly asks?: boolean;
  readonly mateProjectId?: string | null | undefined;
}): ProjectReviewItem | undefined {
  const { change, among, groupId, by, reader, asks = false } = input;
  const line = changeStandingLine(change, reader);
  if (line === undefined && !asks) return undefined;
  const { repo: repository, number } = change;
  const reference = `#${String(number)}`;
  return {
    key: changeRowKey({ repository, number }),
    target: { kind: "change", groupId, repository, number },
    title: line?.title ?? displayChangeTitle(change),
    label: among.some((other) => other.repo !== change.repo)
      ? `${repository} ${reference}`
      : reference,
    by,
    asks,
    mateProjectId:
      input.mateProjectId === null ? undefined : (input.mateProjectId ?? change.mateProjectId),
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
  return item.asks ? (item.standingLine?.button ?? "Review") : item.standingLine?.button;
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

const MATE_NEXT_STEP_LINES = 5;
type RowButton = "Review" | "View";
type StripButton =
  | RowButton
  | "Stop"
  | "Not now"
  | NonNullable<ReturnType<typeof standingWords>["askToMerge"]>["label"];
export interface MateStandingLine {
  readonly repository: string;
  readonly number: number;
  readonly title: string;
  readonly kind: "draft" | "change";
  readonly phraseKey: StandingPhraseKey;
  readonly status: ChangeStatus;
  /**
   * Where it stands in a few words, as a row says it after the change's number: whom it asks, whose
   * draft it is, else its short state; `undefined` where HQ says nothing more than its title.
   */
  readonly state: string | undefined;
  /** The ink its state is said in (`changeLineTone`): trouble, on its way, or quiet. */
  readonly tone: "attention" | "busy" | "quiet";
  readonly asks: boolean;
  readonly busy: boolean;
  readonly button: RowButton;
  readonly askMate?: { readonly expectedVersion: number } & ReturnType<typeof changePressWords>;
  readonly waitingVersion?: number;
  readonly viewBase?: { readonly number: number; readonly label: `View ${string}` };
  /** The move HQ asks for, in the reader's words. */
  readonly move?: string;
  readonly words: ReturnType<typeof standingWords>;
}

export type MateStandingStrip = {
  /** Its name to a screen reader: the one change and its state, or the heading and its count. */
  readonly title: string;
  /** What heads the list (`waitingHead`), also shown for a single row that asks the reader. */
  readonly heading: WaitingHead | undefined;
  readonly button?: StripButton | undefined;
  readonly sentence?: string | undefined;
  readonly askMate?: MateStandingLine["askMate"];
  readonly viewBase?: MateStandingLine["viewBase"];
  readonly lead: MateStandingLine;
  readonly rows: ReadonlyArray<MateStandingLine>;
  readonly lines: ReadonlyArray<MateStandingLine>;
  readonly more: number;
  readonly asking: ReadonlyArray<MateStandingLine>;
};

export function mateStandingStrip(
  rows: ReadonlyArray<MateStandingLine>,
  mateName: string,
): MateStandingStrip | undefined {
  const [lead] = rows;
  if (lead === undefined) return undefined;
  const asking = rows.filter((row) => row.asks);
  const heading = waitingHead(rows, mateName);
  if (rows.length === 1 && asking.length <= Number(lead.asks)) {
    const { button, askToMerge } = lead.words;
    const {
      askMate,
      status: { stop },
    } = lead;
    const viewBase = askMate === undefined ? lead.viewBase : undefined;
    const offeredButton = viewBase !== undefined ? "View" : button;
    const resolvedButton =
      offeredButton === null
        ? undefined
        : offeredButton === "Stop" && stop === undefined
          ? "View"
          : offeredButton === "Not now" && lead.waitingVersion === undefined
            ? lead.button
            : (offeredButton ?? lead.button);
    return {
      title: heading.asks ? `${heading.words} · ${lead.status.sentence}` : lead.status.sentence,
      heading: heading.asks ? heading : undefined,
      button: askMate === undefined ? resolvedButton : "Review",
      sentence: resolvedButton === askToMerge?.label ? askToMerge?.sentence : undefined,
      askMate,
      viewBase,
      lead,
      rows,
      lines: [],
      more: 0,
      asking,
    };
  }

  const lines =
    rows.length <= MATE_NEXT_STEP_LINES ? rows : rows.slice(0, MATE_NEXT_STEP_LINES - 1);
  return {
    title: heading.words,
    heading,
    lead,
    rows,
    lines,
    more: rows.length - lines.length,
    asking,
  };
}

export function mateStandingRows(
  changes: ReadonlyArray<MateFlowChange>,
  reader: StandingReader,
  surface: "pill" | "strip" = "pill",
  crewmatesFor?: (change: MateFlowChange) => ReadonlyArray<string | undefined> | undefined,
  previews?: ChangePlacement["previews"],
  workAsks?: ReadonlyMap<string, HqWorkAsk>,
): ReadonlyArray<MateStandingLine> {
  const open = changes.flatMap((change) => {
    if (change.heldBy !== undefined && change.standing?.draft != null) return [];
    const row = standingRow(change);
    return row?.workKind === undefined || (row.tone === "none" && row.phraseKey !== "working")
      ? []
      : [{ change, row, kind: row.workKind }];
  });
  const lines = open.flatMap(({ change, row, kind }) => {
    const working = row.phraseKey === "working";
    const crewmates = working ? crewmatesFor?.(change) : undefined;
    const phraseKey = row.phraseKey;
    if (phraseKey === null) return [];
    const { presses } = row;
    const ask = workAsks?.get(changeWorkKey(change.repo, change.number));
    const asks = ask !== undefined;
    const github = change.pullRequest;
    const link = github !== undefined && isBrowsableUrl(github.url) ? github : undefined;
    const status = changeStatus(change, reader, { previews });
    const waitingVersion = presses.includes("not-now") ? change.acceptedVersion?.number : undefined;
    const readerWords = changeStandingWords(change, row, reader);
    const standing = standingWords(change, { reader, readerWords, github: link, row, status });
    const workingNames = crewmates?.filter((name) => name !== undefined).slice(0, 2) ?? [];
    const others = (crewmates?.length ?? 0) - workingNames.length;
    const workingTitle =
      workingNames.length > 0
        ? `${workingNames.join(", ")}${others > 0 ? ` +${others}` : ""} building`
        : others > 0
          ? "Crew building"
          : "Working";
    const words: ReturnType<typeof standingWords> = working
      ? { title: workingTitle, detail: displayChangeTitle(change), summary: workingTitle }
      : surface === "strip" &&
          (phraseKey === "ready" ||
            phraseKey === "ready-first-version" ||
            phraseKey === "ready-built-while-working")
        ? { ...standing, summary: standing.title }
        : standing;
    const title =
      status.place === "preview" && status.build !== undefined
        ? previewBuildTitle(change)
        : displayChangeTitle(change);
    const titleOf = (number: number) =>
      reader.relatedChange?.(change.repo, number)?.title ??
      changes.find((other) => other.repo === change.repo && other.number === number)?.title;
    const viewBase = row.basePresses?.find((press) => press.kind === "view-base");
    const said =
      words.namedAsk ??
      words.state ??
      words.summary ??
      (words.title === title ? undefined : words.title);
    const state = said === undefined ? undefined : said.charAt(0).toUpperCase() + said.slice(1);
    const inked = changeLineTone(row);
    const move = ask === undefined ? undefined : workAskLabel(ask.kind, reader.mateName);
    const line: MateStandingLine = {
      repository: change.repo,
      number: change.number,
      title,
      kind,
      phraseKey,
      status,
      state,
      tone: inked === "attention" ? "attention" : inked === "busy" ? "busy" : "quiet",
      asks,
      busy: crewmates !== undefined || inked === "busy" || phraseKey.startsWith("sending-"),
      button: changeStandingLine(change, reader)?.button ?? "View",
      ...(presses.includes("ask-mate") && change.acceptedVersion !== undefined
        ? {
            askMate: {
              expectedVersion: change.acceptedVersion.number,
              ...changePressWords("ask-mate", { mateName: reader.mateName }),
            },
          }
        : {}),
      ...(waitingVersion === undefined ? {} : { waitingVersion }),
      ...(move === undefined ? {} : { move }),
      ...(viewBase === undefined
        ? {}
        : {
            viewBase: {
              number: viewBase.number,
              label: `View ${changeReference(viewBase.number, titleOf)}`,
            },
          }),
      words,
    };
    return [{ line, updatedAt: change.updatedAt }];
  });
  return lines
    .sort(
      (left, right) =>
        Number(right.line.asks) - Number(left.line.asks) ||
        Number(right.line.busy) - Number(left.line.busy) ||
        right.updatedAt.localeCompare(left.updatedAt) ||
        right.line.number - left.line.number ||
        left.line.repository.localeCompare(right.line.repository),
    )
    .map(({ line }) => line);
}

type WorkLine = HqMateWork["lines"][number];
type WorkChange = Pick<MateFlowChange, "repo" | "title"> & { readonly branch?: string | undefined };

interface WorkWriter {
  readonly piece: string;
  readonly name?: string | undefined;
}

interface MateWorkRow {
  readonly key: string;
  readonly branch: string;
  readonly kind: WorkLine["kind"];
  readonly phraseKey: "workspace" | "crew-copy" | "helper" | "branch";
  readonly unsaved: number;
  readonly unpushed: number;
  readonly writer?: WorkWriter | undefined;
}

interface ChangeWriters {
  readonly crewmates: ReadonlyArray<string | undefined>;
  readonly helpers: number;
}

export interface MateWorkRows {
  readonly notDraftYet: ReadonlyArray<MateWorkRow>;
  /** Change numbers belong to their repository. */
  readonly writersByChange: ReadonlyMap<string, ReadonlyMap<number, ChangeWriters>>;
  readonly beads: number;
  readonly lastSeen: string | null;
}

const noWork: MateWorkRows = {
  notDraftYet: [],
  writersByChange: new Map(),
  beads: 0,
  lastSeen: null,
};

const workPhrases = {
  lease: "workspace",
  worktree: "workspace",
  "crew-copy": "crew-copy",
  helper: "helper",
  branch: "branch",
} as const;

function isUnattachedWork(line: WorkLine): boolean {
  return (
    line.change === undefined &&
    (line.unsaved > 0 || line.unpushed > 0 || line.writes !== undefined)
  );
}

/** HQ supplies the attachment. The branch title only supplies words for an unattached writer. */
export function mateWorkRows(
  work: HqMateWork | undefined,
  changes: ReadonlyArray<WorkChange>,
  linked: boolean,
): MateWorkRows {
  if (work === undefined) return noWork;
  const titles = new Map(
    changes.flatMap((change) =>
      change.branch === undefined
        ? []
        : [[JSON.stringify([change.repo, change.branch]), displayChangeTitle(change)] as const],
    ),
  );
  const unattached: WorkLine[] = [];
  const writersByChange = new Map<string, Map<number, ChangeWriters>>();
  for (const line of work.lines) {
    if (isUnattachedWork(line)) {
      unattached.push(line);
      continue;
    }
    if (line.change === undefined || line.writes === undefined) continue;
    if (line.kind !== "crew-copy" && line.kind !== "helper") continue;
    const repo = writersByChange.get(line.repo) ?? new Map<number, ChangeWriters>();
    const writers = repo.get(line.change) ?? { crewmates: [], helpers: 0 };
    const name = line.holder?.crewmate?.name;
    repo.set(line.change, {
      crewmates: line.kind === "crew-copy" ? [...writers.crewmates, name] : writers.crewmates,
      helpers: writers.helpers + Number(line.kind === "helper"),
    });
    writersByChange.set(line.repo, repo);
  }
  const notDraftYet = unattached
    .sort(
      (left, right) =>
        Number(right.writes !== undefined) - Number(left.writes !== undefined) ||
        right.unsaved - left.unsaved ||
        left.branch.localeCompare(right.branch, "en") ||
        left.repo.localeCompare(right.repo, "en") ||
        left.host.localeCompare(right.host, "en"),
    )
    .map((line): MateWorkRow => {
      const { repo, host, branch, kind, unsaved, unpushed, writes } = line;
      return {
        key: JSON.stringify([repo, host, branch]),
        branch,
        kind,
        phraseKey: workPhrases[kind],
        unsaved,
        unpushed,
        ...(writes !== undefined
          ? {
              writer: {
                piece: titles.get(JSON.stringify([repo, writes])) ?? writes,
                name: line.holder?.crewmate?.name,
              },
            }
          : {}),
      };
    });
  return {
    notDraftYet,
    writersByChange,
    beads: notDraftYet.length,
    lastSeen: linked ? null : work.at,
  };
}

/** The strip can describe live crew work on a Draft even when the pill has no reason to show it. */
export function mateWorkStandingRows(
  changes: ReadonlyArray<MateFlowChange>,
  reader: StandingReader,
  work: MateWorkRows,
  previews?: ChangePlacement["previews"],
  workAsks?: ReadonlyMap<string, HqWorkAsk>,
): ReadonlyArray<MateStandingLine> {
  return mateStandingRows(
    changes,
    reader,
    "strip",
    ({ repo, number }) => work.writersByChange.get(repo)?.get(number)?.crewmates,
    previews,
    workAsks,
  );
}

/** The same inventory line in the pill and in a bead's detail. */
export function mateWorkLine(row: MateWorkRow, mateName: string) {
  const { branch, phraseKey, writer, unsaved, unpushed } = row;
  let title = branch;
  let place: string;
  switch (phraseKey) {
    case "workspace":
      place = `in ${mateName}'s workspace`;
      break;
    case "crew-copy":
      place =
        writer === undefined
          ? `in a crew copy of ${mateName}'s code`
          : `in its own copy of ${mateName}'s code`;
      if (writer !== undefined) title = `${writer.name ?? "A crewmate"} builds "${writer.piece}"`;
      break;
    case "helper":
      place = `in a helper's copy of ${mateName}'s code`;
      if (writer !== undefined) title = `A helper builds "${writer.piece}"`;
      break;
    case "branch":
      place = "no copy";
      break;
  }
  const detail = [
    place,
    ...(unsaved === 0 ? [] : [`${unsaved} ${unsaved === 1 ? "file" : "files"} not saved`]),
    ...(unpushed === 0 ? [] : [`${unpushed} ${unpushed === 1 ? "commit" : "commits"} not pushed`]),
  ].join(" · ");
  return { title, detail };
}

export type WaitingTone = "blocks" | "asks" | "moves" | "waits";

/** The ink of a change's mark by what its row says: trouble first, then the reader's, then motion. */
export function waitingTone(row: Pick<MateStandingLine, "tone" | "asks" | "busy">): WaitingTone {
  if (row.tone === "attention") return "blocks";
  if (row.asks) return "asks";
  if (row.busy) return "moves";
  return "waits";
}

const NO_ROWS: ReadonlyArray<MateStandingLine> = [];

/** The chat's two doors read one Mate's admitted rows from the mounted account. */
export function useZeropsMateStanding(
  mate: ZeropsMateIdentity | undefined,
  surface: "strip" | "pill" = "strip",
) {
  const session = useZeropsSessionOptional();
  const userId = session?.user?.id;
  const account = useAccountDataOptional();
  const data = account?.data;
  const orgId = account?.orgId ?? null;
  const groupId =
    session?.status === "signed-in" &&
    session.activeOrganization?.id === orgId &&
    mate?.chief !== true
      ? mate?.groupId
      : undefined;
  const projectId = mate?.projectId;
  const waits = useMateNeedsYou(projectId);
  const previews = useMatePreview(groupId, projectId);
  const changesAtom = useMemo(
    () =>
      Atom.make((get) => {
        const mounted = get(accountReadsAtom);
        if (
          groupId === undefined ||
          mounted === null ||
          mounted.data !== data ||
          mounted.orgId !== orgId
        )
          return undefined;
        return get(shownHqAppChangesAtom)[groupId];
      }),
    [groupId, data, orgId],
  );
  const changes = useAtomValue(changesAtom);
  const hqLive = useAtomValue(shownHqNavigationAtom, (read) => read.link.kind === "live");
  const report = useHqAppMateWork(groupId)[projectId ?? ""];
  const appIds = useMemo(() => (groupId === undefined ? [] : [groupId]), [groupId]);
  const detailRead = useHqAppDetails(appIds)[groupId ?? ""];
  const detail = detailRead?.failure === null ? detailRead.changes : undefined;
  const person = useHqPersonNames(orgId ?? undefined);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const mateName = mate?.name;
  const { rows, inventory } = useMemo(() => {
    if (projectId === undefined || mateName === undefined)
      return { rows: NO_ROWS, inventory: undefined };
    const clock = (iso: string) => formatShortTimestamp(iso, timestampFormat);
    const reader: StandingReader = {
      mateName,
      userId,
      person,
      clock,
      relatedChange: (repo, number) =>
        detail?.find((change) => change.repo === repo && change.number === number) ??
        changes?.find((change) => change.repo === repo && change.number === number),
    };
    const mateDetails = detail?.filter((change) => change.mateProjectId === projectId);
    const mateChanges =
      mateDetails?.map((change) => ({ ...change, hasHead: change.head !== null })) ??
      changes?.filter((change) => change.mateProjectId === projectId) ??
      [];
    const work = mateWorkRows(report?.work, mateDetails ?? mateChanges, report?.linked === true);
    const asks = workAsksOf(waits);
    return {
      rows:
        surface === "pill"
          ? mateStandingRows(mateChanges, reader, "pill", undefined, previews, asks)
          : mateWorkStandingRows(mateChanges, reader, work, previews, asks),
      inventory:
        surface === "pill" && work.notDraftYet.length > 0
          ? {
              rows: work.notDraftYet,
              mateName,
              lastSeen: work.lastSeen === null ? null : clock(work.lastSeen),
            }
          : undefined,
    };
  }, [
    changes,
    detail,
    mateName,
    person,
    previews,
    projectId,
    report?.work,
    report?.linked,
    surface,
    timestampFormat,
    userId,
    waits,
  ]);
  return {
    groupId,
    orgId,
    rows,
    inventory,
    changes,
    // The start strip needs a successful read. The standing rows can use held detail.
    detail: detailRead?.failure === null ? detail : undefined,
    hqLive,
    person,
  };
}
