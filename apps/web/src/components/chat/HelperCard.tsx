/**
 * One helper's own work, opened from its row: the task it was given, its run
 * as the Mate's run card draws one — each call a step, the one in flight on
 * its now line beside its clock — and, once it ended, its report whole.
 *
 * A driver that forwards no helper's calls leaves it no steps: its card is
 * its task, what it does now as its driver says it, and its report.
 */
import { InlineFold } from "~/components/ui/opens";
import { oneOrMany } from "@t3tools/shared/listWords";
import { RUN_TRAY_WHOLE } from "./runTray";
import type { OrchestrationThreadActivity, ScopedThreadRef } from "@t3tools/contracts";
import {
  emptyAgentPanelModel,
  formatSubagentTokenCount,
  isActiveSubagentStatus,
  type RuntimeSubagent,
} from "@t3tools/client-runtime/state/subagentRuntime";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { NEEDS_YOU_WORD } from "@t3tools/client-runtime/zerops/phaseWords";
import { subagentName } from "@t3tools/client-runtime/zerops/subagentName";
import { useCallback, useMemo, useState } from "react";

import { cn } from "~/lib/utils";
import { useHourClock } from "~/hooks/useHourClock";
import { formatDayAwareTimestamp } from "~/timestampFormat";
import { useKnownMate } from "~/zerops/useZeropsMates";
import ChatMarkdown from "../ChatMarkdown";
import {
  helperCallsLeftOut,
  helperModelWords,
  helperNowWords,
  helperRecord,
  helperSpan,
} from "./helpers.logic";
import { RunChat } from "./RunChat";
import { StandClock, StandMark, StandWord } from "./SubagentStand";
import { subagentStand } from "./subagentsPage.logic";
import {
  TimelineRowActivityCtx,
  TimelineRowCtx,
  type TimelineRowActivityState,
  type TimelineRowSharedState,
} from "./timelineContext";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Row } from "~/components/ui/row";
import { SectionHeader } from "~/components/ui/section";
import { Text } from "~/components/ui/text";

const NOOP = () => undefined;

