/** The conversation's helper calls, and the card of the helper the person opened. */
import { oneOrMany } from "@t3tools/shared/listWords";
import { useAtomValue } from "@effect/atom-react";
import type {
  AgentPanelModel,
  AgentPanelWorkflowGroup,
  EndedAgents,
  RuntimeSubagent,
} from "@t3tools/client-runtime/state/subagentRuntime";
import { formatSubagentTokenCount } from "@t3tools/client-runtime/state/subagentRuntime";
import { isActiveSubagentStatus } from "@t3tools/client-runtime/state/subagentRuntime";
import { NEEDS_YOU_WORD } from "@t3tools/client-runtime/zerops/phaseWords";
import { statusLabel } from "@t3tools/client-runtime/zerops/statusPresentation";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type {
  EnvironmentId,
  OrchestrationThreadActivity,
  ScopedThreadRef,
  ThreadId,
} from "@t3tools/contracts";
import { elapsedWords } from "@t3tools/shared/timeWords";
import { Bot, Check, ChevronDown, ChevronLeft, ChevronRight, X } from "lucide-react";
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { cn } from "~/lib/utils";
import { MateMark } from "~/components/MateMark";
import { MateFace, StepGlyph, type StepGlyphState } from "~/components/zerops/primitives";
import { HelperCard, HelperClock } from "~/components/chat/HelperCard";
import { answeredHelperAsk, answerHelperAsk, useHelperFocus } from "~/components/chat/helperFocus";
import {
  groupHelpers,
  orderHelperRows,
  workflowMembers,
  type HelperGroup,
  type HelperTarget,
} from "~/components/chat/helperGroups.logic";
import { beyondTitle, helperRowLine } from "~/components/chat/helpers.logic";
import { useKnownMate } from "~/zerops/useZeropsMates";
import { orchestrationEnvironment } from "~/state/orchestration";
import { Badge, type BadgeTone } from "~/components/ui/badge";
import { ScrollArea } from "~/components/ui/scroll-area";
import { Button } from "~/components/ui/button";
import { Collapsible, CollapsibleTrigger } from "~/components/ui/collapsible";
import { Row } from "~/components/ui/row";
import { CodeBlock } from "~/components/ui/code-block";
import { EmptyState } from "~/components/ui/empty";
import { Card } from "~/components/ui/card";
import { Text } from "~/components/ui/text";

const STATUS_VISUALS: Record<RuntimeSubagent["status"], { tone: BadgeTone; label: string }> = {
  pending: { tone: "info", label: "Working" },
  running: { tone: "info", label: "Working" },
  waiting: { tone: "warning", label: NEEDS_YOU_WORD },
  // Idle reads as settled (neutral, not sky): a resting Codex child looks done
  // unless resumed — live-test: sky idle dots read as stuck in-progress.
  idle: { tone: "neutral", label: "Idle · resumable" },
  completed: { tone: "success", label: statusLabel("done") },
  failed: { tone: "danger", label: statusLabel("failed") },
  cancelled: { tone: "neutral", label: "Stopped" },
  interrupted: { tone: "neutral", label: "Cut off" },
};

function StatusDot({ status }: { status: RuntimeSubagent["status"] }) {
  const { tone, label } = STATUS_VISUALS[status];
  return <Badge aria-label={label} dot tone={tone} />;
}

function elapsedBetween(startedAt: string, endIso: string | null): string {
  const start = Date.parse(startedAt);
  const end = endIso ? Date.parse(endIso) : Date.now();
  if (Number.isNaN(start) || Number.isNaN(end)) {
    return "";
  }
  return elapsedWords(end - start, { style: "clock", notation: "units" });
}

const STATE_WORDS: Record<RuntimeSubagent["status"], string | null> = {
  pending: "Starting",
  running: null,
  waiting: NEEDS_YOU_WORD,
  idle: "Idle",
  completed: null,
  failed: STATUS_VISUALS.failed.label,
  cancelled: STATUS_VISUALS.cancelled.label,
  interrupted: "Cut off",
};

