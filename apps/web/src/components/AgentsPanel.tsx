/**
 * The Subagents page: the conversation's calls that started subagents, each a group of rows (a
 * workflow's folds into its phases), and the card of the subagent the person opened.
 */
import { subagentName } from "@t3tools/client-runtime/zerops/subagentName";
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
import { Bot, ChevronLeft, ChevronRight, X } from "lucide-react";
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
import { StepGlyph, type StepGlyphState } from "~/components/zerops/primitives";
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
import { useHourClock } from "~/hooks/useHourClock";
import { orchestrationEnvironment } from "~/state/orchestration";
import { formatDayAwareTimestamp } from "~/timestampFormat";
import { Badge, type BadgeTone } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Row } from "~/components/ui/row";
import { CodeBlock } from "~/components/ui/code-block";
import { Card } from "~/components/ui/card";
import { Text } from "~/components/ui/text";
import {
  PanelEmpty,
  PanelGroup,
  PanelPageBody,
  PanelRowEnd,
  PanelRows,
} from "~/components/sidePanel/PanelPageParts";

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

/**
 * A subagent's row: its state as its mark, its name, what it does now, its time at the end, and
 * the mark of the card it opens; one another subagent started stands one step in under it.
 */
function HelperRow({ agent, depth = 0 }: { agent: RuntimeSubagent; depth?: number }) {
  const { onOpen, waitingOn } = use(MapCtx);
  const waitsOnOther = agent.status === "waiting" && waitingOn !== null;
  const word = waitsOnOther ? `Waits on ${waitingOn}` : STATE_WORDS[agent.status];
  // Its mark says at a glance which work goes on and which has ended; its word says why it stopped.
  const glyph = waitsOnOther ? "waiting" : STATE_GLYPHS[agent.status];
  const line = helperLine(agent);
  return (
    <div
      className="min-w-0"
      data-helper-row={agent.id}
      style={depth > 0 ? { paddingInlineStart: depth * 20 } : undefined}
    >
      <Row
        size="md"
        pressable={onOpen !== null}
        render={
          onOpen === null ? undefined : <Button onClick={() => onOpen(agent.id)} variant="bare" />
        }
        lead={<StepGlyph state={glyph} />}
        title={subagentName(agent.title, agent.role)}
        badges={
          word === null ? null : (
            <Text variant="note" className="shrink-0">
              {word}
            </Text>
          )
        }
        meta={<HelperClock helper={agent} />}
        control={<PanelRowEnd does={onOpen === null ? "none" : "opens"} />}
        controlStays
        line={line}
      />
    </div>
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
    <div className="flex flex-wrap items-center gap-x-1 gap-y-1 px-2.5 py-1.5">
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
      className="mx-2.5 my-1"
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

const PHASE_GLYPHS: Record<AgentPanelWorkflowGroup["phases"][number]["state"], StepGlyphState> = {
  pending: "waiting",
  running: "running",
  done: "done",
};

/**
 * A workflow's phase: a row that unfolds its subagents under it, one step in. A phase opens when
 * it becomes active, then keeps that shape as it settles so completion never yanks rows out from
 * under the user. Manual toggles stick until a later activation begins.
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
    <div className="min-w-0" data-helper-phase={phase.index}>
      <Row
        size="md"
        pressable
        render={<button aria-expanded={chosen} onClick={() => setOpen(!chosen)} type="button" />}
        lead={<StepGlyph state={PHASE_GLYPHS[phase.state]} />}
        title={phase.title}
        line={
          phase.state === "pending" && phase.members.length === 0
            ? "Not started"
            : phase.state === "done"
              ? outcomeCounts(phase).join(" · ")
              : [`${phase.activeCount} active`, ...outcomeCounts(phase)].join(" · ")
        }
        meta={
          !chosen && phase.members.length > 0 ? (
            <span className="flex items-center gap-0.5">
              {phase.members.map((member) => (
                <StatusDot key={member.id} status={member.status} />
              ))}
            </span>
          ) : undefined
        }
        control={<PanelRowEnd does="unfolds" open={chosen} />}
        controlStays
      />
      {chosen
        ? orderHelperRows(phase.members).map((member) => (
            <HelperRow key={member.id} agent={member} depth={1} />
          ))
        : null}
    </div>
  );
}

/**
 * A workflow's group: its name and count over its card, its script at the heading's end where the
 * viewer may open the file. The card's first row says how far it is and folds its phases away;
 * the group keeps its fold when the workflow settles, and opens again when the transcript points
 * at it.
 */
function WorkflowGroup({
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
  const [scriptOpen, setScriptOpen] = useState(false);
  const members = workflowMembers(group);
  const settled = members.filter(
    (member) =>
      member.status === "completed" ||
      member.status === "failed" ||
      member.status === "cancelled" ||
      member.status === "interrupted",
  ).length;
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
  const scriptPath = group.workflow.runHandles?.scriptPath;
  const canShowScript =
    showsScript && scriptPath !== undefined && environmentId !== null && threadId !== null;
  return (
    <PanelGroup
      action={
        canShowScript ? (
          <Button
            aria-expanded={scriptOpen}
            data-pressed={scriptOpen || undefined}
            onClick={() => setScriptOpen((value) => !value)}
            size="xs"
            variant="ghost"
          >
            Script
          </Button>
        ) : undefined
      }
      count={members.length}
      title={group.workflow.workflowName ?? group.workflow.title}
    >
      <Card size="rows" variant="flat">
        <Row
          size="md"
          pressable
          render={
            <button
              aria-expanded={open}
              onClick={() => setChosen({ at: focusAt, open: !open })}
              type="button"
            />
          }
          lead={<StepGlyph state={failed > 0 ? "failed" : STATE_GLYPHS[group.workflow.status]} />}
          title={`${settled} of ${members.length} ended`}
          line={[
            failed > 0 ? `${failed} failed` : null,
            `${formatSubagentTokenCount(totalTokens)} tokens`,
            elapsed,
          ]
            .filter((part) => part !== null && part !== "")
            .join(" · ")}
          control={<PanelRowEnd does="unfolds" open={open} />}
          controlStays
        />
        {scriptOpen && canShowScript ? (
          <WorkflowScriptView
            environmentId={environmentId}
            threadId={threadId}
            scriptPath={scriptPath}
            onClose={() => setScriptOpen(false)}
          />
        ) : null}
        {open ? (
          <>
            <PhaseRail group={group} />
            {group.phases.map((phase) => (
              <PhaseSection key={phase.index} phase={phase} defaultOpen={!workflowIsLive(group)} />
            ))}
            {orderHelperRows(group.unphasedMembers).map((member) => (
              <HelperRow key={member.id} agent={member} />
            ))}
            {group.phases.length === 0 && group.unphasedMembers.length === 0 ? (
              <HelperRow agent={group.workflow} />
            ) : null}
          </>
        ) : null}
      </Card>
    </PanelGroup>
  );
}

/** What came of the ones that ended: one that failed or was stopped is never "done". */
function outcomeCounts({ settledCount, stoppedCount, failedCount }: EndedAgents): string[] {
  const done = settledCount - stoppedCount - failedCount;
  return [
    done > 0 ? `${done} done` : null,
    failedCount > 0 ? `${failedCount} failed` : null,
    stoppedCount > 0 ? `${stoppedCount} stopped` : null,
  ].filter((part) => part !== null);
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
  const clock = useHourClock();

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
  const pageRef = useRef<HTMLDivElement>(null);
  const mate = useKnownMate(environmentId ?? ("" as EnvironmentId));

  useLayoutEffect(() => {
    const page = pageRef.current;
    if (page === null) return;
    if (target.kind === "helper" && helperId === undefined) return;
    if (target.kind === "group" && groupId === null) return;
    if (asked !== null) answerHelperAsk(asked.at);
    // The page's own scroll: an opened card or an ask starts at its top.
    const top = () => page.querySelector("[data-panel-page-body]")?.scrollTo({ top: 0 });
    if (groupId !== null) {
      const group = page.querySelector<HTMLElement>(`[data-helper-group="${CSS.escape(groupId)}"]`);
      group?.focus({ preventScroll: true });
      group?.scrollIntoView({ block: "start" });
    } else if (target.kind === "helper") {
      const title = page.querySelector<HTMLElement>("[data-helper-title]");
      title?.focus({ preventScroll: true });
      top();
    } else if (asked !== null) {
      top();
    }
  }, [asked, groupId, helperId, target.kind]);

  if (!model.hasAgents) {
    return (
      <PanelEmpty mark={<Bot />} title="No subagents yet">
        When {mate?.name ?? "this Mate"} starts subagents, each shows here with what it does now.
      </PanelEmpty>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col" ref={pageRef}>
      <PanelPageBody>
        {helper !== undefined && groupOfCard !== undefined && threadRef !== null ? (
          <div className="flex min-w-0 flex-col gap-2">
            {/* The way back stands first, where the page's words start. */}
            <Button
              className="-ms-2.5 self-start"
              onClick={() => select({ kind: "group", id: groupOfCard.id })}
              size="sm"
              variant="ghost-muted"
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
          </div>
        ) : (
          <MapCtx value={map}>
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
                    <PanelGroup
                      count={group.count}
                      title={`Started ${formatDayAwareTimestamp(group.at, clock, undefined, "within")}`}
                    >
                      <PanelRows>
                        {group.rows.map((row) => (
                          <HelperRow key={row.helper.id} agent={row.helper} depth={row.depth} />
                        ))}
                      </PanelRows>
                    </PanelGroup>
                  ) : (
                    <WorkflowGroup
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
      </PanelPageBody>
    </div>
  );
}
