import {
  appWorkActiveRows,
  appWorkRows,
  type AppWorkRead,
  type AppWorkRow,
} from "@t3tools/client-runtime/data";
import {
  WORK_GROUP_WORDS,
  reviewAddresses,
  workStateWords,
  workWords,
  type AppAddress,
  type RunVersionOffer,
} from "@t3tools/client-runtime/zerops";

import { workActivity, type WorkActivity } from "./ActivityLine";
import { shortAge, workMoment } from "./workTime";

export type WorkRow = AppWorkRow;

export interface WorkRowLineModel {
  readonly owner?: string | undefined;
  readonly words?: string | undefined;
  readonly wordsWrap?: boolean | undefined;
  readonly time?: string | undefined;
  readonly activity?: WorkActivity | undefined;
  readonly note?: string | undefined;
  readonly noteTitle?: string | undefined;
}

type WorkRowLineEvidence = Pick<AppWorkRow, "holder" | "state" | "ask" | "busy" | "failed"> & {
  readonly holderName?: string | undefined;
  readonly holderOwner?: string | undefined;
  readonly holderIsMine?: boolean | undefined;
  readonly updatedAt?: string | undefined;
  readonly acceptedAt?: string | undefined;
  readonly acceptedByName?: string | undefined;
  readonly askedOfName?: string | undefined;
};

function workRowAge(row: WorkRowLineEvidence, nowMs?: number): string | undefined {
  const at = row.updatedAt ?? row.acceptedAt ?? row.ask?.since;
  return at === undefined ? undefined : shortAge(at, nowMs);
}

/** A Checked row and its bar use the same actors and moment. */
export function workRowStanding(row: WorkRowLineEvidence, nowMs?: number, actor?: string | null) {
  const { state, ask, acceptedAt, askedOfName } = row;
  const waitsForMerge = ask?.kind === "merge";
  const time = waitsForMerge
    ? workMoment(acceptedAt ?? ask.since, "", nowMs)
    : workRowAge(row, nowMs);
  return {
    ...workWords({
      state,
      ask: ask?.kind,
      actor: actor ?? row.acceptedByName,
      askedOf: askedOfName,
      at: waitsForMerge || askedOfName !== undefined ? time : undefined,
    }),
    time,
  };
}

/** Use the row's attribution and age even while its detail is still loading. */
export function workRowLine(
  row: WorkRowLineEvidence,
  {
    detail = false,
    nowMs,
    actor,
  }: {
    readonly detail?: boolean;
    readonly nowMs?: number | undefined;
    readonly actor?: string | null | undefined;
  } = {},
): WorkRowLineModel {
  const { holder, holderName, holderOwner, holderIsMine } = row;
  let owner = holder === null ? undefined : holderName;
  if (owner !== undefined && holder?.kind === "mate") {
    if (holderIsMine === true) owner = `your ${owner}`;
    else if (holderOwner !== undefined) owner = `${holderOwner}’s ${owner}`;
  }
  const activity = workActivity(row, nowMs);
  if (activity !== undefined)
    return {
      owner,
      activity,
      time: activity.elapsed === undefined ? workRowAge(row, nowMs) : undefined,
    };
  const words = workRowStanding(row, nowMs, actor);
  return {
    owner,
    words: detail ? (words.detail ?? words.row) : words.row,
    time: words.time,
  };
}
/** What this reader can follow with the Mate named by HQ. */
export function workView(
  work: AppWorkRead,
  mateProjectId: string,
  tasks?: {
    readonly queuedHere: (taskId: string) => boolean;
    readonly stranded?: ((taskId: string) => boolean) | undefined;
  },
) {
  const belongs = (row: WorkRow) => row.mate === mateProjectId;
  const mine = (row: WorkRow) => belongs(row) && row.mine;
  const active = appWorkActiveRows(work);
  const making = active.making.filter(mine);
  const checked = active.checked.filter(mine);
  const notStarted = active.notStarted.filter(
    (row) =>
      mine(row) && (tasks === undefined || (row.task !== null && tasks.queuedHere(row.task))),
  );
  const needsReader = (row: WorkRow) =>
    row.ask !== null || row.failed.some((code) => code !== "release");
  const waitsForReader = (row: WorkRow) =>
    needsReader(row) || (row.task !== null && tasks?.stranded?.(row.task) === true);
  const delivered = Array.from(work.rows.values()).filter(
    (row) => belongs(row) && (row.state === "merged" || row.state === "live") && needsReader(row),
  );
  const waiting: ReadonlySet<string> = new Set(
    [...making, ...checked, ...delivered, ...notStarted]
      .filter(waitsForReader)
      .map(({ key }) => key),
  );
  const groups = Map.groupBy(workNewestFirst([...making, ...checked, ...delivered]), (row) =>
    waiting.has(row.key) ? "waits" : row.busy.length > 0 ? "busy" : "rest",
  );
  const tag = work.releaseAction === "release" ? work.answer?.release.tag : null;
  const carried = tag == null ? 0 : (workReleaseRows(work) ?? []).filter(mine).length;
  const rows: ReadonlyArray<WorkRow> = [
    ...(groups.get("waits") ?? []),
    ...(groups.get("busy") ?? []),
    ...(groups.get("rest") ?? []),
    ...notStarted,
  ];
  return {
    rows,
    making: making.length,
    checked: checked.length,
    notStarted: notStarted.length,
    waiting,
    release: tag == null || carried === 0 ? undefined : { tag, count: carried },
  };
}

const READY_TO_TRY = "Ready to try";
const CHECKED = "Checked";

function statusGroupWord(row: WorkRow): string {
  const word = workStateWords(row.state, row.busy, row.failed);
  if (row.failed.length === 0 && (row.ask?.kind === "accept" || row.ask?.kind === "accept-merge"))
    return READY_TO_TRY;
  return word;
}

/** The expanded list groups like words, in the order the composer presents them. */
export function workStatusGroups(rows: ReadonlyArray<WorkRow>) {
  const groups = Map.groupBy(rows, (row) => statusGroupWord(row) || row);
  return Array.from(groups).map<
    | { readonly kind: "row"; readonly row: WorkRow }
    | {
        readonly kind: "group";
        readonly label: string;
        readonly rows: ReadonlyArray<WorkRow>;
        readonly action: "accept" | "merge" | undefined;
      }
  >(([word, members]) => {
    if (typeof word !== "string" || members.length < 2) return { kind: "row", row: members[0]! };
    const action = word === READY_TO_TRY ? "accept" : word === CHECKED ? "merge" : undefined;
    return { kind: "group", label: word, rows: members, action };
  });
}

export function workStatusWindow(
  view: Pick<ReturnType<typeof workView>, "rows" | "waiting">,
  narrow: boolean,
) {
  const limit = narrow ? 2 : 4;
  const rows = view.rows.slice(0, limit);
  const hidden = view.rows.slice(limit);
  const waiting = hidden.filter((row) => view.waiting.has(row.key)).length;
  const count = hidden.length;
  const prefix = narrow ? `+${count} more` : `Show ${count} more`;
  const more =
    count === 0
      ? undefined
      : waiting === 0
        ? prefix
        : waiting === count
          ? `${prefix} waiting for you`
          : `${prefix} · ${waiting} waiting for you`;
  return { rows, more };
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

/** The release candidate carries the Work keys named by HQ. */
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
  readonly note?: string;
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
