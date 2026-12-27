/**
 * What surfaces read of running work: whether a project has a build or a
 * deploy under way — the menu's indicator — and the processes the account holds of one project,
 * with where the organization's running work and the project's history read stand. Both say
 * "not known yet" until the running scope's first baseline; through an outage they keep what was
 * read and say they are catching up.
 *
 * @module data/projections/processes
 */
import { processRunning } from "../../zerops/platformStatus.ts";
import { HISTORY_PAGE, historyScope, runningScope } from "../families/process.ts";
import type { Coverage } from "../model.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import type { StreamState } from "../streamMachine.ts";
import { sameValue } from "./equal.ts";
import { scopeFreshness } from "./freshness.ts";
import type { HistoryRead } from "../../zerops/activity/historyRead.ts";
import type {
  HistoryEvidence,
  ProcessValue,
  ProjectProcesses,
} from "../../zerops/projectProcesses.ts";

export interface ProjectKey {
  readonly orgId: string;
  readonly projectId: string;
}

const keyOf = ({ orgId, projectId }: ProjectKey) => `${orgId}/${projectId}`;

/** How the organization's running work is observed now: live, catching up, or refused. */
const freshness = (read: ProjectionReads, orgId: string) =>
  scopeFreshness(read, runningScope(orgId));

const deployment = Symbol();
const RUNNING = { kind: "running", [deployment]: "running" } as const;
const IDLE = { kind: "idle", [deployment]: "idle" } as const;
const UNKNOWN = { kind: "unknown", [deployment]: "unknown" } as const;

export type RunningWork = (typeof RUNNING | typeof IDLE | typeof UNKNOWN) & {
  readonly live: boolean;
};

export const isBuildOrDeploy = (process: ProcessValue) =>
  process.actionName === "stack.build" || process.actionName === "stack.deploy";

/** Zerops can remove a build or deploy from running work before it reports the outcome. */
export function activeDeployments(read: ProjectionReads, { orgId, projectId }: ProjectKey) {
  const { complete, live } = freshness(read, orgId);
  const services = new Set<string>();
  let building = false;
  for (const id of read.index("running", projectId)) {
    const fact = read.fact("process", id);
    if (fact.kind !== "known" || !isBuildOrDeploy(fact.value)) continue;
    building = true;
    for (const serviceId of fact.value.serviceStackIds) services.add(serviceId);
  }
  // History can already show a service's deploy while the menu awaits the first running list.
  const absent = complete ? IDLE : UNKNOWN;
  return {
    project: { ...(complete && building ? RUNNING : absent), live },
    service: (id: string) => (services.has(id) ? RUNNING : absent),
  };
}

/** The menu's build/deploy indicator for one project: on while a build or deploy of it runs. */
export const runningWork: Projection<ProjectKey, RunningWork> = {
  name: "runningWork",
  keyOf,
  derive: (read, key) => activeDeployments(read, key).project,
  equals: sameValue,
};

/**
 * Where the history read stands. One let go after its baseline committed stays read: its processes
 * stay held (a detail listing is not forgotten on release) and the organization's process updates
 * keep pushing their changes. Said unread, a holder that let it go on what it said (the address
 * watch, once the read says the address is off) would take it back at once, and every answer
 * would bring the next read.
 */
function historyRead(stream: StreamState, coverage: Coverage): HistoryRead {
  switch (stream.phase) {
    case "live":
      return "read";
    case "refused":
      return "failed";
    case "paused":
      return !stream.demanded && stream.fault === null && coverage !== "unknown"
        ? "read"
        : "unread";
    case "idle":
    case "closed":
      return "unread";
    default:
      return "reading";
  }
}

const newestFirst = (left: ProcessValue, right: ProcessValue) =>
  right.created.localeCompare(left.created);

/**
 * What a history that answered can rule out. Zerops lists the newest processes first, so a full
 * page is whole back to its oldest one. A listed process this build cannot read, or that is gone,
 * leaves a gap.
 */
function historyEvidence(
  read: ProjectionReads,
  page: ReturnType<ProjectionReads["members"]>,
  processes: ReadonlyArray<ProcessValue>,
): HistoryEvidence {
  if (page.coverage !== "complete" || page.excluded.length > 0)
    return { processes, wholeSince: null };
  let oldest = Infinity;
  for (const id of page.ids) {
    const fact = read.fact("process", id);
    if (fact.kind !== "known") return { processes, wholeSince: null };
    oldest = Math.min(oldest, Date.parse(fact.value.created));
  }
  return { processes, wholeSince: page.ids.length < HISTORY_PAGE ? -Infinity : oldest };
}

/** The processes the account holds of one project, and how current they are. */
export const projectProcesses: Projection<ProjectKey, ProjectProcesses> = {
  name: "projectProcesses",
  keyOf,
  derive: (read, { orgId, projectId }) => {
    const { complete, ...fresh } = freshness(read, orgId);
    const scope = historyScope(orgId, projectId);
    const page = read.members(scope);
    const history = historyRead(read.stream(scope), page.coverage);
    const valuesOf = (ids: ReadonlySet<string>) =>
      [...ids]
        .flatMap((id) => {
          const fact = read.fact("process", id);
          return fact.kind === "known" ? [fact.value] : [];
        })
        .sort(newestFirst);
    const running = read.index("running", projectId);
    // One whose row still says it runs, though the running scope let it go — its end happened
    // while nobody watched — is no process anyone can follow: it is left out, its end invented by
    // nobody.
    const retained = valuesOf(read.index("project", projectId));
    const held = retained.filter(
      (process) => !processRunning(process.status) || running.has(process.id),
    );
    return {
      retained: complete || retained.length > 0 ? retained : undefined,
      processes: complete || held.length > 0 ? held : undefined,
      running: valuesOf(running),
      ...fresh,
      history,
      historyEvidence: history === "read" ? historyEvidence(read, page, retained) : undefined,
    };
  },
  equals: sameValue,
};

/** Several projects' processes at once: what a surface listing many Mates follows each one by. */
export const projectsProcesses: Projection<
  { readonly orgId: string; readonly projectIds: ReadonlyArray<string> },
  Readonly<Record<string, ProjectProcesses>>
> = {
  name: "projectsProcesses",
  keyOf: ({ orgId, projectIds }) => `${orgId}/${projectIds.join(",")}`,
  derive: (read, { orgId, projectIds }) =>
    Object.fromEntries(
      projectIds.map((projectId) => [
        projectId,
        read.derived(projectProcesses, { orgId, projectId }),
      ]),
    ),
  equals: sameValue,
};
