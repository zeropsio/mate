/**
 * A Stage row's own words on the project page (`stageRowOf` over HQ's `stage`): that it is behind
 * what it builds from, and its *Update* while HQ offers one. Each Stage is its own Zerops project
 * with its own source and rule (Karel, 2026-12-19); which, is its page's to say.
 */
import { Button } from "~/components/ui/button";

/** What a behind Stage's line says: HQ tells that its source moved, not by how many changes. */
export const STAGE_BEHIND_WORDS = "Changes behind";

/** *Update* on a Stage behind its source; while it is sent it says so and takes no second. */
export function StageUpdate({
  onUpdate,
  updating,
}: {
  readonly onUpdate: () => void;
  readonly updating: boolean;
}) {
  return (
    <Button disabled={updating} onClick={onUpdate} size="sm" variant="secondary">
      {updating ? "Updating…" : "Update"}
    </Button>
  );
}
