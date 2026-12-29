/**
 * A task taken into the Mate that waits its turn behind the work under way, folded to one row:
 * its stop's glyph, its title (a press where it opens the task's brief) and Up next at its end,
 * naming the crew that holds it where one does. Where HQ says why its Mate has not begun it, HQ's
 * word stands there, and the reason under its title while only a person can move it.
 */
import type { CrewOnTask } from "@t3tools/client-runtime/zerops/crew/crews";
import { upNextWork } from "@t3tools/client-runtime/zerops/work/workCard";
import type { Says } from "@t3tools/shared/says";
import { useMemo } from "react";

import { InlineButton } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { StopGlyph } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";

/** Its title, wrapping to as many lines as it needs, a press where it opens the brief. */
function Title({
  title,
  onOpen,
}: {
  readonly title: string;
  readonly onOpen?: (() => void) | undefined;
}) {
  const words = <span className="min-w-0 text-start whitespace-normal">{title}</span>;
  return (
    <Text className="flex min-w-0 items-center gap-2" render={<h3 />} variant="headline">
      {onOpen === undefined ? (
        words
      ) : (
        // The press keeps its width; its column lets a long title shrink or wrap within the row.
        <span className="grid min-w-0 grid-cols-[minmax(0,auto)]">
          <InlineButton className="min-w-0" onClick={onOpen} tone="plain">
            {words}
          </InlineButton>
        </span>
      )}
    </Text>
  );
}

export function UpNextRow({
  title,
  crewOn,
  stands,
  onOpen,
}: {
  readonly title: string;
  /** The Mate's crew that holds it (`crewOnTask`), named at its end; `null`: none does. */
  readonly crewOn: CrewOnTask | null;
  /** HQ's answer to why it has not begun; absent: it is up next. */
  readonly stands?: Says | undefined;
  readonly onOpen?: (() => void) | undefined;
}) {
  const upNext = useMemo(() => upNextWork(title, crewOn, stands), [title, crewOn, stands]);
  return (
    <Card data-work-folded="" variant="flat">
      <div className="grid min-w-0 px-3 py-4 sm:px-4">
        {/* Its glyph in the faces' column, its title on the names' edge, its word on the card's. */}
        <div className="grid min-h-7 min-w-0 grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-x-2">
          <span className="flex h-6 items-center justify-center">
            <StopGlyph label={upNext.stopName} standing="ahead" stop={upNext.stop} />
          </span>
          <div className="min-w-0">
            <Title onOpen={onOpen} title={upNext.title} />
          </div>
          <div className="flex min-h-6 min-w-0 items-center justify-end gap-1.5">
            <Text variant={upNext.reason?.failed === true ? "error" : "remark"}>{upNext.word}</Text>
          </div>
          {upNext.reason === null ? null : (
            <Text className="col-span-2 col-start-2" render={<p />} variant="description">
              {upNext.reason.line}
            </Text>
          )}
        </div>
      </div>
    </Card>
  );
}