/** Live, what the helper does now, else its task's first line. Settled, the first line of its report. */
function helperLine(agent: RuntimeSubagent): string | null {
  const line = helperRowLine(agent);
  if (line !== null || !isActiveSubagentStatus(agent.status)) return line;
  return beyondTitle(agent.title, agent.prompt?.split("\n")[0] ?? null);
}

interface MapState {
  readonly onOpen: ((id: string) => void) | null;
  readonly waitingOn: string | null;
}

const MapCtx = createContext<MapState>({ onOpen: null, waitingOn: null });

/** How a subagent stands, as the mark a list's steps wear: at work, finished, its ask waiting, failed. */
const STATE_GLYPHS: Record<keyof typeof STATE_WORDS, StepGlyphState> = {
  pending: "running",
  running: "running",
  waiting: "waits",
  idle: "waiting",
  completed: "done",
  failed: "failed",
  cancelled: "stopped",
  interrupted: "failed",
};

/** A helper's row; a helper another helper started stands one step in under it. */
function HelperRow({ agent, depth = 0 }: { agent: RuntimeSubagent; depth?: number }) {
  const { onOpen, waitingOn } = use(MapCtx);
  const waitsOnOther = agent.status === "waiting" && waitingOn !== null;
  const word = waitsOnOther ? `Waits on ${waitingOn}` : STATE_WORDS[agent.status];
  // Its mark says at a glance which work goes on and which has ended; its word says why it stopped.
  const glyph = waitsOnOther ? "waiting" : STATE_GLYPHS[agent.status];
  const line = helperLine(agent);
  return (
    <li
      className="min-w-0"
      data-helper-row={agent.id}
      style={depth > 0 ? { paddingInlineStart: depth * 20 } : undefined}
    >
      <Row
        size="sm"
        pressable={onOpen !== null}
        render={
          onOpen === null ? undefined : <Button onClick={() => onOpen(agent.id)} variant="bare" />
        }
        lead={<StepGlyph state={glyph} />}
        title={agent.title}
        badges={
          word === null ? null : (
            <Text variant="note" className="shrink-0">
              {word}
            </Text>
          )
        }
        meta={
          <span className="flex items-center gap-2">
            <HelperClock helper={agent} />
            {onOpen === null ? null : <ChevronRight aria-hidden className="size-4" />}
          </span>
        }
        line={line}
      />
    </li>
  );
}

function workflowIsLive(group: AgentPanelWorkflowGroup): boolean {
  const status = group.workflow.status;
  return (
    status !== "completed" &&
    status !== "failed" &&
    status !== "cancelled" &&
    status !== "interrupted"
  );
}

/**
 * Phase rail: the run's shape at a glance. One segment per phase in order,
 * separated by chevrons; each segment shows title + one dot per member.
 * The whole arc (done → live → pending) is visible without scrolling the
 * member list.
 */
