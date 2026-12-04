import {
  appWorkRows,
  changeWorkKey,
  type AppWorkRead,
  type AppWorkRow,
} from "@t3tools/client-runtime/data";
import {
  WORK_GROUP_WORDS,
  releaseFailureOf,
  reviewAddresses,
  waitingHead,
  type AppAddress,
  type RunVersionOffer,
} from "@t3tools/client-runtime/zerops";
import { workCellHeading } from "@t3tools/client-runtime/zerops/phaseWords";
import {
  workStep,
  type WorkStep,
  type WorkStepApp,
  type WorkStepReader,
  type WorkStepRow,
} from "@t3tools/client-runtime/zerops/work/workStep";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { MergedWorkStep, WorkSelection } from "~/rightPanelStore";
import type { ZeropsProjectFlow } from "~/zerops/projectFlows";
import type { PutLiveStanding } from "~/zerops/putLive.logic";
import type { WorkReceipt } from "~/zerops/workReceipts";

import type { WorkActivity } from "./ActivityLine";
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

function rowWorkStep(row: WorkStepRow, app: WorkStepApp = {}) {
  return workStep(row, app, {
    mateName: row.holderName ?? "Its Mate",
    person: () => undefined,
  });
}

/** Use the row's attribution and age even while its detail is still loading. */
export function workRowLine(
  row: WorkStepRow & {
    readonly updatedAt?: string | undefined;
    readonly acceptedAt?: string | undefined;
  },
  {
    detail,
    nowMs,
    app = {},
    step = rowWorkStep({ ...row, acceptedMoment: workMoment(row.acceptedAt, "", nowMs) }, app),
  }: {
    readonly detail?: boolean;
    readonly nowMs?: number | undefined;
    readonly app?: WorkStepApp;
    readonly step?: Pick<WorkStep, "word" | "tone">;
  } = {},
): WorkRowLineModel {
  const { holder, holderName, holderOwner, holderIsMine } = row;
  let owner = holder == null ? undefined : holderName;
  if (owner !== undefined && holder?.kind === "mate") {
    if (holderIsMine === true) owner = `your ${owner}`;
    else if (holderOwner !== undefined) owner = `${holderOwner}’s ${owner}`;
  }
  const at = row.updatedAt ?? row.acceptedAt ?? row.ask?.since;
  const time =
    at === undefined
      ? undefined
      : detail && row.ask?.since === at
        ? workMoment(at ?? undefined, "", nowMs)
        : shortAge(at, nowMs);
  return step.tone === "quiet"
    ? { owner, words: step.word || undefined, time }
    : {
        owner,
        time,
        activity: {
          tone: step.tone,
          words: step.word,
          reason: row.reason,
          failure: step.tone === "failed" ? row.failed?.[0] : undefined,
        },
      };
}

type StatusStep = Pick<WorkStep, "cell" | "word" | "tone" | "waits"> & {
  readonly primary?: Pick<NonNullable<WorkStep["primary"]>, "id" | "label"> | undefined;
};

interface StatusWork {
  readonly kind: "work";
  readonly key: string;
  readonly row: WorkRow;
  readonly step: StatusStep;
}

interface StatusRelease {
  readonly kind: "release";
  readonly key: `fold:${string}`;
  readonly step: StatusStep;
  readonly count: number;
  readonly tag: string | undefined;
  readonly destination: MergedWorkStep;
}

export type WorkStatusRow = StatusWork | StatusRelease;

/** Use HQ's release and environment evidence for both the detail and the composer. */
export function workReleaseFacts(
  flow: ZeropsProjectFlow | undefined,
  answer: AppWorkRead["answer"],
  setup: PutLiveStanding,
  userId: WorkStepReader["userId"],
  person: WorkStepReader["person"],
): Pick<WorkStepApp, "releaseRun" | "gitProductionBranch"> {
  const setupTag = setup.kind === "going" ? answer?.release.tag : undefined;
  const rollout = flow?.environmentInputs.find(({ tier }) => tier === "production")?.release;
  const failure =
    flow === undefined
      ? undefined
      : releaseFailureOf({
          releases: flow.releases,
          environmentInputs: flow.environmentInputs,
          stalled: flow.release.stalled,
        });
  const target = flow?.release.releaseTarget?.target;
  const tag = answer?.release.inFlight ?? setupTag ?? failure?.tag;
  const gitProductionBranch = target?.kind === "git" ? target.branch : undefined;
  if (tag == null) return { gitProductionBranch };

  const recorded = flow?.releases.find((release) => release.tag === tag);
  const actor = rollout?.tag === tag ? (rollout.requestedBy ?? recorded?.by) : recorded?.by;
  const settingUp = setup.kind === "going" && tag === setupTag;
  const deploying = answer?.release.inFlight === tag && target?.kind === "zerops";
  return {
    gitProductionBranch,
    releaseRun: {
      tag,
      actor: actor === undefined ? undefined : person(actor),
      mine: actor !== undefined && actor === userId,
      failure: failure?.tag === tag ? (failure.error ?? "The release stopped.") : undefined,
      first: settingUp || (answer?.live === null && target?.kind === "zerops"),
      step: settingUp
        ? setup.releasing
          ? 2
          : 1
        : deploying
          ? rollout?.tag === tag
            ? 2
            : 1
          : undefined,
    },
  };
}