function HelperTask({ prompt }: { readonly prompt: string }) {
  const [open, setOpen] = useState(false);
  // Cut short at four lines, as measured: only then does it open onto the rest.
  const [cut, setCut] = useState(false);
  const watch = useCallback((element: HTMLParagraphElement | null) => {
    if (element === null) return;
    const measure = () => setCut(element.scrollHeight > element.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <section className="grid gap-1">
      <SectionHeader level={3} size="panel" title="Its task" />
      <p
        ref={open ? undefined : watch}
        className={cn(
          "whitespace-pre-wrap break-words text-foreground/85 text-line",
          !open && "line-clamp-4",
        )}
      >
        {prompt}
      </p>
      {open || cut ? (
        <InlineFold
          className="justify-self-start"
          open={open}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? "Less" : "All of it"}
        </InlineFold>
      ) : null}
    </section>
  );
}

/** What it ran on and what it cost: kept, but quiet. */
function helperCostWords(helper: RuntimeSubagent): string | null {
  const parts = [
    helperModelWords(helper.model, helper.effort),
    helper.usage ? `${formatSubagentTokenCount(helper.usage.totalTokens)} tokens` : null,
    helper.usage?.toolUses !== undefined
      ? `${helper.usage.toolUses} ${oneOrMany(helper.usage.toolUses, "call", "calls")}`
      : null,
  ].filter((part): part is string => part !== null);
  return parts.length === 0 ? null : parts.join(" · ");
}

export function HelperCard({
  helper,
  activities,
  startedBy,
  threadRef,
  waitingOn,
  onAnswer,
}: {
  readonly helper: RuntimeSubagent;
  readonly activities: ReadonlyArray<OrchestrationThreadActivity>;
  readonly startedBy: string;
  readonly threadRef: ScopedThreadRef;
  readonly waitingOn: string | null;
  readonly onAnswer: (() => void) | undefined;
}) {
  const mate = useKnownMate(threadRef.environmentId);
  const clock = useHourClock();
  const live = isActiveSubagentStatus(helper.status);
  const record = useMemo(() => helperRecord({ helper, activities }), [helper, activities]);
  const threadKey = scopedThreadKey(threadRef);
  const shared = useMemo<TimelineRowSharedState>(
    () => ({
      timestampFormat: "24-hour",
      // Its own run's fold, apart from the Mate's runs.
      routeThreadKey: `${threadKey}#helper:${helper.id}`,
      threadRef,
      markdownCwd: undefined,
      resolvedTheme: "light",
      workspaceRoot: undefined,
      skills: [],
      activeThreadEnvironmentId: threadRef.environmentId,
      onRunShellCommand: undefined,
      onImageExpand: NOOP,
      // It works under the Mate, in the Mate's colour, with no face of its
      // own (`helper`); its row above names it.
      speaker: { name: "Subagent", tint: mate?.tint ?? "slate", shape: mate?.shape, helper: true },
      standUpAsk: null,
      livePauseId: null,
      usagePause: null,
      agentPanelModel: emptyAgentPanelModel(),
      onOpenAgents: NOOP,
      onSteerQueuedMessage: NOOP,
      steerQueuedMessageShortcutLabel: null,
      onRemoveQueuedMessage: NOOP,
      arrivedAfter: null,
      syncing: false,
      onHoldReading: NOOP,
    }),
    [threadKey, threadRef, helper.id, mate?.tint, mate?.shape],
  );
  const activity = useMemo<TimelineRowActivityState>(
    () => ({
      isWorking: live,
      isCompacting: false,
      latestTurnId: null,
      workingStepLabel: null,
    }),
    [live],
  );
  const now = helperNowWords(helper);
  const leftOut = useMemo(() => helperCallsLeftOut(helper, activities), [helper, activities]);
  const report = helper.status === "failed" ? (helper.error ?? helper.result) : helper.result;
  const cost = helperCostWords(helper);
  const stand = subagentStand(helper, waitingOn);
  return (
    <div className="grid min-w-0 gap-6" data-helper-card={helper.id}>
      <header className="grid gap-1">
        <h2
          className="break-words font-semibold text-title outline-none"
          data-helper-title
          tabIndex={-1}
        >
          {subagentName(helper.title, helper.role)}
        </h2>
        <Text variant="note" className="flex items-center gap-1" render={<p />}>
          <StandMark mark={stand.mark} />
          {/* While it waits, the card under this says on whom. */}
          {stand.word !== null && helper.status !== "waiting" ? (
            <>
              <StandWord ink={stand.ink} word={stand.word} />
              <span aria-hidden>·</span>
            </>
          ) : null}
          <span>
            {`Started by ${startedBy} ${formatDayAwareTimestamp(helper.startedAt ?? helper.firstSeenAt, clock, undefined, "within")}`}
          </span>
          {/* Its run's head keeps its time, where it has one. */}
          {record !== null ? null : (
            <>
              <span aria-hidden>·</span>
              <StandClock {...helperSpan(helper)} />
            </>
          )}
        </Text>
        {cost === null ? null : (
          <Text variant="note" render={<p />}>
            {cost}
          </Text>
        )}
      </header>
      {helper.status === "waiting" ? (
        <Card variant="flat" size="rows">
          <Row
            size="md"
            controlStays
            title={
              waitingOn === null ? (
                <Badge dot tone="warning">
                  {NEEDS_YOU_WORD}
                </Badge>
              ) : (
                `Waits on ${waitingOn}`
              )
            }
            line="Its question is in the conversation"
            control={
              waitingOn === null && onAnswer !== undefined ? (
                <Button size="sm" onClick={onAnswer}>
                  Answer
                </Button>
              ) : null
            }
          />
        </Card>
      ) : null}
      {helper.prompt ? <HelperTask prompt={helper.prompt} /> : null}
      {record !== null ? (
        <TimelineRowCtx value={shared}>
          <TimelineRowActivityCtx value={activity}>
            <div className="grid min-w-0 gap-2">
              {leftOut > 0 ? (
                <Text variant="note" render={<p />}>
                  {oneOrMany(
                    leftOut,
                    "1 earlier call not shown",
                    `${leftOut} earlier calls not shown`,
                  )}
                </Text>
              ) : null}
              <div className={cn(RUN_TRAY_WHOLE, "min-w-0")}>
                <RunChat row={record} />
              </div>
            </div>
          </TimelineRowActivityCtx>
        </TimelineRowCtx>
      ) : live && now !== null ? (
        // No steps to draw: what it does now, as its driver says it.
        <p className="text-foreground/80 text-line">{now}</p>
      ) : null}
      {!live && report ? (
        <section className="grid gap-1">
          <SectionHeader
            level={3}
            size="panel"
            title={helper.status === "failed" ? "Why it failed" : "Its report"}
          />
          <ChatMarkdown
            className={helper.status === "failed" ? "text-status-failed-text" : "text-foreground"}
            cwd={undefined}
            text={report}
            threadRef={threadRef}
          />
        </section>
      ) : null}
    </div>
  );
}
