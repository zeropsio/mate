/**
 * A Stage row's own words: what it builds from, when, and whether it runs its source's head
 * (`stageRowOf` over HQ's `stage`); and its *Update <name>* while HQ offers one. Each Stage is its
 * own Zerops project with its own source and rule (Karel, 2026-12-19).
 */
import { Button } from "~/components/ui/button";
import { StateWord } from "~/components/ui/state-word";
import type { StageRowFacts } from "~/zerops/stage.logic";

/** `main · every push  On main`, `release · manually  Behind release`. */
export function StageFollowSays({ facts }: { readonly facts: StageRowFacts }) {
  return (
    <span className="flex min-w-0 items-center gap-x-2" data-zerops-stage-follow="">
      <span className="min-w-0 truncate text-muted-foreground">
        {facts.source} · {facts.rule}
      </span>
      {/* The source and the rule give way; whether it is behind stays whole. */}
      <StateWord className="shrink-0" tone={facts.behind ? "warning" : "neutral"}>
        {facts.behind ? `Behind ${facts.source}` : `On ${facts.source}`}
      </StateWord>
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
