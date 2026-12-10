import type { ReactNode } from "react";

import { Text } from "../../ui/text";

/**
 * The Board's head under its pill: the team line, then the Board's actions at the line's end. No trail
 * and no title: the pill names the project and the Board, and its project part is the way up.
 */
export function BoardPageHead({
  line,
  actions,
}: {
  /** The team line (`TeamLine`), or the spend over the task sources. */
  readonly line?: ReactNode;
  /** Task sources. */
  readonly actions?: ReactNode;
}) {
  // A head with nothing to say and nothing to press takes no line above the lanes.
  if (line == null && actions == null) return null;
  return (
    <div className="flex min-h-8 min-w-0 items-start gap-3">
      <Text className="min-w-0 flex-1" render={<div />} variant="description">
        {line}
      </Text>
      <div className="flex min-h-8 shrink-0 items-center gap-2">{actions}</div>
    </div>
  );
}
