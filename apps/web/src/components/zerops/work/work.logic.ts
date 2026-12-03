import type { HqAppDetailRead } from "@t3tools/client-runtime/data";
import {
  changeWaitsOnViewer,
  homeOf,
  workState,
  WORK_STATE_WORDS,
  reviewAddresses,
  type AppAddress,
  type RunVersionOffer,
} from "@t3tools/client-runtime/zerops";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqMateWork } from "@t3tools/shared/hqStream";

import type { WorkSelection, WorkTab } from "~/rightPanelStore";
import type { RunningMateChat } from "~/zerops/mateActivityAtoms";
import { WORK_TAB_OF_HOME } from "~/zerops/workPhase";

import { taskLife } from "../board/taskLife.logic";
import type { BoardChangeMateOf } from "../projectAutomation/boardChanges.logic";
import type { BoardItem } from "../projectAutomation/taskBoard.logic";
import type { ReleaseChangeRow } from "../review/ZeropsReview.logic";
import type { TrackStopId, WorkTrack } from "../workTrack/workTrack.logic";
import type { ChangeWrite } from "./workBar.logic";

export interface WorkViewer {
  readonly mateOf: BoardChangeMateOf;
  /** Whether a Mate, by its project, runs a turn now: a taken task's Mate at work on it. */
  readonly working?: ((projectId: string) => boolean) | undefined;
}

export type WorkRow = BoardItem & { readonly waits: boolean; readonly mine: boolean };
export type WorkPhaseTrack = Pick<WorkTrack, "face" | "dots">;
export type RunningWorkChat = RunningMateChat & {
  readonly projectId: string;
  readonly title: string;
};

export interface WorkPhase<Row = WorkRow> {
  readonly count: number;
  readonly waits: number;
  readonly runs?: string;
  readonly failed?: string;
  readonly items: ReadonlyArray<Row>;
}

