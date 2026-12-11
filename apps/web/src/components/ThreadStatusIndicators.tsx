import { useAtomValue } from "@effect/atom-react";
import { mateLimitAtom } from "@t3tools/client-runtime/data";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ThreadLinkedPullRequest } from "@t3tools/contracts";
import { resolveThreadStatus, type ThreadStatus } from "@t3tools/shared/threadStatus";
import { CloudIcon, GitPullRequestIcon, TerminalIcon } from "lucide-react";
import type { AnimationEvent } from "react";
import { useEnvironment, usePrimaryEnvironmentId } from "../state/environments";
import { useThreadRunningTerminalIds } from "../state/terminalSessions";
import { useUiStateStore } from "../uiStateStore";
import { threadStatusPill, type ThreadStatusPill } from "@t3tools/client-runtime/data";
import { THREAD_STATUS_TONE_CLASSES } from "./Sidebar.logic";
import type { SidebarThreadSummary } from "../types";
import { Dot } from "./ui/dot";
import { Tooltip, TooltipPopup, TooltipTrigger, TooltipWhole } from "./ui/tooltip";

export interface TerminalStatusIndicator {
  label: "Terminal process running";
  colorClass: string;
  pulse: boolean;
}

interface LinkedPullRequestIndicator {
  label: string;
  tooltip: string;
  url: string;
}

export function linkedPullRequestIndicator(
  linkedPullRequest: ThreadLinkedPullRequest,
): LinkedPullRequestIndicator {
  return {
    label: `#${linkedPullRequest.number}`,
    tooltip: `PR #${linkedPullRequest.number}`,
    url: linkedPullRequest.url,
  };
}

export function ChangeRequestStatusIcon({ className }: { className?: string }) {
  return <GitPullRequestIcon className={className} />;
}

export function terminalStatusFromRunningIds(
  runningTerminalIds: ReadonlyArray<string>,
): TerminalStatusIndicator | null {
  if (runningTerminalIds.length === 0) {
    return null;
  }
  return {
    label: "Terminal process running",
    colorClass: "text-status-busy-text",
    pulse: true,
  };
}

/** Align newly started pulses with the document clock without a timer or frame loop. */
export function synchronizeTerminalPulse(event: AnimationEvent<SVGSVGElement>) {
  if (event.animationName !== "status-pulse") return;

  for (const animation of event.currentTarget.getAnimations()) {
    if ("animationName" in animation && animation.animationName === "status-pulse") {
      animation.startTime = 0;
    }
  }
}

function ThreadStatusLabel({ status }: { status: ThreadStatusPill }) {
  const tone = THREAD_STATUS_TONE_CLASSES[status.toneId];
  return (
    <TooltipWhole
      render={
        <span
          role="img"
          aria-label={status.label}
          className={`inline-flex items-center gap-1 text-3xs ${tone.textClass}`}
        />
      }
      side="top"
      whole={status.label}
    >
      <Dot pulse={status.pulse} size="sm" tone={tone.dot} />
      <span className="hidden md:inline">{status.label}</span>
    </TooltipWhole>
  );
}

/**
 * Non-interactive leading status icons for a thread row in compact contexts
 * like the command palette. Shows the change request state icon (if present) and the
 * conversation status dot.
 */
export function ThreadRowLeadingStatus({ thread }: { thread: SidebarThreadSummary }) {
  const threadRef = scopeThreadRef(thread.environmentId, thread.id);
  const lastVisitedAt = useUiStateStore(
    (state) => state.threadLastVisitedAtById[scopedThreadKey(threadRef)],
  );
  const linkedPullRequest =
    thread.linkedPullRequest == null ? null : linkedPullRequestIndicator(thread.linkedPullRequest);
  const limit = useAtomValue(
    mateLimitAtom(scopedThreadKey(scopeThreadRef(thread.environmentId, thread.id))),
  );
  const threadStatus = threadStatusPill(
    resolveThreadStatus(
      {
        ...thread,
        ...(lastVisitedAt === undefined ? {} : { lastVisitedAt }),
      },
      limit.kind,
    ),
  );

  if (!linkedPullRequest && !threadStatus) {
    return null;
  }

  return (
    <span className="inline-flex shrink-0 items-center gap-1.5">
      {linkedPullRequest ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <span
                aria-label={linkedPullRequest.tooltip}
                className="inline-flex items-center justify-center text-muted-foreground"
              />
            }
          >
            <ChangeRequestStatusIcon className="size-3" />
          </TooltipTrigger>
          <TooltipPopup side="top">{linkedPullRequest.tooltip}</TooltipPopup>
        </Tooltip>
      ) : null}
      {threadStatus ? <ThreadStatusLabel status={threadStatus} /> : null}
    </span>
  );
}

/**
 * A status resolved without the thread at hand — a chat HQ lists of a Mate this browser holds no
 * socket to — drawn as {@link ThreadRowLeadingStatus} draws its own.
 */
export function ThreadRowResolvedStatus({ status }: { status: ThreadStatus }) {
  const pill = threadStatusPill(status);
  return pill === null ? null : (
    <span className="inline-flex shrink-0 items-center gap-1.5">
      <ThreadStatusLabel status={pill} />
    </span>
  );
}

/**
 * Non-interactive trailing status icons for a thread row in compact contexts
 * like the command palette. Shows a terminal-running indicator and a remote
 * environment indicator.
 */
export function ThreadRowTrailingStatus({ thread }: { thread: SidebarThreadSummary }) {
  const environment = useEnvironment(thread.environmentId);
  // A Mate this browser holds no socket to is not woken for a badge.
  const runningTerminalIds = useThreadRunningTerminalIds({
    environmentId: environment?.connection.phase === "connected" ? thread.environmentId : null,
    threadId: thread.id,
  });
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const isRemoteThread =
    primaryEnvironmentId !== null && thread.environmentId !== primaryEnvironmentId;
  const remoteEnvLabel = environment?.label ?? null;
  const threadEnvironmentLabel = isRemoteThread ? (remoteEnvLabel ?? "Remote") : null;
  const terminalStatus = terminalStatusFromRunningIds(runningTerminalIds);

  if (!terminalStatus && !isRemoteThread) {
    return null;
  }

  return (
    <span className="inline-flex shrink-0 items-center gap-1.5">
      {terminalStatus ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <span
                role="img"
                aria-label={terminalStatus.label}
                className={`inline-flex items-center justify-center ${terminalStatus.colorClass}`}
              />
            }
          >
            <TerminalIcon
              className={`size-3 ${terminalStatus.pulse ? "motion-safe:animate-status-pulse" : ""}`}
              onAnimationStart={synchronizeTerminalPulse}
            />
          </TooltipTrigger>
          <TooltipPopup side="top">{terminalStatus.label}</TooltipPopup>
        </Tooltip>
      ) : null}
      {isRemoteThread ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <span
                aria-label={threadEnvironmentLabel ?? "Remote"}
                className="inline-flex items-center justify-center"
              />
            }
          >
            <CloudIcon className="size-3 text-muted-foreground/60" />
          </TooltipTrigger>
          <TooltipPopup side="top">{threadEnvironmentLabel}</TooltipPopup>
        </Tooltip>
      ) : null}
    </span>
  );
}
