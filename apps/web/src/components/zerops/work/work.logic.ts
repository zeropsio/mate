import {
  appWorkActiveRows,
  appWorkRows,
  type AppWorkRead,
  type AppWorkRow,
} from "@t3tools/client-runtime/data";
import {
  WORK_GROUP_WORDS,
  reviewAddresses,
  workWords,
  type AppAddress,
  type RunVersionOffer,
} from "@t3tools/client-runtime/zerops";

import type { WorkSelection, WorkTab } from "~/rightPanelStore";
import { workActivity, type WorkActivity } from "./ActivityLine";
import { workReleaseActivity } from "./mergedStep.logic";
import { shortAge, workMoment } from "./workTime";

export type WorkRow = AppWorkRow;

export interface WorkRowLineModel {
  readonly owner?: string | undefined;
  readonly words?: string | undefined;
  readonly time?: string | undefined;
  readonly activity?: WorkActivity | undefined;
}

function workRowAge(row: AppWorkRow, nowMs?: number): string | undefined {
  const at = row.updatedAt ?? row.acceptedAt ?? row.ask?.since;
  return at === undefined ? undefined : shortAge(at, nowMs);
}

/** A Checked row and its bar use the same actors and moment. */
export function workRowStanding(row: AppWorkRow, nowMs?: number) {
  const { state, ask, acceptedAt, acceptedByName, askedOfName } = row;
  const waitsForMerge = ask?.kind === "merge";
  const time = waitsForMerge
    ? workMoment(acceptedAt ?? ask.since, "", nowMs)
    : workRowAge(row, nowMs);
  return {
    ...workWords({
      state,
      ask: ask?.kind,
      actor: acceptedByName,
      askedOf: askedOfName,
      at: waitsForMerge || askedOfName !== undefined ? time : undefined,
    }),
    time,
  };
}

/** Use the row's attribution and age even while its detail is still loading. */
export function workRowLine(
  row: AppWorkRow,
  { detail = false, nowMs }: { readonly detail?: boolean; readonly nowMs?: number } = {},
): WorkRowLineModel {
  const { holder, holderName, holderOwner, holderIsMine } = row;
  let owner = holder === null ? undefined : holderName;
  if (owner !== undefined && holder?.kind === "mate") {
    if (holderIsMine === true) owner = `your ${owner}`;
    else if (holderOwner !== undefined) owner = `${holderOwner}’s ${owner}`;
  }
  const activity = workActivity(row, nowMs, "row");
  if (activity !== undefined)
    return {
      owner,
      activity,
      time: activity.elapsed === undefined ? workRowAge(row, nowMs) : undefined,
    };
  const words = workRowStanding(row, nowMs);
  return {
    owner,
    words: detail ? (words.detail ?? words.row) : words.row,
    time: words.time,
  };
}
export interface WorkPhase<Row = WorkRow> {
  readonly count: number;
  readonly waits: number;
  readonly activity?: WorkActivity | undefined;
  readonly items: ReadonlyArray<Row>;
}

export function workForTabPress(tab: WorkTab, phase: WorkPhase): WorkSelection | undefined {
  if ((tab !== "draft" && tab !== "preview") || phase.count !== 1) return undefined;
  const [row] = phase.items;
  if (row?.change != null) return { repository: row.change.repo, number: row.change.number };
  if (row?.task != null) return { taskId: row.task };
  return undefined;
}

/** Scope membership and the release remainder to the Mate open in this conversation. */
export function workView(work: AppWorkRead, mateProjectId?: string) {
  const belongs = (row: WorkRow) => mateProjectId === undefined || row.mate === mateProjectId;
  const active = appWorkActiveRows(work);
  const making = active.making.filter(belongs);
  const notStarted = active.notStarted.filter(belongs);
  const phase = (rows: ReadonlyArray<WorkRow>, extra?: WorkActivity): WorkPhase => {
    const report =
      rows.find((row) => row.failed.length > 0) ?? rows.find((row) => row.busy.length > 0);
    const activity = report === undefined ? undefined : workActivity(report);
    return {
      count: rows.length,
      waits: rows.filter((row) => row.ask !== null).length,
      activity: activity?.tone === "failed" ? activity : (extra ?? activity),
      items: rows,
    };
  };
  const carries = work.answer?.release.carries;
  const stageRows = (workReleaseRows(work) ?? []).filter(belongs);
  const releasing = work.answer?.release.inFlight;
  const release =
    releasing != null && (mateProjectId === undefined || stageRows.length > 0)
      ? workReleaseActivity({ tag: releasing, outcome: "releasing" })
      : undefined;
  const draft = phase(making);
  const liveGroups = (work.answer?.phases.live ?? []).flatMap(
    ({ tag, keys }, index): WorkGroup[] => {
      const rows = workNewestFirst(appWorkRows(work, keys).filter(belongs));
      if (index > 0 && rows.length === 0) return [];
      return [
        {
          key: tag,
          label: WORK_GROUP_WORDS.live(tag),
          rows,
          ...(index > 0 ? { fold: "closed" } : {}),
        },
      ];
    },
  );
  return {
    phases: {
      draft: {
        ...draft,
        waits: draft.waits + notStarted.filter((row) => row.ask !== null).length,
      },
      preview: phase(active.checked.filter(belongs)),
      stage: phase(stageRows, release),
      production: phase(liveGroups.flatMap(({ rows }) => rows)),
    },
    liveGroups,
    notStarted,
    otherCarries:
      carries == null || mateProjectId === undefined ? 0 : carries.length - stageRows.length,
  };
}

