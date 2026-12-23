/**
 * What the Subagents page says, derived once: its two lists, and for each subagent in them its mark,
 * its word, its line, its time and what it spent. The page draws these and reads no subagent itself;
 * an opened subagent says how it stands by the same `subagentStand`.
 */
import {
  type AgentPanelWorkflowGroup,
  isActiveSubagentStatus,
  isTerminalSubagentStatus,
  type RuntimeSubagent,
} from "@t3tools/client-runtime/state/subagentRuntime";
import { NEEDS_YOU_WORD } from "@t3tools/client-runtime/zerops/phaseWords";
import { statusLabel } from "@t3tools/client-runtime/zerops/statusPresentation";
import { subagentName } from "@t3tools/client-runtime/zerops/subagentName";
import { firstLineWords } from "@t3tools/shared/messagePreview";

import type { StepGlyphState } from "~/components/zerops/primitives";
import { type HelperGroup, orderHelperRows, workflowMembers } from "./helperGroups.logic";
import { beyondTitle, helperRowLine, helperSpan } from "./helpers.logic";

/** How a subagent stands: its mark, and its word where the mark does not say it all. */
export interface SubagentStand {
  readonly mark: StepGlyphState;
  readonly word: string | null;
  readonly ink: "failed" | "attention" | null;
}

/** How long it has worked: the moment it started while it works, how long it ran once it ended. */
export interface SubagentSpan {
  readonly since: string | null;
  readonly ranMs: number | null;
}

export interface SubagentRow extends SubagentStand {
  readonly id: string;
  readonly name: string;
  /** What it does now, or what it came to; null where its word says all there is. */
  readonly words: string | null;
  readonly tokens: number;
  readonly span: SubagentSpan;
  /** The subagents it started. */
  readonly under: ReadonlyArray<SubagentRow>;
}

export interface WorkflowPhaseRow {
  readonly index: number;
  readonly title: string;
  readonly mark: StepGlyphState;
  readonly runs: boolean;
  readonly words: string;
  readonly failed: number;
  readonly members: ReadonlyArray<SubagentRow>;
}

export interface WorkflowRow {
  readonly name: string;
  readonly mark: StepGlyphState;
  readonly runs: boolean;
  readonly words: string;
  readonly failed: number;
  readonly tokens: number;
  readonly span: SubagentSpan;
  readonly phases: ReadonlyArray<WorkflowPhaseRow>;
  /** Its subagents in no phase. */
  readonly members: ReadonlyArray<SubagentRow>;
  readonly scriptPath: string | null;
}

/** One subagent the Mate started with what it started in turn, or one workflow. */
export interface SubagentBranch {
  readonly id: string;
  /** The call it came from: a press on the call's record finds its branches by it. */
  readonly groupId: string;
  readonly holds:
    | { readonly kind: "subagent"; readonly row: SubagentRow }
    | { readonly kind: "workflow"; readonly workflow: WorkflowRow };
}

export interface SubagentsPage {
  /** While it or anything it started works: those that wait on the person first, then as started. */
  readonly atWork: { readonly count: number; readonly branches: ReadonlyArray<SubagentBranch> };
  /** The one that ended last first. */
  readonly ended: {
    readonly count: number;
    readonly failed: number;
    readonly branches: ReadonlyArray<SubagentBranch>;
  };
  /** Every subagent the lists show, top to bottom, folded phases included. */
  readonly order: ReadonlyArray<string>;
}

const STANDS: Record<RuntimeSubagent["status"], SubagentStand> = {
  pending: { mark: "running", word: "Starting", ink: null },
  running: { mark: "running", word: null, ink: null },
  waiting: { mark: "waits", word: NEEDS_YOU_WORD, ink: "attention" },
  idle: { mark: "waiting", word: "Idle", ink: null },
  completed: { mark: "done", word: null, ink: null },
  failed: { mark: "failed", word: statusLabel("failed"), ink: "failed" },
  cancelled: { mark: "stopped", word: "Stopped", ink: null },
  interrupted: { mark: "failed", word: "Cut off", ink: null },
};

