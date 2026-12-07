import {
  isActiveSubagentStatus,
  type AgentPanelModel,
  type AgentPanelWorkflowGroup,
  type RuntimeSubagent,
} from "@t3tools/client-runtime/state/subagentRuntime";

import type { WorkLogEntry } from "../../session-logic";
import {
  helpersLineOf,
  helpersLineStates,
  helpersLineTone,
  helperTitle,
  type DockHelpersLine,
} from "./conversationDock.logic";

/** What a Helpers press opens: a helper's card, a call's group, or the list at a helper's row. */
export type HelperTarget =
  | { readonly kind: "helper"; readonly id: string }
  | { readonly kind: "group"; readonly id: string }
  | { readonly kind: "list"; readonly rowId: string | null };

export interface HelperGroup {
  readonly id: string;
  readonly at: string;
  readonly count: number;
  /** The call's own helpers: its record counts and names these. */
  readonly helpers: ReadonlyArray<RuntimeSubagent>;
  /** The page's rows: each helper of the call, then the helpers it started, one level deeper. */
  readonly rows: ReadonlyArray<HelperGroupRow>;
  readonly workflow: AgentPanelWorkflowGroup | undefined;
}

export interface HelperGroupRow {
  readonly helper: RuntimeSubagent;
  readonly depth: number;
}

const STATUS_ORDER: ReadonlyArray<RuntimeSubagent["status"]> = [
  "waiting",
  "running",
  "pending",
  "failed",
  "interrupted",
  "cancelled",
  "idle",
  "completed",
];

export function orderHelperRows(helpers: ReadonlyArray<RuntimeSubagent>) {
  return helpers.toSorted(
    (left, right) =>
      STATUS_ORDER.indexOf(left.status) - STATUS_ORDER.indexOf(right.status) ||
      right.firstSeenAt.localeCompare(left.firstSeenAt),
  );
}

export function workflowMembers(workflow: AgentPanelWorkflowGroup): ReadonlyArray<RuntimeSubagent> {
  return [...workflow.phases.flatMap((phase) => phase.members), ...workflow.unphasedMembers];
}

function workflowHelpers(workflow: AgentPanelWorkflowGroup): ReadonlyArray<RuntimeSubagent> {
  const members = workflowMembers(workflow);
  return members.length > 0 ? members : [workflow.workflow];
}

/**
 * The transcript and the page read the same call membership and identity. A
 * helper started by a helper has no call of its own in the transcript: it
 * stands under its parent, in its parent's group.
 */