interface StatusTaskFacts {
  readonly queuedHere: boolean;
  readonly position: number | undefined;
  readonly stranded: boolean;
}

/** Each work's cell decides its place above the chat. HQ's queue keeps its own order. */
export function workView(
  work: AppWorkRead,
  mateProjectId: string,
  options: {
    readonly changes?: ReadonlyArray<HqChange> | undefined;
    readonly taskFacts?: (taskId: string) => StatusTaskFacts;
    readonly reader?: WorkStepReader;
    readonly app?: WorkStepApp;
  } = {},
) {
  const { taskFacts, reader } = options;
  const app: WorkStepApp = options.app ?? work;
  const details = new Map(
    options.changes?.map((change) => [changeWorkKey(change.repo, change.number), change]),
  );
  const queued = new Set(work.answer?.notStarted);
  const folds = new Map<StatusRelease["key"], StatusRelease>();
  const receipts = new Map<string, StatusWork>();
  const queue = new Map<string, StatusWork>();
  const rows: WorkStatusRow[] = [];
  for (const row of workNewestFirst(
    [...work.rows.values()].filter((row) => row.mate === mateProjectId),
  )) {
    const task = row.task === null ? undefined : taskFacts?.(row.task);
    if (row.state === "notStarted" && task?.queuedHere !== true) continue;
    const facts = {
      ...row,
      detail: details.get(row.key),
      taskStanding:
        task === undefined
          ? undefined
          : { ...task, offers: task.stranded ? (["send"] as const) : [] },
    };
    const step = reader === undefined ? rowWorkStep(facts, app) : workStep(facts, app, reader);
    const item: StatusWork = { kind: "work", key: row.key, row, step };
    switch (step.composer) {
      case "none":
        continue;
      case "receipt":
        receipts.set(row.key, item);
        continue;
      case "row":
        if (queued.has(row.key) && !step.waits) queue.set(row.key, item);
        else rows.push(item);
        continue;
      default: {
        const key = step.composer;
        const existing = folds.get(key);
        folds.set(key, {
          kind: "release",
          key,
          step: existing?.step ?? step,
          count: (existing?.count ?? 0) + 1,
          tag: app.answer?.release.inFlight ?? app.answer?.release.tag ?? undefined,
          destination:
            step.cell === "M8" || (step.cell === "M12" && app.releaseRun?.first === true)
              ? "put-live"
              : "release",
        });
      }
    }
  }
  rows.push(...folds.values());
  const byPriority = Map.groupBy(rows, ({ step }) => workPriority(step));
  const ordered = [
    ...(byPriority.get("waits") ?? []),
    ...(byPriority.get("busy") ?? []),
    ...(byPriority.get("rest") ?? []),
    ...Array.from(queued).flatMap((key) => queue.get(key) ?? []),
  ];
  const waiting = new Set(ordered.filter(({ step }) => step.waits).map(({ key }) => key));
  return { rows: ordered, waiting, receipts };
}

function workPriority(step: StatusStep) {
  return step.waits ? "waits" : step.tone === "busy" ? "busy" : "rest";
}

export function workStatusHeading(rows: ReadonlyArray<WorkStatusRow>, mate: string) {
  const heading = waitingHead(
    rows.map((item) => ({
      kind:
        item.kind !== "work" || item.row.change === null
          ? "other"
          : item.step.cell.startsWith("D")
            ? "draft"
            : "change",
      asks: item.step.waits,
      busy: item.step.tone === "busy",
    })),
  );
  return heading.asks ? heading.words : `Your work with ${mate}`;
}

function statusCellGroup({ cell }: StatusStep) {
  switch (cell) {
    case "D2":
    case "D3":
    case "D4":
    case "D5":
      return "ready";
    case "C3":
    case "C5":
      return "checked";
    case "T4":
    case "D1":
    case "D10":
      return "working";
    default:
      return cell;
  }
}

/** Heads share a cell group and the word the reader sees. A batch uses its cell and pinned offers. */
export function workStatusGroups(rows: ReadonlyArray<WorkStatusRow>) {
  const groups = Map.groupBy(rows, (item) =>
    item.kind === "release" || item.step.word === ""
      ? item.key
      : JSON.stringify([statusCellGroup(item.step), item.step.word]),
  );
  return Array.from(groups, ([key, members]) => {
    const first = members[0]!;
    if (members.length < 2) return { kind: "row", row: first } as const;
    const group = statusCellGroup(first.step);
    const action = group === "ready" ? "accept" : group === "checked" ? "merge" : undefined;
    return {
      kind: "group",
      key,
      label: first.step.word,
      rows: members,
      batchRows:
        action === undefined
          ? []
          : members.flatMap((item) => (item.kind === "work" ? [item.row] : [])),
      action,
    } as const;
  });
}

