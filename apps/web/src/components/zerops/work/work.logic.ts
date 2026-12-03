import {
  changeWaitsOnViewer,
  reviewAddresses,
  type AppAddress,
  type FlowPullRequest,
  type ReleaseStanding,
  type RunVersionOffer,
} from "@t3tools/client-runtime/zerops";
import { changeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import { isMergedChange } from "@t3tools/client-runtime/zerops/projectFlow";
import { taskChangeStanding } from "@t3tools/client-runtime/zerops/standingTable";
import type { HqChange } from "@t3tools/shared/hqChanges";

import type { WorkTab } from "~/rightPanelStore";

import { taskLife } from "../board/taskLife.logic";
import type { BoardChangeMateOf } from "../projectAutomation/boardChanges.logic";
import type { boardLanes, BoardItem, Lane } from "../projectAutomation/taskBoard.logic";
import type { TrackStopId, WorkTrack } from "../workTrack/workTrack.logic";
import type { ChangeWrite } from "./workBar.logic";

export interface WorkViewer {
  readonly mateOf: BoardChangeMateOf;
}

export type WorkRow = BoardItem & { readonly waits: boolean; readonly mine: boolean };
export type WorkPhaseTrack = Pick<WorkTrack, "face" | "dots">;

export interface WorkPhase {
  readonly count: number;
  readonly waits: number;
  readonly runs?: string;
  readonly failed?: string;
  readonly items: ReadonlyArray<WorkRow>;
}

/** The reader's Mate, their put or take, and any work that asks them. */
export function isMine(item: BoardItem, viewer: WorkViewer, waits: boolean): boolean {
  if (waits) return true;
  const task = item.kind === "task" ? item.row : item.task;
  const holder = task?.holder;
  if (task?.origin.putBy === "you" || (holder?.kind === "person" && holder.name === "you"))
    return true;
  const projectId = item.kind === "change" ? item.change.pull.mateProjectId : holder?.projectId;
  return projectId !== undefined && viewer.mateOf(projectId)?.mine === true;
}

export function othersWork(...lists: ReadonlyArray<ReadonlyArray<WorkRow>>): boolean {
  return lists.some((items) => items.some((item) => !item.mine));
}

function waitsOnViewer(item: BoardItem): boolean {
  if (item.kind === "task")
    return taskLife({ row: item.row, proposal: null, holder: null, mood: null }).yours;
  const { repository: repo, standing, may, asks } = item.change.pull;
  return changeWaitsOnViewer({ repo, standing, may, asks });
}

function latestAt(item: BoardItem): number {
  if (item.kind === "task") return item.row.latestAt;
  const { updatedAt } = item.change.pull;
  return updatedAt === undefined ? (item.task?.latestAt ?? 0) : Date.parse(updatedAt) || 0;
}

const rowRank = (row: WorkRow): number => (row.waits ? 0 : row.mine ? 1 : 2);

/** Waits, mine, others. In each group the latest work comes first. */
export function workRowOrder(rows: ReadonlyArray<WorkRow>): ReadonlyArray<WorkRow> {
  return rows.toSorted(
    (left, right) => rowRank(left) - rowRank(right) || latestAt(right) - latestAt(left),
  );
}

const FLAT_WORK_LIMIT = 12;

export interface WorkGroup {
  readonly key: string;
  readonly label?: string;
  readonly fold?: "open" | "closed";
  readonly rows: ReadonlyArray<WorkRow>;
}

/** A linked task supplies the change's holder while they share the same Mate. */
export function workTaskHolder(row: WorkRow) {
  if (row.kind === "task") return row.row.holder;
  const holder = row.task?.holder;
  return holder?.projectId === row.change.pull.mateProjectId ? holder : null;
}

function groupOwner(row: WorkRow, mateOf: BoardChangeMateOf) {
  const holder = workTaskHolder(row);
  if (holder?.kind === "person")
    return { person: true, key: `person:${holder.userId}`, label: holder.name };
  if (holder?.kind === "pool")
    return {
      person: false,
      key: `mate:${holder.projectId}`,
      label: mateOf(holder.projectId)?.name ?? holder.name ?? "Its Mate",
    };
  if (row.kind === "task") return { person: false, key: "unassigned", label: "Unassigned" };
  const { pull, who } = row.change;
  const mate = mateOf(pull.mateProjectId);
  return mate?.automated !== true && pull.authorUserId != null
    ? { person: true, key: `person:${pull.authorUserId}`, label: who }
    : { person: false, key: `mate:${pull.mateProjectId}`, label: mate?.name ?? who };
}

/** Shape the ordered phase read for the list. The queue stays folded below the active work. */
export function workGroups(
  rows: ReadonlyArray<WorkRow>,
  notStarted: ReadonlyArray<WorkRow>,
  mateOf: BoardChangeMateOf,
  leading: ReadonlyArray<WorkRow> = [],
): ReadonlyArray<WorkGroup> {
  const grouped = rows.length + leading.length > FLAT_WORK_LIMIT;
  const waiting = rows.filter(({ waits }) => waits);
  const remaining = rows.filter(({ waits }) => !waits);
  const groups: WorkGroup[] = leading.length > 0 ? [{ key: "leading", rows: leading }] : [];
  if (waiting.length > 0)
    groups.push({
      key: "waits",
      label: "Waits for you",
      rows: waiting,
      ...(grouped ? { fold: "open" } : {}),
    });

  if (grouped) {
    const yours: WorkRow[] = [];
    type HolderGroup = Omit<WorkGroup, "rows"> & { rows: WorkRow[] };
    const people = new Map<string, HolderGroup>();
    const mates = new Map<string, HolderGroup>();
    for (const row of remaining) {
      if (row.mine) {
        yours.push(row);
        continue;
      }
      const { person, key, label } = groupOwner(row, mateOf);
      const holders = person ? people : mates;
      const group = holders.get(key);
      if (group === undefined) holders.set(key, { key, label, fold: "closed", rows: [row] });
      else group.rows.push(row);
    }
    if (yours.length > 0) groups.push({ key: "yours", label: "Yours", fold: "open", rows: yours });
    groups.push(...people.values(), ...mates.values());
  } else if (remaining.length > 0) {
    groups.push({ key: "flat", rows: remaining });
  }

  if (notStarted.length > 0)
    groups.push({ key: "queued", label: "Not started", fold: "closed", rows: notStarted });
  return groups;
}

/** A change belongs to the same Work phase from its list or from Review. */
export function workTabForChange(
  change: Pick<FlowPullRequest, "state" | "standing" | "acceptedVersion"> | undefined,
  release: ReleaseStanding | undefined,
): WorkTab {
  if (release === "live") return "production";
  if (isMergedChange(change)) return "stage";
  return taskChangeStanding(change) === "accepted" ? "preview" : "draft";
}

/** The bubble and the tabs read one count and the same rows for the app. */
export function workPhases(
  board: ReturnType<typeof boardLanes>,
  track: WorkPhaseTrack | undefined,
  viewer: WorkViewer,
  mine: boolean,
) {
  const lanes = new Map(board.lanes.map(({ id, items }) => [id, items]));
  const lane = (id: Lane) => lanes.get(id) ?? [];
  const row = (item: BoardItem, waits: boolean): WorkRow => ({
    ...item,
    waits,
    mine: isMine(item, viewer, waits),
  });
  const byTab: Record<WorkTab, WorkRow[]> = { draft: [], preview: [], stage: [], production: [] };
  const add = (items: ReadonlyArray<BoardItem>, taskTab: WorkTab) => {
    for (const item of items) {
      const tab =
        item.kind === "change" ? workTabForChange(item.change.pull, item.change.release) : taskTab;
      byTab[tab].push(row(item, (tab === "draft" || tab === "preview") && waitsOnViewer(item)));
    }
  };
  add(lane("review"), "preview");
  add(board.box.items, "draft");
  add(lane("progress"), "draft");
  add(lane("merged"), "stage");
  add(lane("live"), "production");
  const { draft, preview, stage, production } = byTab;
  const queued = lane("queued").map((item) => row(item, false));
  const hasOthers = othersWork(draft, preview, stage, production, queued);
  const showMine = mine && hasOthers;
  const visible = (items: ReadonlyArray<WorkRow>) =>
    showMine ? items.filter((item) => item.mine) : items;

  const active = track?.dots.find(({ dot }) => dot === "here")?.id;
  const face = track?.face;
  const phase = (id: TrackStopId, items: ReadonlyArray<WorkRow>): WorkPhase => ({
    count: id === "production" ? 0 : items.length,
    waits: items.filter((item) => item.waits).length,
    ...(id === active && face?.kind === "building" ? { runs: face.word } : {}),
    ...(id === active && face?.kind === "failed" ? { failed: face.word } : {}),
    items,
  });
  const phases = {
    draft: phase("draft", workRowOrder(visible(draft))),
    preview: phase("preview", workRowOrder(visible(preview))),
    stage: phase("stage", visible(stage)),
    production: phase("production", visible(production)),
  };
  return {
    phases,
    notStarted: visible(queued),
    hasOthers,
    mine: showMine,
    mergedOthers: stage.length - phases.stage.count,
  };
}

export type WorkOpenOffer =
  | { readonly kind: "open"; readonly address: AppAddress }
  | { readonly kind: "start-and-open" }
  | { readonly kind: "none" };

/** Open the displayed work's own copy, or use its accepted version's run offer. */
export function workOpenOffer(
  addresses: ReadonlyArray<AppAddress>,
  change: Parameters<typeof reviewAddresses>[1],
  look: Parameters<typeof reviewAddresses>[2],
  run?: RunVersionOffer | null,
): WorkOpenOffer {
  const { draft, previews } = reviewAddresses(addresses, change, look);
  const address = draft ?? previews[0] ?? (run?.kind === "active" ? run.addresses[0] : undefined);
  if (address !== undefined) return { kind: "open", address };
  return run?.kind === "start" ? { kind: "start-and-open" } : { kind: "none" };
}

/** Follow only the version named by this detail's acknowledged press. */
export function workTabAfterPress(
  action: ChangeWrite | undefined,
  change: HqChange,
  tab: WorkTab,
): WorkTab | undefined {
  const write = action?.write;
  if (write === undefined) return undefined;
  const { open, row } = changeReviewLook(change, undefined);
  const standing = row?.phraseKey;
  const merged = standing === "merged-in-mate" || standing === "merged-on-github";
  const accepted = change.acceptedVersion;
  if (write.kind === "accept-revision") {
    if (accepted?.head !== write.expectedHead || accepted.text !== write.expectedText) return;
    if (merged && write.wish === "merge") return "stage";
    if (open && tab === "draft") return "preview";
  }
  if (write.kind === "merge-reviewed-change" && merged) {
    const matches =
      "expectedVersion" in write
        ? accepted?.number === write.expectedVersion
        : change.landedHead === write.expectedHead;
    if (matches) return "stage";
  }
  if (
    write.kind === "close-reviewed-change" &&
    (standing === "dropped-in-mate" || standing === "dropped-on-github")
  ) {
    return tab;
  }
  return undefined;
}