export function helperGroupsOf(
  model: AgentPanelModel,
  workLog: ReadonlyArray<WorkLogEntry>,
): ReadonlyMap<string, HelperGroup> {
  const roster = new Map(model.directAgents.map((helper) => [helper.id, helper]));
  const direct = new Map(roster);
  const workflows = new Map(model.workflows.map((workflow) => [workflow.workflow.id, workflow]));
  // A helper names its parent by the parent's id or by the call that started it.
  const parentKeys = new Map<string, string>();
  for (const helper of model.directAgents) {
    parentKeys.set(helper.id, helper.id);
    if (helper.toolUseId) parentKeys.set(helper.toolUseId, helper.id);
  }
  const parentOf = (helper: RuntimeSubagent) => {
    const parent = helper.spawnedBy === null ? undefined : parentKeys.get(helper.spawnedBy);
    return parent === helper.id ? undefined : parent;
  };
  const startedBy = new Map<string, RuntimeSubagent[]>();
  for (const helper of model.directAgents) {
    const parent = parentOf(helper);
    if (parent !== undefined) startedBy.set(parent, [...(startedBy.get(parent) ?? []), helper]);
  }
  const placed = new Set<string>();
  const rowsOf = (helpers: ReadonlyArray<RuntimeSubagent>, depth: number): HelperGroupRow[] =>
    helpers.flatMap((helper) => {
      if (placed.has(helper.id)) return [];
      placed.add(helper.id);
      return [
        { helper, depth },
        ...rowsOf(orderHelperRows(startedBy.get(helper.id) ?? []), depth + 1),
      ];
    });

  const calls: Array<Omit<HelperGroup, "rows">> = [];
  for (const entry of workLog) {
    const spawn = entry.agentSpawn;
    if (spawn === undefined) continue;

    const workflow = spawn.workflowId === null ? undefined : workflows.get(spawn.workflowId);
    if (workflow !== undefined) workflows.delete(workflow.workflow.id);
    // A helper's helper is never a call of the Mate's, even where one of its rows reached the
    // transcript without its parent's stamp: it stands under its parent.
    const ids = spawn.agentTaskIds.filter((id) => {
      const helper = roster.get(id);
      return helper === undefined || parentOf(helper) === undefined;
    });
    if (workflow === undefined && ids.length === 0) continue;
    const helpers =
      workflow === undefined
        ? ids.flatMap((id) => {
            const helper = direct.get(id);
            if (helper === undefined) return [];
            direct.delete(id);
            return [helper];
          })
        : workflowHelpers(workflow);
    calls.push({
      id: entry.id,
      at: entry.createdAt,
      count: Math.max(1, ids.filter((id) => id !== spawn.workflowId).length, helpers.length),
      helpers: orderHelperRows(helpers),
      workflow,
    });
  }
  const groups: HelperGroup[] = calls.map((call) => ({
    ...call,
    rows: call.workflow === undefined ? rowsOf(call.helpers, 0) : [],
  }));
  // The roster can keep a helper whose launch is outside the retained transcript: it stands as
  // a group of its own, with the helpers it started. Roots go first so that a helper's helper
  // comes in under its parent; what is left (a cycle of parents) stands on its own.
  const rest = [...direct.values()];
  for (const helper of [...rest.filter((helper) => parentOf(helper) === undefined), ...rest]) {
    if (placed.has(helper.id)) continue;
    groups.push({
      id: `helper:${helper.id}`,
      at: helper.firstSeenAt,
      count: 1,
      helpers: [helper],
      rows: rowsOf([helper], 0),
      workflow: undefined,
    });
  }
  for (const workflow of workflows.values()) {
    const helpers = workflowHelpers(workflow);
    groups.push({
      id: `workflow:${workflow.workflow.id}`,
      at: workflow.workflow.firstSeenAt,
      count: helpers.length,
      helpers: orderHelperRows(helpers),
      rows: [],
      workflow,
    });
  }
  const working = (group: HelperGroup) =>
    groupHelpers(group).some(({ status }) => isActiveSubagentStatus(status));
  groups.sort(
    (left, right) =>
      Number(working(right)) - Number(working(left)) || right.at.localeCompare(left.at),
  );
  return new Map(groups.map((group) => [group.id, group]));
}

/** Every helper the page shows in a group: its rows, or a workflow's members. */
export function groupHelpers(group: HelperGroup): ReadonlyArray<RuntimeSubagent> {
  return group.workflow === undefined ? group.rows.map(({ helper }) => helper) : group.helpers;
}

export interface HelperRecordLine {
  readonly count: number;
  readonly states: ReadonlyArray<string>;
  readonly names: ReadonlyArray<string>;
  readonly tone: "attention" | "failed" | null;
  readonly clock: DockHelpersLine["clock"];
  readonly target: HelperTarget | null;
}

/**
 * A call's record in the transcript. While the tray's line holds all of its
 * helpers it is the count and the names only; after, it reads the tray's rule
 * (`helpersLineOf`) for its words and press, without the tray's "done": a calm
 * record names its helpers and opens its call's group, one helper its card.
 */
export function helperRecordLine(
  group: HelperGroup,
  trayHelperIds: ReadonlyArray<string> | undefined,
  waitingOn: string | null,
): HelperRecordLine {
  const line = helpersLineOf(group.helpers, waitingOn, null);
  if (line === null) {
    return { count: group.count, states: [], names: [], tone: null, clock: null, target: null };
  }
  const byId = new Map(group.helpers.map((helper) => [helper.id, helper]));
  const every = line.helperIds.flatMap((id) => {
    const helper = byId.get(id);
    return helper === undefined ? [] : [helperTitle(helper)];
  });
  const groupTarget: HelperTarget = { kind: "group", id: group.id };
  const held =
    group.helpers.length === group.count &&
    group.helpers.every(({ id }) => trayHelperIds?.includes(id) === true);
  if (held) {
    const only = group.helpers.length === 1 ? group.helpers[0] : undefined;
    return {
      count: group.count,
      states: [],
      names: every,
      tone: null,
      clock: null,
      target: only === undefined ? groupTarget : { kind: "helper", id: only.id },
    };
  }
  const calm = line.waiting + line.failed + line.cutOff === 0;
  return {
    count: group.count,
    states: helpersLineStates({ ...line, count: group.count }),
    names: calm ? every : line.names,
    tone: helpersLineTone(line),
    clock: line.clock,
    target: line.helperId === null ? groupTarget : { kind: "helper", id: line.helperId },
  };
}
