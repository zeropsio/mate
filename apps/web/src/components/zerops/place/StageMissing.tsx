import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Text } from "~/components/ui/text";
import { STAGE_SETTING_UP } from "@t3tools/client-runtime/zerops";

import { PlaceLine } from "../system";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

export const STAGE_MISSING_WORDS = {
  name: "Stage",
  optional: "Optional",
  why: "Try each release on Stage before it goes live.",
  add: "Add stage",
  adding: "Adding stage…",
  none: "Not added yet",
  addNow: "Add a Stage",
  sending: "Adding a Stage…",
  options: "Options…",
} as const;

/** What a Stage is and what *Add a Stage* makes, said where a project has none. */
export function stageMissingSaid(project: string): string {
  return `A Stage is a second copy of ${project} with its own address, where you try each change before Production. Add a Stage makes it as a new Zerops project that builds main each time main moves.`;
}

/**
 * The project page's seat for a Stage it has none of: what a Stage is and what adding one makes,
 * then *Add a Stage*, which makes it at once, and *Options…*, the sheet to name it, pick its source
 * and when it builds, or start it empty or with its own Mate.
 */
function StageMissingExplained({
  project,
  add,
  reading,
  sending,
  refused,
  onOptions,
  blocked,
}: {
  readonly project: string;
  /** None where it can't be sent at once: while its reads are under way it waits, else it opens the sheet, which says why. */
  readonly add: (() => void) | undefined;
  /** Its project's setup files or people are still read: the press waits for them. */
  readonly reading: boolean;
  readonly sending: boolean;
  readonly refused: string | undefined;
  readonly onOptions: (() => void) | undefined;
  readonly blocked: boolean;
}) {
  return (
    <div className="grid min-w-0 gap-2 py-1" data-zerops-stage-missing="explained">
      <div className="flex min-w-0 items-center gap-x-2 text-body">
        <Badge aria-label={STAGE_MISSING_WORDS.none} dot hollow tone="neutral" />
        <span className="shrink-0 font-medium text-foreground">{STAGE_MISSING_WORDS.name}</span>
        <span aria-hidden="true" className="text-muted-foreground">
          ·
        </span>
        <span className="min-w-0 flex-1 truncate text-muted-foreground">
          {STAGE_MISSING_WORDS.none}
        </span>
      </div>
      <Text render={<p />} variant="description">
        {stageMissingSaid(project)}
      </Text>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          aria-busy={reading}
          disabled={sending || blocked || reading}
          onClick={add ?? onOptions}
          size="sm"
          variant="primary"
        >
          {sending ? STAGE_MISSING_WORDS.sending : STAGE_MISSING_WORDS.addNow}
        </Button>
        {onOptions === undefined ? null : (
          <Button disabled={sending || blocked} onClick={onOptions} size="sm" variant="ghost">
            {STAGE_MISSING_WORDS.options}
          </Button>
        )}
      </div>
      {refused === undefined ? null : (
        <Text render={<p />} role="status" variant="error">
          {refused}
        </Text>
      )}
    </div>
  );
}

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
  explain,
}: {
  /** The project page's: what a Stage is, *Add a Stage* at once, and *Options…* as `onAdd`. */
  readonly explain?:
    | {
        readonly project: string;
        readonly add: (() => void) | undefined;
        readonly reading: boolean;
        readonly sending: boolean;
        readonly refused: string | undefined;
      }
    | undefined;
  /** *Add stage*: the one flow that adds the application's Stage; none where the reader may not. */
  readonly onAdd?: (() => void) | undefined;
  /** A Stage is being added, from its press until HQ holds it. */
  readonly adding?: boolean | undefined;
  /** HQ or this account is setting up an environment of this application. */
  readonly blocked?: boolean | undefined;
}) {
  if (explain !== undefined)
    return <StageMissingExplained {...explain} blocked={blocked} onOptions={onAdd} />;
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
            {adding ? STAGE_MISSING_WORDS.adding : STAGE_MISSING_WORDS.add}
          </TooltipTrigger>
          <TooltipPopup>{STAGE_MISSING_WORDS.why}</TooltipPopup>
        </Tooltip>
      )}
    </div>
  );
}

/**
 * The project page's seat for a Stage it has none of: what a Stage is with *Add a Stage* and
 * *Options…*, then, from the press until HQ holds it, its setting-up row in the same place.
 */
export function FirstStageSeat({
  adding,
  name,
  ...missing
}: {
  /** A Stage is being added, from its press until HQ holds it. */
  readonly adding: boolean;
  /** Its seat's name, as the setting-up row says it. */
  readonly name: string;
} & Parameters<typeof StageMissing>[0]) {
  if (!adding) return <StageMissing {...missing} />;
  return (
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
  );
}