/** Working on and Checked can open their only work directly. */
export function workForTabPress(
  tab: WorkTab,
  phase: WorkPhase<WorkRow | ReleaseChangeRow>,
): WorkSelection | undefined {
  if ((tab !== "draft" && tab !== "preview") || phase.count !== 1) return undefined;
  const only = phase.items[0];
  if (only === undefined || !("kind" in only)) return undefined;
  if (only.kind === "task") return { taskId: only.row.id };
  const { repository, number } = only.change.pull;
  return { repository, number };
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

function waitsOnViewer(item: BoardItem, viewer: WorkViewer): boolean {
  if (item.kind === "task") {
    const projectId = item.row.holder?.projectId;
    const working = projectId !== undefined && viewer.working?.(projectId) === true;
    return taskLife({
      row: item.row,
      proposal: null,
      holder: null,
      mood: working ? "working" : null,
    }).yours;
  }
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
  readonly label: string;
  readonly fold?: "open" | "closed";
  readonly hideCount?: true;
  readonly rows: ReadonlyArray<WorkRow>;
  readonly holders?: ReadonlyArray<WorkGroup>;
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
  if (holder?.kind === "pool") {
    const name = mateOf(holder.projectId)?.name ?? holder.name;
    return name == null
      ? { person: false, key: "unassigned", label: "Unassigned" }
      : { person: false, key: `mate:${holder.projectId}`, label: name };
  }
  if (row.kind === "task") return { person: false, key: "unassigned", label: "Unassigned" };
  const { pull, who } = row.change;
  const mate = mateOf(pull.mateProjectId);
  return mate?.automated !== true && pull.authorUserId != null
    ? { person: true, key: `person:${pull.authorUserId}`, label: who }
    : { person: false, key: `mate:${pull.mateProjectId}`, label: mate?.name ?? who };
}

/** Shape the ordered phase read for the list. The queue sits below the active work. */
export function workGroups(
  rows: ReadonlyArray<WorkRow>,
  notStarted: ReadonlyArray<WorkRow>,
  mateOf: BoardChangeMateOf,
  remainingLabel: string,
  leading?: WorkGroup,
): ReadonlyArray<WorkGroup> {
  const size = rows.length + (leading?.rows.length ?? 0);
  const grouped = size > FLAT_WORK_LIMIT;
  const waiting = rows.filter(({ waits }) => waits);
  const remaining = rows.filter(({ waits }) => !waits);
  const groups: WorkGroup[] = leading === undefined ? [] : [leading];
  if (waiting.length > 0)
    groups.push({
      key: "waits",
      label: "Waits for you",
      rows: waiting,
      ...(grouped ? { fold: "open" } : {}),
    });

  if (remaining.length > 0)
    groups.push({
      key: "remaining",
      label: remainingLabel,
      rows: remaining,
      ...(grouped ? { holders: workHolders(remaining, mateOf) } : {}),
    });

  if (notStarted.length > 0)
    groups.push({
      key: "queued",
      label: WORK_STATE_WORDS.notStarted,
      ...(size >= FLAT_WORK_LIMIT ? { fold: "closed" } : { hideCount: true }),
      rows: notStarted,
    });
  return groups;
}

function workHolders(
  rows: ReadonlyArray<WorkRow>,
  mateOf: BoardChangeMateOf,
): ReadonlyArray<WorkGroup> {
  const yours: WorkRow[] = [];
  type HolderGroup = Omit<WorkGroup, "rows"> & { rows: WorkRow[] };
  const people = new Map<string, HolderGroup>();
  const mates = new Map<string, HolderGroup>();
  for (const row of rows) {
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
  const groups: WorkGroup[] = [];
  if (yours.length > 0) groups.push({ key: "yours", label: "Yours", fold: "open", rows: yours });
  return [...groups, ...people.values(), ...mates.values()];
}

/** A turn has its own row until the work it holds has a Board row. */
export function workingChatsWithoutRows(
  running: ReadonlyArray<RunningWorkChat>,
  items: ReadonlyArray<BoardItem>,
  reports: Readonly<Record<string, { readonly work: HqMateWork }>>,
): ReadonlyArray<RunningWorkChat> {
  if (running.length === 0) return running;
  const taskRoutes = new Set<string>();
  const changes = new Set<string>();
  for (const item of items) {
    if (item.kind === "task") {
      if (item.row.lane !== "notStarted" && homeOf(item.row.lane) === "working" && item.row.route)
        taskRoutes.add(item.row.route.split("?")[0]!);
    } else {
      const { phase } = item.change.status;
      if (homeOf(phase) !== "working" && homeOf(phase) !== "checked") continue;
      const { mateProjectId, repository, number, branch } = item.change.pull;
      changes.add(JSON.stringify([mateProjectId, repository, number]));
      if (branch !== undefined) changes.add(JSON.stringify([mateProjectId, repository, branch]));
    }
  }
  const heldBy = new Set<string>();
  for (const [projectId, { work }] of Object.entries(reports)) {
    for (const line of work.lines) {
      const conversationId = line.holder?.conversationId;
      if (line.kind === "helper" || conversationId === undefined) continue;
      if (changes.has(JSON.stringify([projectId, line.repo, line.change ?? line.branch])))
        heldBy.add(JSON.stringify([projectId, conversationId]));
    }
  }
  return running.filter(
    ({ projectId, ref }) =>
      !heldBy.has(JSON.stringify([projectId, ref.threadId])) &&
      !taskRoutes.has(
        `/${encodeURIComponent(ref.environmentId)}/${encodeURIComponent(ref.threadId)}`,
      ),
  );
}

/** The bubble and the tabs read one count and the same rows for the app. */
export function workPhases(
  items: ReadonlyArray<BoardItem>,
  track: WorkPhaseTrack | undefined,
  viewer: WorkViewer,
  mine: boolean,
  releaseRows: ReadonlyArray<ReleaseChangeRow> = [],
  runningChats: ReadonlyArray<RunningWorkChat> = [],
) {
  const byTab = { draft: [] as WorkRow[], preview: [] as WorkRow[], production: [] as WorkRow[] };
  const queued: WorkRow[] = [];
  for (const item of items) {
    const state = item.kind === "task" ? item.row.lane : item.change.status.phase;
    const home = homeOf(state);
    if (home === "ended" || home === "merged") continue;
    const waits = (home === "working" || home === "checked") && waitsOnViewer(item, viewer);
    const row: WorkRow = { ...item, waits, mine: isMine(item, viewer, waits) };
    (state === "notStarted" ? queued : byTab[WORK_TAB_OF_HOME[home]]).push(row);
  }
  const { draft, preview, production } = byTab;
  const myChat = ({ projectId }: RunningWorkChat) => viewer.mateOf(projectId)?.mine === true;
  const hasOthers =
    othersWork(draft, preview, production, queued) || runningChats.some((chat) => !myChat(chat));
  const showMine = mine && hasOthers;
  const visible = (items: ReadonlyArray<WorkRow>) =>
    showMine ? items.filter((item) => item.mine) : items;

  const active = track?.dots.find(({ dot }) => dot === "here")?.id;
  const face = track?.face;
  const notStarted = visible(queued);
  const running = (showMine ? runningChats.filter(myChat) : runningChats).toSorted((a, b) =>
    b.at.localeCompare(a.at),
  );
  const phase = <Row extends WorkRow | ReleaseChangeRow>(
    id: TrackStopId,
    items: ReadonlyArray<Row>,
  ): WorkPhase<Row> => ({
    count: items.length,
    waits: items.filter((item) => "waits" in item && item.waits).length,
    ...(id === active && face?.kind === "building" ? { runs: face.word } : {}),
    ...(id === active && face?.kind === "failed" ? { failed: face.word } : {}),
    items,
  });
  const working = phase("draft", workRowOrder(visible(draft)));
  const phases = {
    draft: { ...working, count: working.count + running.length },
    preview: phase("preview", workRowOrder(visible(preview))),
    stage: phase("stage", releaseRows),
    production: phase("production", visible(production)),
  };
  return { phases, notStarted, running, hasOthers, mine: showMine };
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
  const phase = workState({ kind: "change", change, task: null });
  const accepted = change.acceptedVersion;
  if (write.kind === "accept-revision") {
    if (accepted?.head !== write.expectedHead || accepted.text !== write.expectedText) return;
    if (phase === "merged" && write.wish === "merge") return "stage";
    if (phase === "checked" && tab === "draft") return "preview";
  }
  if (write.kind === "merge-reviewed-change" && phase === "merged") {
    const matches =
      "expectedVersion" in write
        ? accepted?.number === write.expectedVersion
        : change.landedHead === write.expectedHead;
    if (matches) return "stage";
  }
  if (write.kind === "close-reviewed-change" && phase === "ended") {
    return tab;
  }
  return undefined;
}

/** A merge receipt and the release offer are separate reads. Follow only into a list that has the work. */
export function mergedWorkArrival(
  work: { readonly repository: string; readonly number: number },
  offer: HqAppDetailRead["releaseChanges"],
) {
  if (offer?.state !== "known") return "waiting";
  return offer.changes.some(
    ({ repo, number }) => repo === work.repository && number === work.number,
  )
    ? "offered"
    : "omitted";
}
