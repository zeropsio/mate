import { NEEDS_YOU_WORD } from "@t3tools/client-runtime/zerops/phaseWords";
import { memo, type ReactNode } from "react";
import type { PendingApproval } from "../../session-logic";

import { AskDock } from "../ask/AskCard";
import { ApprovalCautions } from "./ApprovalCautions";
import { ApprovalDetail } from "./ApprovalDetail";
import { ComposerAskMark } from "./ComposerAsk";
import { Text } from "~/components/ui/text";

interface ComposerPendingApprovalPanelProps {
  approval: PendingApproval;
  pendingCount: number;
  /** Whom the approval waits on, named where it is someone else's agent; the viewer without one. */
  waitingLabel?: string;
  /** The asking Mate's face (`ComposerAskFace`); a plain agent's mark without one. */
  face?: ReactNode;
  /** Its decisions: Approve the one blue button, the rest quiet. */
  actions?: ReactNode;
}

export const ComposerPendingApprovalPanel = memo(function ComposerPendingApprovalPanel({
  approval,
  pendingCount,
  waitingLabel,
  face,
  actions,
}: ComposerPendingApprovalPanelProps) {
  const fallbackLabel =
    approval.requestKind === "mcp-elicitation"
      ? "App access approval"
      : approval.requestKind === "command"
        ? "Command approval"
        : approval.requestKind === "file-read"
          ? "File read approval"
          : approval.requestKind === "permission"
            ? "App permission approval"
            : "File change approval";
  const requestKind =
    approval.requestKind === "mcp-elicitation"
      ? "app-access-approval"
      : approval.requestKind === "command"
        ? "command-approval"
        : approval.requestKind === "file-read"
          ? "file-read-approval"
          : approval.requestKind === "permission"
            ? "app-permission-approval"
            : "file-change-approval";
  const detailAriaLabel =
    approval.requestKind === "mcp-elicitation"
      ? "App access request"
      : approval.requestKind === "command"
        ? "Command"
        : approval.requestKind === "file-read"
          ? "File to read"
          : approval.requestKind === "permission"
            ? "Permission request"
            : "File change";

  // What approving does, a verb and its subject; who asks is the face (or named in the label).
  const asks =
    approval.requestKind === "mcp-elicitation"
      ? approval.appName
        ? "Give access to"
        : "Give access to an app"
      : approval.requestKind === "command"
        ? "Run this command"
        : approval.requestKind === "file-read"
          ? "Read this file"
          : approval.requestKind === "permission"
            ? "Grant a permission"
            : "Change files";

  return (
    <AskDock
      // Someone else's agent: whom it waits on stands where its decisions would.
      actions={waitingLabel === undefined ? actions : <Text variant="remark">{waitingLabel}</Text>}
      face={face ?? <ComposerAskMark />}
      kind="approval"
      label={fallbackLabel}
      title={
        <>
          {/* The face's needs pose says it waits on the viewer; anyone else is named. */}
          {waitingLabel === undefined ? <span className="sr-only">{NEEDS_YOU_WORD}</span> : null}
          <span data-pending-request-kind={requestKind}>{asks}</span>
          {approval.appName ? (
            <>
              {" "}
              <span>{approval.appName}</span>
            </>
          ) : null}
          {pendingCount > 1 ? (
            <span
              className="font-normal text-muted-foreground tabular-nums"
              data-pending-request-progress={`1/${pendingCount}`}
            >
              {` · 1 of ${pendingCount}`}
            </span>
          ) : null}
        </>
      }
    >
      {/* What it would do, the whole width under the sentence: what is approved can be read. */}
      <ApprovalDetail
        text={approval.detail || fallbackLabel}
        label={detailAriaLabel}
        prose={approval.requestKind === "mcp-elicitation"}
      />
      {waitingLabel === undefined ? <ApprovalCautions options={approval.options} /> : null}
    </AskDock>
  );
});
