import {
  changeWaitsOnViewer,
  reviewAddresses,
  type AppAddress,
  type RunVersionOffer,
} from "@t3tools/client-runtime/zerops";
import { changeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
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

/** The bubble and the tabs read one count and the same rows for the app. */
export function workPhases(
  board: ReturnType<typeof boardLanes>,
  track: WorkPhaseTrack | undefined,
  viewer: WorkViewer,
  mine: boolean,
) {
  const lanes = new Map(board.lanes.map(({ id, items }) => [id, items]));
  const lane = (id: Lane) => lanes.get(id) ?? [];
  const rows = (items: ReadonlyArray<BoardItem>, canWait: boolean): ReadonlyArray<WorkRow> =>
    items.map((item) => {
      const waits = canWait && waitsOnViewer(item);
      return { ...item, waits, mine: isMine(item, viewer, waits) };
    });
  const draft = rows([...board.box.items, ...lane("progress")], true);
  const preview = rows(lane("review"), true);
  const stage = rows(lane("merged"), false);
  const production = rows(lane("live"), false);
  const queued = rows(lane("queued"), false);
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
