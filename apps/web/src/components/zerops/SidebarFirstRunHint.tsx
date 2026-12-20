import { cn } from "~/lib/utils";

import { Card } from "../ui/card";
import { Dot } from "../ui/dot";
import { Separator } from "../ui/separator";
import { Text } from "../ui/text";

/** What each project holds, in the order its work walks them: its Mates' Drafts, Stage, Production. */
const HOLDS = ["Mate", "Stage", "Production"] as const;

/**
 * The menu at an account's first run (`useAccountFirstRun`): nothing to list yet, said where the
 * first project will stand, as a place to fill (`Card variant="slot"`) holding the shape every
 * project takes, each part a hollow dot (nothing there yet) on its line. Words and marks, never grey
 * bars: rows in grey read as rows still loading. The press that fills it is the page's own.
 */
export function SidebarFirstRunHint() {
  return (
    <Card className="mt-1 gap-2.5" data-zerops-surface="sidebar-first-run" size="sm" variant="slot">
      <Text render={<p />} variant="heading">
        Your projects stand here
      </Text>
      <ol aria-label="Each project holds" className="flex min-w-0 items-center gap-1.5">
        {HOLDS.map((part, index) => (
          <li
            className={cn("flex min-w-0 items-center gap-1.5", index === 0 ? "shrink-0" : "flex-1")}
            key={part}
          >
            {index === 0 ? null : <Separator className="min-w-2 flex-1" />}
            <Dot hollow size="sm" tone="neutral" />
            <Text variant="meta">{part}</Text>
          </li>
        ))}
      </ol>
    </Card>
  );
}