export function workStatusWindow(
  view: Pick<ReturnType<typeof workView>, "rows" | "waiting">,
  narrow: boolean,
  current?: string,
) {
  const limit = narrow ? 2 : 4;
  const visible = new Set(view.rows.filter(({ key }) => key === current));
  if (!narrow) {
    const release = view.rows.find(({ kind }) => kind === "release");
    if (release !== undefined) visible.add(release);
  }
  for (const row of view.rows) {
    if (visible.size === limit) break;
    visible.add(row);
  }
  const rows = view.rows.filter((row) => visible.has(row));
  const hidden = view.rows.filter((row) => !visible.has(row));
  return {
    rows,
    more: hidden.length,
    moreWaiting: hidden.filter((row) => view.waiting.has(row.key)).length,
  };
}

/** A confirmed press leaves a line only once its cell sends it there. */
export function workStatusReceipt(
  view: Pick<ReturnType<typeof workView>, "receipts">,
  receipt: WorkReceipt | undefined,
) {
  if (receipt === undefined) return undefined;
  const row = receipt.kind === "changed" ? view.receipts.get(receipt.key) : undefined;
  return receipt.kind !== "changed" || row !== undefined ? { receipt, row } : undefined;
}

export function workStatusLiveReceipt(
  work: AppWorkRead,
  view: Pick<ReturnType<typeof workView>, "receipts">,
  lastMessageAt: string | undefined,
) {
  const live = work.answer?.live;
  if (
    live?.at == null ||
    lastMessageAt === undefined ||
    !(Date.parse(live.at) > Date.parse(lastMessageAt))
  )
    return undefined;
  const count = [...view.receipts.values()].filter(
    ({ row }) => row.state === "live" && row.liveTag === live.tag,
  ).length;
  return count === 0 ? undefined : { tag: live.tag, at: live.at, count };
}

export function workStatusSelection(row: WorkRow): WorkSelection | undefined {
  if (row.change !== null) return { repository: row.change.repo, number: row.change.number };
  return row.task === null ? undefined : { taskId: row.task };
}

export function nextWaitingWork(view: ReturnType<typeof workView>, current: WorkSelection) {
  const waiting = view.rows.flatMap((item) => {
    if (item.kind !== "work" || !view.waiting.has(item.key)) return [];
    const work = workStatusSelection(item.row);
    return work === undefined ? [] : [{ row: item.row, work }];
  });
  const index = waiting.findIndex(({ row }) =>
    "taskId" in current
      ? row.task === current.taskId
      : row.change?.repo === current.repository && row.change.number === current.number,
  );
  const nextIndex = index + 1 === waiting.length ? 0 : index + 1;
  const next = waiting[nextIndex];
  return next === undefined || nextIndex === index
    ? undefined
    : { work: next.work, position: index + 1, total: waiting.length };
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
const WORK_GROUP_ORDER = ["waits", "checking", "merging", "making", "C8", "C13", "others"] as const;
type ActiveGroup = (typeof WORK_GROUP_ORDER)[number];

export interface WorkGroup<Row = WorkRow> {
  readonly key: string;
  readonly label: string;
  readonly fold?: "open" | "closed";
  readonly rows: ReadonlyArray<Row>;
  readonly holders?: ReadonlyArray<WorkGroup<Row>>;
  readonly note?: string;
}

type WorkGrouping = Pick<WorkRow, "ask" | "state" | "holder" | "mine"> &
  Pick<WorkStepRow, "busy" | "failed" | "change" | "changeEvidence" | "task" | "taskStanding"> & {
    readonly step?: WorkStep;
    readonly holderOwnerId?: string | undefined;
    readonly holderOwner?: string | undefined;
    readonly acceptedAt?: string | undefined;
    readonly holderName?: string | undefined;
    readonly updatedAt?: string | undefined;
    readonly waitsForOthers?: boolean;
  };

export function workGroupKey(row: WorkGrouping): ActiveGroup {
  const step = row.step ?? rowWorkStep(row);
  if (step.cell === "C8" || step.cell === "C13") return step.cell;
  if (step.waits) return "waits";
  if (step.tone === "failed") return "others";
  if (step.cell === "C1" || step.cell === "C2") return "checking";
  if (step.cell === "C11") return "merging";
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
  const queued = Map.groupBy(notStarted, (row) => row.step?.waits ?? rowWorkStep(row).waits);
  const queue = queued.get(false) ?? [];
  const byGroup = Map.groupBy(
    workNewestFirst([...rows, ...(queued.get(true) ?? [])]),
    workGroupKey,
  );
  const groups = WORK_GROUP_ORDER.flatMap((key): WorkGroup<Row>[] => {
    const rows = byGroup.get(key);
    if (rows === undefined) return [];
    return [
      {
        key,
        label: key === "C8" || key === "C13" ? workCellHeading(key) : WORK_GROUP_WORDS[key],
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
