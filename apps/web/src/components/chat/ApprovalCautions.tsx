import { TriangleAlertIcon } from "lucide-react";

import { Text } from "~/components/ui/text";
import { cn } from "~/lib/utils";

/**
 * What an answer reaches beyond this ask, in the coding agent's own words, whole under the same
 * mark its press wears: read before it is pressed. Two answers with a caution each say their name.
 * An ask whose answers carry none draws nothing.
 */
export function ApprovalCautions({
  className = "mt-2",
  options,
}: {
  /** Its room under what it stands under. */
  readonly className?: string;
  readonly options:
    | ReadonlyArray<{
        readonly decision: string;
        readonly label: string;
        readonly warning?: string | undefined;
      }>
    | undefined;
}) {
  const cautions = options?.filter((option) => option.warning !== undefined) ?? [];
  if (cautions.length === 0) return null;
  return (
    <div className={className}>
      {cautions.map((option) => (
        <Text
          className="flex items-start gap-1.5"
          data-approval-caution={option.decision}
          key={option.decision}
          render={<p />}
          variant="remark"
        >
          <CautionMark className="mt-1" />
          <span className="min-w-0 wrap-break-word">
            {cautions.length > 1 ? `${option.label}: ` : null}
            {option.warning}
          </span>
        </Text>
      ))}
    </div>
  );
}

/** The mark an answer with a caution wears on its press, and its line wears before its words. */
export function CautionMark({ className }: { readonly className?: string }) {
  return (
    <TriangleAlertIcon
      aria-hidden="true"
      className={cn("size-3 shrink-0 text-warning", className)}
    />
  );
}
