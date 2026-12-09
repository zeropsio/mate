/**
 * The quiet row of open works above the composer (`useOpenWorks`): a token per work, its stop's
 * glyph, `#N` in its stop's ink, its title and where it stands; a press goes to the work's card.
 */
import { Button } from "~/components/ui/button";
import { StopGlyph, stopInk, type StopIndex } from "~/components/ui/stops";
import { cn } from "~/lib/utils";
import { useOpenWorks } from "./useOpenWorks";

const glyphStop = (stop: number): StopIndex => Math.min(4, Math.max(1, stop)) as StopIndex;

export function OpenWorksRow({
  threadRef,
}: {
  readonly threadRef: Parameters<typeof useOpenWorks>[0];
}) {
  const { works, go } = useOpenWorks(threadRef);
  if (works.length === 0) return null;
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden" data-open-works="">
      {works.map((work) => {
        const { repo, number, title, standing } = work;
        const stop = glyphStop(standing.stop);
        const tone = standing.tone === "failed" ? "failed" : "own";
        return (
          <Button
            className="pointer-events-auto min-w-0 shrink"
            data-open-work={number}
            key={`${repo}#${String(number)}`}
            onClick={() => go(work)}
            size="xs"
            variant="ghost-aside"
          >
            <StopGlyph label={standing.stopName} stop={stop} tone={tone} waits={standing.waits} />
            <span className={cn("shrink-0 font-semibold tabular-nums", stopInk(stop, tone))}>
              {`#${String(number)}`}
            </span>
            <span className="min-w-0 truncate text-foreground">{title}</span>
            <span className="hidden min-w-0 shrink-[2] truncate text-muted-foreground sm:inline">
              {`· ${standing.word}`}
            </span>
          </Button>
        );
      })}
    </div>
  );
}
