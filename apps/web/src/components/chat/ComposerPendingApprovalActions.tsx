import type {
  ApprovalRequestId,
  ProviderApprovalDecision,
  ProviderApprovalOption,
} from "@t3tools/contracts";
import { memo, useState } from "react";
import { cn } from "~/lib/utils";
import { NOT_NOW } from "../ask/ask.logic";
import { CautionMark } from "./ApprovalCautions";
import { StopIcon } from "../Icons";
import { Button } from "../ui/button";

interface ComposerPendingApprovalActionsProps {
  requestId: ApprovalRequestId;
  isResponding: boolean;
  options?: ReadonlyArray<ProviderApprovalOption> | undefined;
  onRespondToApproval: (
    requestId: ApprovalRequestId,
    decision: ProviderApprovalDecision,
  ) => Promise<unknown>;
  /** Stops the turn that asks; the composer's own Stop is away while an approval waits. */
  onStop?: (() => void) | undefined;
}

/** One decision on the ask, as the row sends it. */
type Decision = Parameters<ComposerPendingApprovalActionsProps["onRespondToApproval"]>[1];

/** An ask that names no answers: how far its standing grant reaches is not known, so it claims no end. */
const DEFAULT_APPROVAL_OPTIONS = [
  { decision: "decline", label: NOT_NOW },
  { decision: "acceptForSession", label: "Always allow" },
  { decision: "accept", label: "Approve" },
] satisfies ReadonlyArray<ProviderApprovalOption>;

/**
 * The row's decisions in the order it draws them, whatever order the agent offered them in. An
 * agent's cancel is its Not now where it offers no other.
 */
const ROW_DECISIONS: ReadonlyArray<Decision> = [
  "cancel",
  "decline",
  "acceptForSession",
  "acceptAlways",
  "accept",
];

export const ComposerPendingApprovalActions = memo(function ComposerPendingApprovalActions({
  requestId,
  isResponding,
  options = DEFAULT_APPROVAL_OPTIONS,
  onRespondToApproval,
  onStop,
}: ComposerPendingApprovalActionsProps) {
  const declines = options.some((option) => option.decision === "decline");
  const rowOptions = ROW_DECISIONS.flatMap((decision) =>
    decision === "cancel" && declines
      ? []
      : options.filter((option) => option.decision === decision),
  );
  // Which decision this row sent, so its own button says it is on its way while the rest hold.
  const [pressed, setPressed] = useState<Decision | null>(null);
  const working = (decision: Decision) => isResponding && pressed === decision;
  const respond = (decision: Decision) => {
    setPressed(decision);
    void onRespondToApproval(requestId, decision);
  };

  return (
    <>
      {onStop === undefined ? null : (
        <Button
          className="@max-md:order-last @max-md:flex-auto"
          disabled={isResponding}
          onClick={onStop}
          size="sm"
          variant="ghost"
        >
          <StopIcon />
          Stop
        </Button>
      )}
      {rowOptions.map((option) => {
        const actionTone =
          option.decision === "accept"
            ? "primary"
            : option.decision === "acceptForSession" || option.decision === "acceptAlways"
              ? "secondary"
              : "quiet";
        const variant =
          actionTone === "primary" ? "primary" : actionTone === "secondary" ? "secondary" : "ghost";

        // Approve is the ask's one primary button; a long label wraps inside it. What a standing
        // approval reaches is said over the presses under the same mark (`ApprovalCautions`).
        return (
          <Button
            key={option.decision}
            size="sm"
            variant={variant}
            // On a phone Approve takes the first row whole, the rest share the next.
            className={cn(
              "max-w-full",
              actionTone === "primary"
                ? "@max-md:order-first @max-md:basis-full"
                : "@max-md:flex-auto",
            )}
            data-approval-decision={option.decision}
            data-approval-action-tone={actionTone}
            disabled={isResponding}
            aria-busy={working(option.decision)}
            aria-description={option.warning}
            onClick={() => respond(option.decision)}
          >
            {option.warning ? <CautionMark /> : null}
            <span className="max-w-48 whitespace-normal break-words text-center">
              {/* The way out of every ask is said one way, whatever the agent calls it. */}
              {working(option.decision)
                ? workingWord(option.decision)
                : option.decision === "decline" || option.decision === "cancel"
                  ? NOT_NOW
                  : option.label}
            </span>
          </Button>
        );
      })}
    </>
  );
});

/** The pressed decision's word while it is on its way: "Approving…", "Allowing…", "Declining…". */
function workingWord(decision: Decision): string {
  if (decision === "accept") return "Approving…";
  if (decision === "acceptForSession" || decision === "acceptAlways") return "Allowing…";
  return "Declining…";
}
