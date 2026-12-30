/**
 * A Stage row's own words: what it builds from, when, and whether it runs its source's head
 * (`stageRowOf` over HQ's `stage`); and its *Update <name>* while HQ offers one. Each Stage is its
 * own Zerops project with its own source and rule (Karel, 2026-12-19).
 */
import { Button } from "~/components/ui/button";
import { StateWord } from "~/components/ui/state-word";
import { cn } from "~/lib/utils";
import type { StageRowFacts } from "~/zerops/stage.logic";

/**
 * `main · every push  On main`, `release · manually  Behind release`; where a service runs another
 * version than HQ last put there (`byHand`), that sentence, as HQ compares only what it deployed.
 */
export function StageFollowSays({
  byHand,
  facts,
}: {
  readonly byHand?: string | undefined;
  readonly facts: StageRowFacts;
}) {
  return (
    <span className="flex min-w-0 items-center gap-x-2" data-zerops-stage-follow="">
      <span
        className={cn(
          "min-w-0 truncate text-muted-foreground",
          byHand !== undefined && "shrink-0 @max-xl/place:hidden",
        )}
      >
        {facts.source} · {facts.rule}
      </span>
      {/* The source and the rule give way; whether it is behind stays whole. */}
      {byHand === undefined ? (
        <StateWord className="shrink-0" tone={facts.behind ? "warning" : "neutral"}>
          {facts.behind ? `Behind ${facts.source}` : `On ${facts.source}`}
        </StateWord>
      ) : (
        <StateWord className="max-sm:whitespace-normal" tone="neutral" wrap="phone">
          {byHand}
        </StateWord>
      )}
    </span>
  );
}

/** *Update <name>* on a Stage behind its source; while it is sent it says so and takes no second. */
export function StageUpdate({
  name,
  onUpdate,
  updating,
}: {
  readonly name: string;
  readonly onUpdate: () => void;
  readonly updating: boolean;
}) {
  return (
    <Button disabled={updating} onClick={onUpdate} size="sm" variant="secondary">
      {updating ? `Updating ${name}…` : `Update ${name}`}
    </Button>
  );
}
