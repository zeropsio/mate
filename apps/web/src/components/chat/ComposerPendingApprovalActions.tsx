import type {
  ApprovalRequestId,
  ProviderApprovalDecision,
  ProviderApprovalOption,
} from "@t3tools/contracts";
import { memo, useState } from "react";
import { EllipsisIcon, TriangleAlertIcon } from "lucide-react";
import { NOT_NOW } from "../ask/ask.logic";
import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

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

const DEFAULT_APPROVAL_OPTIONS = [
  { decision: "cancel", label: "Cancel" },
  { decision: "decline", label: NOT_NOW },
  { decision: "acceptForSession", label: "Always allow this session" },
  { decision: "accept", label: "Approve" },
] satisfies ReadonlyArray<ProviderApprovalOption>;

export const ComposerPendingApprovalActions = memo(function ComposerPendingApprovalActions({
  requestId,
  isResponding,
  options = DEFAULT_APPROVAL_OPTIONS,
  onRespondToApproval,
}: ComposerPendingApprovalActionsProps) {
  // The row keeps the decisions a reader weighs: approve, the standing
  // approvals, and decline. Anything else (cancel, provider extras) waits
  // behind the overflow menu.
  const rowOptions = options.filter(isRowDecision);
  const moreOptions = options.filter((option) => !isRowDecision(option));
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

        const label = (
          <>
            {option.warning ? <TriangleAlertIcon className="size-3 shrink-0 text-warning" /> : null}
            <span className="max-w-48 whitespace-normal break-words text-center">
              {/* The way out of every ask is said one way, whatever the agent calls it. */}
              {working(option.decision)
                ? workingWord(option.decision)
                : option.decision === "decline"
                  ? NOT_NOW
                  : option.label}
            </span>
          </>
        );
        // Approve is the ask's one primary button; a long label wraps inside it.
        const button = (
          <Button
            key={option.decision}
            size="sm"
            variant={variant}
            className="max-w-full"
            data-approval-decision={option.decision}
            data-approval-action-tone={actionTone}
            disabled={isResponding}
            aria-busy={working(option.decision)}
            aria-description={option.warning}
            onClick={() => respond(option.decision)}
          >
            {label}
          </Button>
        );
        // A provider caution, such as a prompt injection warning on "allow
        // always", rides along as a tooltip so the row stays one line.
        return option.warning ? (
          <Tooltip key={option.decision}>
            <TooltipTrigger render={button} />
            <TooltipPopup variant="rich" side="top">
              {option.warning}
            </TooltipPopup>
          </Tooltip>
        ) : (
          button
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
            {moreOptions.map((option) => {
              const item = (
                <MenuItem
                  key={option.decision}
                  disabled={isResponding}
                  aria-description={option.warning}
                  data-approval-decision={option.decision}
                  onClick={() => respond(option.decision)}
                  variant="ghost"
                  className="mb-1 last:mb-0"
                >
                  {option.warning ? <TriangleAlertIcon className="size-3 text-warning" /> : null}
                  <span className="min-w-0 whitespace-normal wrap-break-word">{option.label}</span>
                </MenuItem>
              );
              return option.warning ? (
                <Tooltip key={option.decision}>
                  <TooltipTrigger render={item} />
                  <TooltipPopup variant="rich" side="top">
                    {option.warning}
                  </TooltipPopup>
                </Tooltip>
              ) : (
                item
              );
            })}
          </MenuPopup>
        </Menu>
      ) : null}
    </>
  );
});

function isRowDecision(option: ProviderApprovalOption): boolean {
  return (
    option.decision === "accept" ||
    option.decision === "acceptForSession" ||
    option.decision === "acceptAlways" ||
    option.decision === "decline"
  );
}

/** The pressed decision's word while it is on its way: "Approving…", "Allowing…", "Declining…". */
function workingWord(decision: Decision): string {
  if (decision === "accept") return "Approving…";
  if (decision === "acceptForSession" || decision === "acceptAlways") return "Allowing…";
  return "Declining…";
}
