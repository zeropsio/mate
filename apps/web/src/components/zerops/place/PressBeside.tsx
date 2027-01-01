import type { ReactNode } from "react";

import { Text } from "~/components/ui/text";
import { TooltipWhole } from "~/components/ui/tooltip";

/** A press with what holds it beside it, before the press: it gives way first, whole on hover. */
export function PressBeside({
  why,
  children,
}: {
  /** What holds the press now; nothing where it is offered. */
  readonly why: string | undefined;
  readonly children: ReactNode;
}) {
  if (why === undefined) return children;
  return (
    <span className="flex min-w-0 items-center gap-2">
      <TooltipWhole render={<span className="min-w-0 truncate" />}>
        <Text render={<span />} variant="note">
          {why}
        </Text>
      </TooltipWhole>
      {children}
    </span>
  );
}
