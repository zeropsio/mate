import {
  appWorkRows,
  changeWorkKey,
  type AppWorkRead,
  type AppWorkRow,
} from "@t3tools/client-runtime/data";
import {
  WORK_STATE_WORDS,
  reviewAddresses,
  workActivityWords,
  workWords,
  type AppAddress,
  type RunVersionOffer,
} from "@t3tools/client-runtime/zerops";

import type { WorkSelection, WorkTab } from "~/rightPanelStore";
import type { RunningMateChat } from "~/zerops/mateActivityAtoms";
import { shortAge } from "./workTime";

export type WorkRow = AppWorkRow & { readonly waits: boolean };

export interface WorkRowLineModel {
  readonly owner?: string | undefined;
  readonly words?: string | undefined;
  readonly time?: string | undefined;
  readonly tone?: "busy" | "failed" | undefined;
}

/** Use the row's attribution and age even while its detail is still loading. */
export function workRowLine(row: AppWorkRow, nowMs?: number): WorkRowLineModel {
  const { holder, holderName, holderOwner, holderIsMine, state, ask, busy, failed } = row;
  let owner = holder === null ? undefined : holderName;
  if (owner !== undefined && holder?.kind === "mate") {
    if (holderIsMine === true) owner = `your ${owner}`;
    else if (holderOwner !== undefined) owner = `${holderOwner}’s ${owner}`;
  }
  const failure = failed[0];
  const activity = busy[0];
  if (failure !== undefined)
    return { owner, words: workActivityWords(failure, true), tone: "failed" };
  if (activity !== undefined) return { owner, words: workActivityWords(activity), tone: "busy" };
  const at = row.updatedAt ?? row.acceptedAt ?? ask?.since;
  return {
    owner,
    words: workWords({ state, ask: ask?.kind }).row,
    time: at === undefined ? undefined : shortAge(at, nowMs),
  };
}
export type RunningWorkChat = RunningMateChat & {
  readonly projectId: string;
  readonly title: string;
};

export function workingChatsWithoutRows(
  running: ReadonlyArray<RunningWorkChat>,
  work: AppWorkRead,
) {
  const active = new Set([
    ...(work.answer?.phases.making ?? []),
    ...(work.answer?.phases.checked ?? []),
  ]);
  return running.filter(
    ({ projectId, ref }) =>
      !work.observations[projectId]?.work.lines.some(
        (line) =>
          line.kind !== "helper" &&
          line.holder?.conversationId === ref.threadId &&
          line.change != null &&
          active.has(changeWorkKey(line.repo, line.change)),
      ),
  );
}

export interface WorkPhase<Row = WorkRow> {
  readonly count: number;
  readonly waits: number;
  readonly runs?: string;
  readonly failed?: string;
  readonly items: ReadonlyArray<Row>;
}

export function workForTabPress(tab: WorkTab, phase: WorkPhase): WorkSelection | undefined {
  if ((tab !== "draft" && tab !== "preview") || phase.count !== 1) return undefined;
  const [row] = phase.items;
  if (row?.change != null) return { repository: row.change.repo, number: row.change.number };
  if (row?.task != null) return { taskId: row.task };
  return undefined;
}

const rank = (row: WorkRow) => (row.waits ? 0 : row.mine ? 1 : 2);

export function workView(work: AppWorkRead, mine: boolean) {
  const hasOthers = [...work.rows.values()].some((row) => row.mine === false);
  const filtered = mine && hasOthers;
  const show = (keys: ReadonlyArray<string> | null | undefined, mine = false) =>
    appWorkRows(work, keys, mine).map((row): WorkRow => ({ ...row, waits: row.ask !== null }));
  const phase = (rows: ReadonlyArray<WorkRow>, sort = false): WorkPhase => {
    const running = rows.find((row) => row.busy.length > 0);
    const failed = rows.find((row) => row.failed.length > 0);
    return {
      count: rows.length,
      waits: rows.filter((row) => row.waits).length,
      ...(running === undefined ? {} : { runs: workActivityWords(running.busy[0]) }),
      ...(failed === undefined ? {} : { failed: workActivityWords(failed.failed[0], true) }),
      items: sort
        ? rows.toSorted(
            (a, b) => rank(a) - rank(b) || (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""),
          )
        : rows,
    };
  };
  return {
    phases: {
      draft: phase(show(work.answer?.phases.making, filtered), true),
      preview: phase(show(work.answer?.phases.checked, filtered), true),
      stage: phase(show(work.answer?.phases.merged)),
      production: phase(show(work.answer?.phases.live, filtered)),
    },
    notStarted: show(work.answer?.notStarted, filtered),
    hasOthers,
    mine: filtered,
  };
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

/** Shape the ordered phase read for the list. The queue sits below the active work. */
export function workGroups(
  rows: ReadonlyArray<WorkRow>,
  notStarted: ReadonlyArray<WorkRow>,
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
      ...(grouped ? { holders: workHolders(remaining) } : {}),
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

function workHolders(rows: ReadonlyArray<WorkRow>): ReadonlyArray<WorkGroup> {
  const yours: WorkRow[] = [];
  type HolderGroup = Omit<WorkGroup, "rows"> & { rows: WorkRow[] };
  const people = new Map<string, HolderGroup>();
  const mates = new Map<string, HolderGroup>();
  for (const row of rows) {
    if (row.mine) {
      yours.push(row);
      continue;
    }
    const person = row.holder?.kind === "person";
    const key =
      row.holderName === undefined ? "unassigned" : `${row.holder?.kind}:${row.holder?.id}`;
    const label = row.holderName ?? "Unassigned";
    const holders = person ? people : mates;
    const group = holders.get(key);
    if (group === undefined) holders.set(key, { key, label, fold: "closed", rows: [row] });
    else group.rows.push(row);
  }
  const groups: WorkGroup[] = [];
  if (yours.length > 0) groups.push({ key: "yours", label: "Yours", fold: "open", rows: yours });
  return [...groups, ...people.values(), ...mates.values()];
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
