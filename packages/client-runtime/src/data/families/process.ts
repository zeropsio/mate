/**
 * Zerops processes, observed as running work: the running membership paired with the
 * status-unfiltered updates. The running-filtered update stream never sends a process's end
 * (`klient/probe-org3`), so an indicator fed by it would never go out. Leaving the running scope is
 * a process no longer running, nothing about its outcome.
 *
 * @module data/families/process
 */
import {
  processEnded,
  processRunning,
  type ProcessStatusWord,
} from "../../zerops/platformStatus.ts";
import { readActivityProcess } from "../../zerops/activity/dto.ts";
import type { ProcessValue } from "../../zerops/projectProcesses.ts";
import type { ScopeKey } from "../model.ts";
import type { Row } from "../reducer.ts";
import type { ProjectionReads } from "../store.ts";
import { scopeOf, type DetailListing, type FamilySpec } from "./spec.ts";

declare module "../model.ts" {
  interface FamilyValues {
    readonly process: ProcessValue;
  }
}

const HISTORY = "history";
const FOLLOWED = "followed";
/** How many of a project's newest processes its history read asks Zerops for. */
export const HISTORY_PAGE = 100;

/** The statuses the running registration admits (`registration-formats.jsonl`). */
const RUNNING_PROCESS_STATUSES = [
  "PENDING",
  "RUNNING",
  "ROLLBACKING",
  "CANCELING",
] as const satisfies ReadonlyArray<ProcessStatusWord>;

/** The row's `_version`, the platform's ordering of its observations; `null` where it has none. */
const versionOf = (raw: unknown): number | null =>
  typeof raw === "object" && raw !== null && "_version" in raw && typeof raw._version === "number"
    ? raw._version
    : null;

const organization = (orgId: string) => ({ name: "clientId", operator: "eq", value: orgId });
const notBalancer = { name: "executorTag", operator: "ne", value: "L7_MASTER" };

/** One process by its id, whatever the lists say of it. */
const byId: NonNullable<DetailListing["zerops"]> = {
  path: ({ ownerId }) => `/process/${encodeURIComponent(ownerId ?? "")}`,
  items: (answer) =>
    typeof answer === "object" && answer !== null && "id" in answer ? [answer] : undefined,
};

export const processFamily: FamilySpec<"process"> = {
  family: "process",
  authority: "zerops",
  scope: { source: "zerops", suffix: "running", leaving: "removed", demand: "navigation" },
  indexes: [
    /**
     * Running ids by project: a process runs while its newest row is not terminal and its running
     * scope has not let it go. A terminal row clears it; leaving the scope clears it inventing no
     * end.
     */
    {
      name: "running",
      keyOf: (value, listed) =>
        processRunning(value.status) && listed !== "removed" ? value.projectId : null,
    },
    /** Every process this account holds, by project: running, ended, or read in a history. */
    { name: "project", keyOf: (value) => value.projectId },
    /**
     * Every process the organization's running work showed, by project: one running now, or one
     * its running scope listed, whatever ended it since and whichever read brought that end.
     */
    {
      name: "seenRunning",
      keyOf: (value, listed) =>
        listed !== undefined || processRunning(value.status) ? value.projectId : null,
    },
  ],
  zerops: {
    entity: "process",
    goneForGood: true,
    membership: ({ orgId }) => [
      organization(orgId),
      { name: "status", operator: "in", value: RUNNING_PROCESS_STATUSES },
      notBalancer,
    ],
    updates: ({ orgId }) => [organization(orgId), notBalancer],
    updatesNewest: 200,
    decode: (raw) => {
      const value = readActivityProcess(raw);
      return value === undefined ? null : { id: value.id, value, version: versionOf(raw) };
    },
  },
  // A word this build does not know is no end: its row stays until a known word ends it.
  ended: (value) => processEnded(value.status),
  deletedMembers: (value) =>
    value.actionName === "stack.delete" && value.status === "FINISHED"
      ? { family: "service", ids: value.serviceStackIds }
      : undefined,
  details: [
    {
      suffix: HISTORY,
      // A process falls out of the newest hundred by age, which says nothing of its end.
      leaving: "removed",
      zerops: {
        path: ({ ownerId }) =>
          `/project/${encodeURIComponent(ownerId ?? "")}/process?limit=${HISTORY_PAGE}`,
        items: (answer) =>
          typeof answer === "object" &&
          answer !== null &&
          "list" in answer &&
          Array.isArray(answer.list)
            ? answer.list
            : undefined,
      },
    },
    {
      // An accepted import keeps its own identity after it leaves the newest project history.
      suffix: "process",
      leaving: "absent-unverified",
      member: true,
      zerops: byId,
    },
    {
      // A process this tab started, read until its end (`OperationKind.followsProcess`).
      suffix: FOLLOWED,
      leaving: "absent-unverified",
      member: true,
      // Zerops ends a build itself after an hour.
      follow: {
        boundMs: 60 * 60_000,
        overdue: "Zerops has not said within an hour how it ended.",
      },
      zerops: byId,
    },
  ],
};

export const runningScope = (orgId: string) => scopeOf(processFamily, orgId);

/** One project's newest hundred processes, observed while a screen demands them. */
export const historyScope = (orgId: string, projectId: string): ScopeKey =>
  `zerops:${orgId}:${HISTORY}:${projectId}`;

/** One process read by its id, followed to its end while demanded. */
export const processScope = (orgId: string, processId: string): ScopeKey =>
  `zerops:${orgId}:${FOLLOWED}:${processId}`;

/** The demand that follows one process to its end. */
export const followingProcess = (processId: string) =>
  ({ family: "process", listing: FOLLOWED, ownerId: processId }) as const;

/**
 * Whether a pushed row is the end of one of the project's processes, not held as ended before:
 * every write to a project's variables is a process, its Mate's and other people's too, and a
 * deploy brings its own.
 */
export function projectProcessEnded(
  projectId: string | null,
  row: Row,
  previous: ProjectionReads,
): boolean {
  if (row.family !== "process" || row.value.projectId !== projectId) return false;
  if (!processEnded(row.value.status)) return false;
  const held = previous.fact("process", row.id);
  return held.kind !== "known" || !processEnded(held.value.status);
}