/** `waitingOn`: who the conversation waits on where it is not the reader. */
export function subagentStand(helper: RuntimeSubagent, waitingOn: string | null): SubagentStand {
  return helper.status === "waiting" && waitingOn !== null
    ? { mark: "waiting", word: `Waits on ${waitingOn}`, ink: null }
    : STANDS[helper.status];
}

/** Live, what it does now, else its task's first line. Ended, the first line of its report. */
function wordsOf(helper: RuntimeSubagent): string | null {
  const line = helperRowLine(helper);
  if (line !== null || !isActiveSubagentStatus(helper.status)) return line;
  return beyondTitle(helper.title, helper.prompt === null ? null : firstLineWords(helper.prompt));
}

const plainWord = (helper: RuntimeSubagent) =>
  isActiveSubagentStatus(helper.status) ? "Working" : statusLabel("done");

const failedIn = (helpers: ReadonlyArray<RuntimeSubagent>) =>
  helpers.filter(({ status }) => status === "failed").length;

const activeIn = (helpers: ReadonlyArray<RuntimeSubagent>) =>
  helpers.filter(({ status }) => isActiveSubagentStatus(status)).length;

type FlatRow = HelperGroup["rows"][number];

function rowOf(
  helper: RuntimeSubagent,
  waitingOn: string | null,
  under: ReadonlyArray<SubagentRow> = [],
): SubagentRow {
  const stand = subagentStand(helper, waitingOn);
  return {
    ...stand,
    id: helper.id,
    name: subagentName(helper.title, helper.role),
    words: wordsOf(helper) ?? (stand.word === null ? plainWord(helper) : null),
    tokens: helper.usage?.totalTokens ?? 0,
    span: helperSpan(helper),
    under,
  };
}

/** Rows listed parent first, each one level under what started it, as trees. */
function treesOf(
  rows: ReadonlyArray<FlatRow>,
  waitingOn: string | null,
  depth: number,
): ReadonlyArray<SubagentRow> {
  return rows.flatMap((row, index) => {
    if (row.depth !== depth) return [];
    const end = rows.findIndex((other, at) => at > index && other.depth <= depth);
    const under = rows.slice(index + 1, end === -1 ? undefined : end);
    return [rowOf(row.helper, waitingOn, treesOf(under, waitingOn, depth + 1))];
  });
}

const PHASE_MARKS: Record<AgentPanelWorkflowGroup["phases"][number]["state"], StepGlyphState> = {
  pending: "waiting",
  running: "running",
  done: "done",
};

function phaseOf(
  phase: AgentPanelWorkflowGroup["phases"][number],
  waitingOn: string | null,
): WorkflowPhaseRow {
  const done = phase.settledCount - phase.stoppedCount - phase.failedCount;
  const counts = [
    ...(phase.activeCount > 0 ? [`${phase.activeCount} at work`] : []),
    ...(done > 0 ? [`${done} done`] : []),
    ...(phase.stoppedCount > 0 ? [`${phase.stoppedCount} stopped`] : []),
  ];
  return {
    index: phase.index,
    title: phase.title,
    mark: PHASE_MARKS[phase.state],
    runs: phase.state === "running",
    words: phase.members.length === 0 ? "Not started" : counts.join(" · "),
    failed: phase.failedCount,
    members: orderHelperRows(phase.members).map((member) => rowOf(member, waitingOn)),
  };
}

