import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { STAGE_SETTING_UP } from "@t3tools/client-runtime/zerops";

import { PlaceLine } from "../system";
import { OpensRow } from "./OpensRow";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

export const STAGE_MISSING_WORDS = {
  name: "Stage",
  optional: "Optional",
  why: "Try each release on Stage before it goes live.",
  /** It opens the confirm (`AddPlaceDialog`): nothing is made before its own press. */
  add: "Add a Stage…",
} as const;

/**
 * A project with no Stage, said wherever its release would open on Stage: the project page's
 * places, the Places page, Production's page, Release in the app bar and the release's sheet.
 * Stage is optional, so it is one quiet line in Stage's seat, no taller than Production's: a
 * hollow dot (nothing runs there), its name, that it is optional, and its one way forward at the
 * line's end, whose tooltip says what Stage is for.
 */
export function StageMissing({
  onAdd,
  adding = false,
  blocked = false,
}: {
  /** *Add a Stage…*: the one flow that adds the application's Stage; none where the reader may not. */
  readonly onAdd?: (() => void) | undefined;
  /** A Stage is being added, from its press until HQ holds it. */
  readonly adding?: boolean | undefined;
  /** HQ or this account is setting up an environment of this application. */
  readonly blocked?: boolean | undefined;
}) {
  return (
    <div
      className="flex min-h-8 min-w-0 items-center gap-x-2 text-body"
      data-zerops-stage-missing=""
    >
      <Badge aria-label={STAGE_MISSING_WORDS.optional} dot hollow tone="neutral" />
      <span className="shrink-0 font-medium text-foreground">{STAGE_MISSING_WORDS.name}</span>
      <span aria-hidden="true" className="text-muted-foreground">
        ·
      </span>
      <span className="min-w-0 flex-1 truncate text-muted-foreground">
        {STAGE_MISSING_WORDS.optional}
      </span>
      {onAdd === undefined ? null : (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button disabled={adding || blocked} onClick={onAdd} size="xs" variant="secondary" />
            }
          >
            {STAGE_MISSING_WORDS.add}
          </TooltipTrigger>
          <TooltipPopup>{STAGE_MISSING_WORDS.why}</TooltipPopup>
        </Tooltip>
      )}
    </div>
  );
}

/**
 * The project page's seat for a Stage it has none of: the quiet line with *Add a Stage…*, then,
 * from the confirm's press until HQ holds it, its setting-up row in the same place.
 */
export function FirstStageSeat({
  adding,
  name,
  onOpen,
  ...missing
}: {
  /** A Stage is being added, from its press until HQ holds it. */
  readonly adding: boolean;
  /** Its run's steps, from the row while it is being created. */
  readonly onOpen?: (() => void) | undefined;
  /** Its seat's name, as the setting-up row says it. */
  readonly name: string;
} & Parameters<typeof StageMissing>[0]) {
  if (!adding) return <StageMissing {...missing} />;
  return (
    <OpensRow label={`${name} ${STAGE_SETTING_UP}`} onOpen={onOpen}>
      <PlaceLine
        density="row"
        line={{
          projectId: undefined,
          kind: "stage",
          name,
          dot: "releasing",
          words: [STAGE_SETTING_UP],
          trouble: false,
          addresses: [],
        }}
      />
    </OpensRow>
  );
}