function PhaseRail({ group }: { group: AgentPanelWorkflowGroup }) {
  if (group.phases.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-wrap items-center gap-x-1 gap-y-1 px-1.5 pb-1 pt-1.5">
      {group.phases.map((phase, index) => (
        <div key={phase.index} className="flex items-center gap-1">
          {index > 0 ? (
            <ChevronRight aria-hidden className="size-3 text-muted-foreground/40" />
          ) : null}
          <div
            className={cn(
              "flex items-center gap-1 rounded-mark border px-1.5 py-0.5",
              phase.state === "running"
                ? "border-info/40"
                : phase.state === "done"
                  ? "border-success/30"
                  : "border-border/50",
            )}
          >
            <span
              className={cn(
                "font-mono text-3xs",
                phase.state === "running"
                  ? "text-info-foreground"
                  : phase.state === "done"
                    ? "text-success-foreground"
                    : "text-muted-foreground/70",
              )}
            >
              {phase.state === "done" ? "✓ " : ""}
              {phase.title}
            </span>
            <span className="flex items-center gap-0.5">
              {phase.members.length === 0 ? (
                <span className="font-mono text-3xs text-muted-foreground/50">–</span>
              ) : (
                phase.members.map((member) => <StatusDot key={member.id} status={member.status} />)
              )}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Read-only workflow script viewer, fetched through the contained
 * getWorkflowScript RPC (never a raw filesystem read from the client).
 */
function WorkflowScriptView({
  environmentId,
  threadId,
  scriptPath,
  onClose,
}: {
  environmentId: EnvironmentId;
  threadId: ThreadId;
  scriptPath: string;
  onClose: () => void;
}) {
  const result = useAtomValue(
    orchestrationEnvironment.workflowScript({ environmentId, input: { threadId, scriptPath } }),
  );
  return (
    <CodeBlock
      actions={
        <Button size="icon-sm" variant="ghost" onClick={onClose} aria-label="Close script">
          <X aria-hidden />
        </Button>
      }
      className="mx-1.5 mb-1"
      height="md"
      title={scriptPath.split("/").at(-1)}
      tone={result._tag === "Failure" ? "error" : "default"}
    >
      {result._tag === "Success"
        ? `${result.value.contents}${result.value.truncated ? "\n… (truncated)" : ""}`
        : result._tag === "Failure"
          ? "Could not load the script."
          : "Reading the script…"}
    </CodeBlock>
  );
}

/**
 * Collapsible phase section. A phase opens when it becomes active, then keeps
 * that shape as it settles so completion never yanks rows out from under the
 * user. Manual toggles stick until a later activation begins.
 */
function PhaseSection({
  phase,
  defaultOpen = false,
}: {
  phase: AgentPanelWorkflowGroup["phases"][number];
  defaultOpen?: boolean;
}) {
  const [chosen, setOpen] = useState(defaultOpen || phase.state === "running");
  const previousState = useRef(phase.state);

  useEffect(() => {
    if (previousState.current !== "running" && phase.state === "running") {
      setOpen(true);
    }
    previousState.current = phase.state;
  }, [phase.state]);

  return (
    <Collapsible open={chosen} onOpenChange={setOpen}>
      <CollapsibleTrigger
        className={cn(
          "mt-2 flex w-full items-center gap-1.5 rounded-control px-1.5 text-left text-3xs font-medium uppercase tracking-wider hover:bg-item-hover",
          phase.state === "done"
            ? "text-success-foreground"
            : phase.state === "running"
              ? "text-info-foreground"
              : "text-muted-foreground/70",
        )}
      >
        {chosen ? (
          <ChevronDown aria-hidden className="size-3 shrink-0" />
        ) : (
          <ChevronRight aria-hidden className="size-3 shrink-0" />
        )}
        {phase.state === "done" ? <Check aria-hidden className="size-3" /> : null}
        <span>{phase.title}</span>
        <span className="font-normal normal-case text-muted-foreground/70">
          {phase.state === "pending" && phase.members.length === 0
            ? "pending"
            : phase.state === "done"
              ? outcomeCounts(phase).join(" · ")
              : [`${phase.activeCount} active`, ...outcomeCounts(phase)].join(" · ")}
        </span>
        {!chosen && phase.members.length > 0 ? (
          <span className="ml-auto flex items-center gap-0.5">
            {phase.members.map((member) => (
              <StatusDot key={member.id} status={member.status} />
            ))}
          </span>
        ) : null}
      </CollapsibleTrigger>
      {chosen ? (
        <ul className="grid gap-0.5">
          {orderHelperRows(phase.members).map((member) => (
            <HelperRow key={member.id} agent={member} />
          ))}
        </ul>
      ) : null}
    </Collapsible>
  );
}

/** Expanded workflow: phase rail + full phase tree. */
function ExpandedWorkflowSection({
  group,
  environmentId,
  threadId,
  showsScript,
  onCollapse,
}: {
  group: AgentPanelWorkflowGroup;
  environmentId: EnvironmentId | null;
  threadId: ThreadId | null;
  showsScript: boolean;
  onCollapse: () => void;
}) {
  const [scriptOpen, setScriptOpen] = useState(false);
  const members = workflowMembers(group);
  const settled = members.filter(
    (member) =>
      member.status === "completed" ||
      member.status === "failed" ||
      member.status === "cancelled" ||
      member.status === "interrupted",
  ).length;
  const scriptPath = group.workflow.runHandles?.scriptPath;
  const canShowScript =
    showsScript && scriptPath !== undefined && environmentId !== null && threadId !== null;
  return (
    <Card render={<section />} size="rows">
      <div className="flex items-center gap-2 px-1.5 pt-0.5 text-3xs font-medium uppercase tracking-wider text-muted-foreground">
        <StatusDot status={group.workflow.status} />
        <span className="min-w-0 truncate">
          {group.workflow.workflowName ?? group.workflow.title}
        </span>
        {canShowScript ? (
          <Button
            variant="secondary"
            size="xs"
            onClick={() => setScriptOpen((value) => !value)}
            aria-expanded={scriptOpen}
            data-pressed={scriptOpen || undefined}
          >
            <span className="font-mono normal-case">{"{}"} script</span>
          </Button>
        ) : null}
        <span className="ml-auto font-mono normal-case text-muted-foreground/80">
          {settled}/{members.length} settled
        </span>
        <Button size="icon-sm" variant="ghost" onClick={onCollapse} aria-label="Collapse workflow">
          <ChevronDown aria-hidden />
        </Button>
      </div>
      <PhaseRail group={group} />
      {scriptOpen && canShowScript ? (
        <WorkflowScriptView
          environmentId={environmentId}
          threadId={threadId}
          scriptPath={scriptPath}
          onClose={() => setScriptOpen(false)}
        />
      ) : null}
      {group.phases.map((phase) => (
        <PhaseSection key={phase.index} phase={phase} defaultOpen={!workflowIsLive(group)} />
      ))}
      {group.unphasedMembers.length > 0 ||
      (group.phases.length === 0 && group.unphasedMembers.length === 0) ? (
        <ul className="grid gap-0.5">
          {orderHelperRows(group.unphasedMembers).map((member) => (
            <HelperRow key={member.id} agent={member} />
          ))}
          {group.phases.length === 0 && group.unphasedMembers.length === 0 ? (
            <HelperRow agent={group.workflow} />
          ) : null}
        </ul>
      ) : null}
    </Card>
  );
}

/**
 * Collapsed workflow: one summary line. The parent owns expansion so a live
 * workflow keeps its shape when it settles.
 */
function CollapsedWorkflowSection({
  group,
  onExpand,
}: {
  group: AgentPanelWorkflowGroup;
  onExpand: () => void;
}) {
  const members = workflowMembers(group);
  const failed = members.filter((member) => member.status === "failed").length;
  // Coordinator usage may already aggregate members (panel-footer rule):
  // count it only when there are no member rows to sum.
  const totalTokens = members.reduce(
    (sum, member) => sum + (member.usage?.totalTokens ?? 0),
    members.length === 0 ? (group.workflow.usage?.totalTokens ?? 0) : 0,
  );
  const elapsed =
    group.workflow.startedAt && group.workflow.completedAt
      ? elapsedBetween(group.workflow.startedAt, group.workflow.completedAt)
      : null;
  return (
    <section>
      <Row
        size="xs"
        pressable
        render={<button type="button" onClick={onExpand} aria-expanded={false} />}
        lead={<StatusDot status={failed > 0 ? "failed" : group.workflow.status} />}
        title={group.workflow.workflowName ?? group.workflow.title}
        meta={
          <span className="flex items-center gap-1.5 font-mono text-2xs text-muted-foreground/80">
            {failed > 0 ? <span className="text-status-failed-text">{failed} failed</span> : null}
            <span>{members.length} agents</span>
            <span className="tabular-nums">· {formatSubagentTokenCount(totalTokens)} tok</span>
            {elapsed ? <span className="tabular-nums">· {elapsed}</span> : null}
            <ChevronRight aria-hidden className="size-3" />
          </span>
        }
      />
    </section>
  );
}

/** A workflow keeps its phases and script inside its call's group. */
function WorkflowSection({
  group,
  environmentId,
  threadId,
  showsScript,
  focusAt,
}: {
  group: AgentPanelWorkflowGroup;
  environmentId: EnvironmentId | null;
  threadId: ThreadId | null;
  showsScript: boolean;
  focusAt: number | null;
}) {
  const [chosen, setChosen] = useState({
    at: focusAt,
    open: focusAt !== null || workflowIsLive(group),
  });
  if (focusAt !== null && chosen.at !== focusAt) setChosen({ at: focusAt, open: true });
  const open = chosen.open || (focusAt !== null && chosen.at !== focusAt);
  return open ? (
    <ExpandedWorkflowSection
      group={group}
      environmentId={environmentId}
      threadId={threadId}
      showsScript={showsScript}
      onCollapse={() => setChosen({ at: focusAt, open: false })}
    />
  ) : (
    <CollapsedWorkflowSection
      group={group}
      onExpand={() => setChosen({ at: focusAt, open: true })}
    />
  );
}

/**
 * The Mate at the top of its map: its face and name, and how many of its
 * helpers work now and how many are done.
 */
/** What came of the ones that ended: one that failed or was stopped is never "done". */
function outcomeCounts({ settledCount, stoppedCount, failedCount }: EndedAgents): string[] {
  const done = settledCount - stoppedCount - failedCount;
  return [
    done > 0 ? `${done} done` : null,
    failedCount > 0 ? `${failedCount} failed` : null,
    stoppedCount > 0 ? `${stoppedCount} stopped` : null,
  ].filter((part) => part !== null);
}

function MateRoot({
  environmentId,
  model,
}: {
  environmentId: EnvironmentId | null;
  model: AgentPanelModel;
}) {
  const mate = useKnownMate(environmentId ?? ("" as EnvironmentId));
  const counts = [
    model.liveCount > 0 ? `${model.liveCount} working` : null,
    model.idleCount > 0 ? `${model.idleCount} idle` : null,
    ...outcomeCounts(model),
  ].filter((part): part is string => part !== null);
  return (
    <div className="flex items-center gap-2 px-2 text-line">
      {mate === undefined ? (
        <MateMark className="size-4 shrink-0" />
      ) : (
        <MateFace shape={mate.shape} size={16} state="idle" tint={mate.tint} />
      )}
      <span className="font-medium text-foreground">{mate?.name ?? "The Mate"}</span>
      <span className="text-muted-foreground tabular-nums">{counts.join(" · ")}</span>
    </div>
  );
}

const NO_ACTIVITIES: ReadonlyArray<OrchestrationThreadActivity> = [];

export function AgentsPanel({
  model,
  groups,
  activities = NO_ACTIVITIES,
  environmentId = null,
  threadId = null,
  waitingOn = null,
  showsScript = false,
  onAnswer,
}: {
  model: AgentPanelModel;
  groups: ReadonlyMap<string, HelperGroup>;
  /** The thread's activities: each helper's steps are read off them. */
  activities?: ReadonlyArray<OrchestrationThreadActivity>;
  environmentId?: EnvironmentId | null;
  threadId?: ThreadId | null;
  waitingOn?: string | null;
  /** A workflow's script is a file of the container: offered only to whom the file page opens. */
  showsScript?: boolean;
  onAnswer?: (() => void) | undefined;
}) {
  const threadRef: ScopedThreadRef | null =
    environmentId === null || threadId === null ? null : { environmentId, threadId };
  const threadKey = threadRef === null ? null : scopedThreadKey(threadRef);
  const [opened, setOpened] = useState<{ target: HelperTarget; at: number }>(() => ({
    target: { kind: "list", rowId: null },
    at: answeredHelperAsk(),
  }));
  const focus = useHelperFocus(threadKey);
  const asked = focus !== null && focus.at > opened.at ? focus : null;
  const target = asked?.target ?? opened.target;
  const at = asked?.at ?? opened.at;
  const select = useCallback((next: HelperTarget) => setOpened({ target: next, at }), [at]);
  const map = useMemo<MapState>(
    () => ({
      onOpen: threadRef === null ? null : (id) => select({ kind: "helper", id }),
      waitingOn,
    }),
    [select, threadRef, waitingOn],
  );

  const groupOfCard =
    target.kind === "helper"
      ? [...groups.values()].find((group) => groupHelpers(group).some(({ id }) => id === target.id))
      : undefined;
  const helper =
    target.kind === "helper" && groupOfCard !== undefined
      ? groupHelpers(groupOfCard).find(({ id }) => id === target.id)
      : undefined;
  const parent =
    helper?.spawnedBy == null
      ? undefined
      : model.directAgents.find(
          ({ id, toolUseId }) => helper.spawnedBy === id || helper.spawnedBy === toolUseId,
        );
  const helperId = helper?.id;
  // The list at a helper's row stands at the group that holds it.
  const groupId =
    target.kind === "group"
      ? (groups.get(target.id)?.helpers.length ?? 0) > 0
        ? target.id
        : null
      : target.kind === "list" && target.rowId !== null
        ? ([...groups.values()].find((group) =>
            groupHelpers(group).some(({ id }) => id === target.rowId),
          )?.id ?? null)
        : null;
  const bodyRef = useRef<HTMLDivElement>(null);
  const mate = useKnownMate(environmentId ?? ("" as EnvironmentId));

  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (body === null) return;
    if (target.kind === "helper" && helperId === undefined) return;
    if (target.kind === "group" && groupId === null) return;
    if (asked !== null) answerHelperAsk(asked.at);
    if (groupId !== null) {
      const group = body.querySelector<HTMLElement>(`[data-helper-group="${CSS.escape(groupId)}"]`);
      group?.focus({ preventScroll: true });
      group?.scrollIntoView({ block: "start" });
    } else if (target.kind === "helper") {
      const title = body.querySelector<HTMLElement>("[data-helper-title]");
      title?.focus({ preventScroll: true });
      body.scrollIntoView({ block: "start" });
    } else if (asked !== null) {
      body.scrollIntoView({ block: "start" });
    }
  }, [asked, groupId, helperId, target.kind]);

  if (!model.hasAgents) {
    return (
      <div className="flex h-full flex-col">
        <EmptyState mark={<Bot aria-hidden className="size-6 text-muted-foreground" />}>
          No subagents yet. When {mate?.name ?? "this Mate"} starts subagents, each shows here with
          what it does now.
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ScrollArea className="min-h-0 flex-1">
        <div ref={bodyRef} className="grid gap-3 px-4 pt-3.5 pb-6">
          {helper !== undefined && groupOfCard !== undefined && threadRef !== null ? (
            <>
              <Button
                className="justify-self-start"
                size="xs"
                variant="ghost-muted"
                onClick={() => select({ kind: "group", id: groupOfCard.id })}
              >
                <ChevronLeft aria-hidden />
                Subagents
              </Button>
              <HelperCard
                key={helper.id}
                activities={activities}
                helper={helper}
                startedBy={
                  helper.spawnedBy === null
                    ? (mate?.name ?? "the Mate")
                    : (parent?.title ?? "another subagent")
                }
                threadRef={threadRef}
                waitingOn={waitingOn}
                onAnswer={onAnswer}
              />
            </>
          ) : (
            <MapCtx value={map}>
              <MateRoot environmentId={environmentId} model={model} />
              {[...groups.values()].map((group) =>
                group.helpers.length === 0 ? null : (
                  <section
                    key={group.id}
                    tabIndex={-1}
                    aria-label={oneOrMany(group.count, "1 subagent", `${group.count} subagents`)}
                    className="min-w-0 rounded-card focus-visible:outline-ring"
                    data-helper-group={group.id}
                  >
                    {group.workflow === undefined ? (
                      <Card size="rows" render={<ul />}>
                        {group.rows.map((row) => (
                          <HelperRow key={row.helper.id} agent={row.helper} depth={row.depth} />
                        ))}
                      </Card>
                    ) : (
                      <WorkflowSection
                        group={group.workflow}
                        environmentId={environmentId}
                        threadId={threadId}
                        showsScript={showsScript}
                        focusAt={groupId === group.id ? at : null}
                      />
                    )}
                  </section>
                ),
              )}
            </MapCtx>
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
