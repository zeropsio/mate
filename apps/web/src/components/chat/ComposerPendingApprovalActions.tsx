import type {
  ApprovalRequestId,
  ProviderApprovalDecision,
  ProviderApprovalOption,
} from "@t3tools/contracts";
import { memo, useState } from "react";
import { EllipsisIcon } from "lucide-react";
import { cn } from "~/lib/utils";
import { NOT_NOW } from "../ask/ask.logic";
import { CautionMark } from "./ApprovalCautions";
import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";

interface ComposerPendingApprovalActionsProps {
  requestId: ApprovalRequestId;
  isResponding: boolean;
  options?: ReadonlyArray<ProviderApprovalOption> | undefined;
  onRespondToApproval: (
    requestId: ApprovalRequestId,
    decision: ProviderApprovalDecision,
  ) => Promise<unknown>;
}

/** One decision on the ask, as the row sends it. */
type Decision = Parameters<ComposerPendingApprovalActionsProps["onRespondToApproval"]>[1];

/** An ask that names no answers: how far its standing grant reaches is not known, so it claims no end. */
const DEFAULT_APPROVAL_OPTIONS = [
  { decision: "cancel", label: "Cancel" },
  { decision: "decline", label: NOT_NOW },
  { decision: "acceptForSession", label: "Always allow" },
  { decision: "accept", label: "Approve" },
] satisfies ReadonlyArray<ProviderApprovalOption>;

/** The row's decisions in the order it draws them, whatever order the agent offered them in. */
const ROW_DECISIONS: ReadonlyArray<Decision> = [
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
}: ComposerPendingApprovalActionsProps) {
  // The row keeps the decisions a reader weighs: approve, the standing
  // approvals, and decline. Anything else (cancel, provider extras) waits
  // behind the overflow menu.
  const rowOptions = ROW_DECISIONS.flatMap((decision) =>
    options.filter((option) => option.decision === decision),
  );
  const moreOptions = options.filter((option) => !ROW_DECISIONS.includes(option.decision));
  // Which decision this row sent, so its own button says it is on its way while the rest hold.
  const [pressed, setPressed] = useState<Decision | null>(null);
  const working = (decision: Decision) => isResponding && pressed === decision;
  const respond = (decision: Decision) => {
    setPressed(decision);
    void onRespondToApproval(requestId, decision);
  };

  return (
    <>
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
                : "@max-md:flex-1",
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
                : option.decision === "decline"
                  ? NOT_NOW
                  : option.label}
            </span>
          </Button>
        );
      })}
      {moreOptions.length > 0 ? (
        <Menu>
          <MenuTrigger
            disabled={isResponding}
            render={
              <Button
                size="icon-sm"
                variant="ghost"
                className="self-center"
                aria-label="More approval options"
              />
            }
          >
            <EllipsisIcon />
          </MenuTrigger>
          <MenuPopup side="top" align="end">
            {moreOptions.map((option) => (
              <MenuItem
                key={option.decision}
                disabled={isResponding}
                aria-description={option.warning}
                data-approval-decision={option.decision}
                onClick={() => respond(option.decision)}
                variant="ghost"
                className="mb-1 last:mb-0"
              >
                {option.warning ? <CautionMark /> : null}
                <span className="min-w-0 whitespace-normal wrap-break-word">{option.label}</span>
              </MenuItem>
            ))}
          </MenuPopup>
        </Menu>
      ) : null}
    </>
  );
});

/** The pressed decision's word while it is on its way: "Approving…", "Allowing…", "Declining…". */
function workingWord(decision: Decision): string {
  if (decision === "accept") return "Approving…";
  if (decision === "acceptForSession" || decision === "acceptAlways") return "Allowing…";
  return "Declining…";
}