/** A conversation names a single work that its Mate explicitly reports holding there. */
export function conversationWork(
  read: AppWorkRead,
  mateId: string | undefined,
  threadId: string | undefined,
) {
  if (mateId === undefined || threadId === undefined) return undefined;
  let bound: AppWorkRow | undefined;
  for (const row of read.rows.values()) {
    if (row.mate !== mateId || row.conversationId !== threadId) continue;
    if (bound !== undefined) return undefined;
    bound = row;
  }
  return bound;
}

/** Merged and the release detail list the same offer, in the same order. */
export function workReleaseRows(work: AppWorkRead): ReadonlyArray<WorkRow> | undefined {
  const carries = work.answer?.release.carries;
  return carries == null ? undefined : workNewestFirst(appWorkRows(work, carries));
}

const FLAT_WORK_LIMIT = 12;
const WORK_GROUP_ORDER = ["waits", "checking", "merging", "making", "others"] as const;
type ActiveGroup = (typeof WORK_GROUP_ORDER)[number];

export interface WorkGroup<Row = WorkRow> {
  readonly key: string;
  readonly label: string;
  readonly fold?: "open" | "closed";
  readonly rows: ReadonlyArray<Row>;
  readonly holders?: ReadonlyArray<WorkGroup<Row>>;
}

type WorkGrouping = Pick<
  WorkRow,
  | "ask"
  | "state"
  | "failed"
  | "busy"
  | "holder"
  | "mine"
  | "holderOwnerId"
  | "holderOwner"
  | "acceptedAt"
> & {
  readonly holderName?: string | undefined;
  readonly updatedAt?: string | undefined;
  readonly waitsForOthers?: boolean;
};

export function workGroupKey(row: WorkGrouping): ActiveGroup {
  if (row.ask !== null) return "waits";
  if (row.failed.length > 0) return "others";
  if (row.busy.includes("preview")) return "checking";
  if (row.busy.includes("merging")) return "merging";
  if (row.waitsForOthers === true) return "others";
  if (row.state === "making" && row.holder !== null) return "making";
  return "others";
}

function newest(row: WorkGrouping): string {
  return row.updatedAt ?? row.acceptedAt ?? row.ask?.since ?? "";
}

function workNewestFirst<Row extends WorkGrouping>(rows: ReadonlyArray<Row>): ReadonlyArray<Row> {
  return rows.toSorted((a, b) => newest(b).localeCompare(newest(a)));
}

/** Draw the phase's answers in action order, followed by HQ's queue in its own order. */
export function workGroups<Row extends WorkGrouping>(
  rows: ReadonlyArray<Row>,
  notStarted: ReadonlyArray<Row> = [],
  count = rows.length + notStarted.length,
): ReadonlyArray<WorkGroup<Row>> {
  const grouped = count > FLAT_WORK_LIMIT;
  const queue = notStarted.filter((row) => row.ask === null);
  const waitingQueue = notStarted.filter((row) => row.ask !== null);
  const byGroup = Map.groupBy(workNewestFirst([...rows, ...waitingQueue]), workGroupKey);
  const groups = WORK_GROUP_ORDER.flatMap((key): WorkGroup<Row>[] => {
    const rows = byGroup.get(key);
    if (rows === undefined) return [];
    return [
      {
        key,
        label: WORK_GROUP_WORDS[key],
        rows,
        ...(grouped && key !== "waits" ? { holders: workHolders(rows) } : {}),
      },
    ];
  });
  if (queue.length > 0)
    groups.push({
      key: "queued",
      label: WORK_GROUP_WORDS.queued,
      ...(grouped ? { fold: "closed" } : {}),
      rows: queue,
    });
  return groups;
}

function workHolders<Row extends WorkGrouping>(
  rows: ReadonlyArray<Row>,
): ReadonlyArray<WorkGroup<Row>> {
  const yours: Row[] = [];
  type HolderGroup = Omit<WorkGroup<Row>, "rows"> & { rows: Row[] };
  const people = new Map<string, HolderGroup>();
  const mates = new Map<string, HolderGroup>();
  for (const row of rows) {
    if (row.mine) {
      yours.push(row);
      continue;
    }
    const person = row.holder?.kind === "person" || row.holderOwnerId !== undefined;
    const key =
      row.holderOwnerId === undefined
        ? row.holder === null
          ? "unassigned"
          : `${row.holder.kind}:${row.holder.id}`
        : `person:${row.holderOwnerId}`;
    const label = row.holderOwner ?? row.holderName ?? WORK_GROUP_WORDS.unassigned;
    const holders = person ? people : mates;
    const group = holders.get(key);
    if (group === undefined) holders.set(key, { key, label, fold: "closed", rows: [row] });
    else group.rows.push(row);
  }
  const groups: WorkGroup<Row>[] = [];
  if (yours.length > 0)
    groups.push({ key: "yours", label: WORK_GROUP_WORDS.yours, fold: "open", rows: yours });
  return [...groups, ...people.values(), ...mates.values()];
}

export function workRowWindow<Row>(rows: ReadonlyArray<Row>, expanded: boolean) {
  const more = rows.length - 5 > 2 ? rows.length - 5 : 0;
  return { rows: expanded || more === 0 ? rows : rows.slice(0, 5), more };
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
