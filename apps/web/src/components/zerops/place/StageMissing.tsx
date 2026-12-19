import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Text } from "~/components/ui/text";

export const STAGE_MISSING_WORDS = {
  name: "No Stage",
  why: "Check the whole release together before it goes live.",
  add: "Add stage",
  adding: "Adding stage…",
} as const;

/**
 * A project with no Stage, said wherever its release would open on Stage: the project page's
 * places, Production's page, Release in the app bar and the release's sheet. A release is
 * previewed on Stage and nowhere else, so this card stands in Stage's seat with what Stage is for
 * and its one way forward, never a stray button beside another row.
 */
export function StageMissing({
  onAdd,
  adding = false,
  blocked = false,
}: {
  /** *Add stage*: the one flow that adds the application's Stage; none where the reader may not. */
  readonly onAdd?: (() => void) | undefined;
  /** A Stage is being added, from its press until HQ holds it. */
  readonly adding?: boolean | undefined;
  /** HQ or this account is setting up an environment of this application. */
  readonly blocked?: boolean | undefined;
}) {
  return (
    <Card data-zerops-stage-missing="" size="sm" variant="slot">
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid min-w-0 flex-1 gap-0.5">
          <Text variant="heading">{STAGE_MISSING_WORDS.name}</Text>
          <Text variant="note">{STAGE_MISSING_WORDS.why}</Text>
        </span>
        {onAdd === undefined ? null : (
          <Button disabled={adding || blocked} onClick={onAdd} size="sm" variant="secondary">
            {adding ? STAGE_MISSING_WORDS.adding : STAGE_MISSING_WORDS.add}
          </Button>
        )}
      </div>
    </Card>
  );
}