function workflowOf(group: AgentPanelWorkflowGroup, waitingOn: string | null): WorkflowRow {
  const { workflow } = group;
  const members = workflowMembers(group);
  const failed = failedIn(members);
  const runs = !isTerminalSubagentStatus(workflow.status);
  return {
    name: workflow.workflowName ?? workflow.title,
    mark: failed > 0 && !runs ? "failed" : STANDS[workflow.status].mark,
    runs,
    words:
      members.length === 0
        ? (wordsOf(workflow) ?? plainWord(workflow))
        : `${members.filter(({ status }) => isTerminalSubagentStatus(status)).length} of ${members.length} ended`,
    failed,
    // Coordinator usage may already aggregate its members': counted only where it has none.
    tokens:
      members.length === 0
        ? (workflow.usage?.totalTokens ?? 0)
        : members.reduce((sum, member) => sum + (member.usage?.totalTokens ?? 0), 0),
    span: helperSpan(workflow),
    phases: group.phases.map((phase) => phaseOf(phase, waitingOn)),
    members: orderHelperRows(group.unphasedMembers).map((member) => rowOf(member, waitingOn)),
    scriptPath: workflow.runHandles?.scriptPath ?? null,
  };
}

/** One branch with the subagents it is weighed by: its root first, then all it holds. */
interface Weighed {
  readonly branch: SubagentBranch;
  readonly root: RuntimeSubagent;
  readonly helpers: ReadonlyArray<RuntimeSubagent>;
}

function branchesOf(group: HelperGroup, waitingOn: string | null): ReadonlyArray<Weighed> {
  if (group.workflow !== undefined) {
    const root = group.workflow.workflow;
    const workflow = workflowOf(group.workflow, waitingOn);
    const branch = {
      id: root.id,
      groupId: group.id,
      holds: { kind: "workflow", workflow },
    } as const;
    return [{ branch, root, helpers: group.helpers }];
  }
  const flat: FlatRow[][] = [];
  for (const row of group.rows) {
    if (row.depth === 0) flat.push([row]);
    else flat.at(-1)?.push(row);
  }
  return flat.map((rows) => {
    const helpers = rows.map(({ helper }) => helper);
    const root = helpers[0]!;
    const row = treesOf(rows, waitingOn, 0)[0]!;
    return {
      branch: { id: root.id, groupId: group.id, holds: { kind: "subagent", row } },
      root,
      helpers,
    };
  });
}

const withUnder = (row: SubagentRow): ReadonlyArray<string> => [
  row.id,
  ...row.under.flatMap(withUnder),
];

const idsOf = ({ holds }: SubagentBranch): ReadonlyArray<string> =>
  holds.kind === "subagent"
    ? withUnder(holds.row)
    : [...holds.workflow.phases.flatMap(({ members }) => members), ...holds.workflow.members].map(
        ({ id }) => id,
      );

export function subagentsPage(
  groups: ReadonlyMap<string, HelperGroup>,
  waitingOn: string | null,
): SubagentsPage {
  const weighed = [...groups.values()].flatMap((group) => branchesOf(group, waitingOn));
  const works = ({ root, helpers }: Weighed) => activeIn([root, ...helpers]) > 0;
  const waits = ({ helpers }: Weighed) => helpers.some(({ status }) => status === "waiting");
  const endedAt = ({ root }: Weighed) => root.completedAt ?? root.updatedAt;
  const atWork = weighed
    .filter(works)
    .toSorted(
      (left, right) =>
        Number(waits(right)) - Number(waits(left)) ||
        left.root.firstSeenAt.localeCompare(right.root.firstSeenAt),
    );
  const ended = weighed
    .filter((one) => !works(one))
    .toSorted((left, right) => endedAt(right).localeCompare(endedAt(left)));
  const endedHelpers = ended.flatMap(({ helpers }) => helpers);
  return {
    atWork: {
      count: activeIn(atWork.flatMap(({ helpers }) => helpers)),
      branches: atWork.map(({ branch }) => branch),
    },
    ended: {
      count: endedHelpers.length,
      failed: failedIn(endedHelpers),
      branches: ended.map(({ branch }) => branch),
    },
    order: [...atWork, ...ended].flatMap(({ branch }) => idsOf(branch)),
  };
}
