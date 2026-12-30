import { PlusIcon } from "lucide-react";
import type { ReactNode } from "react";

import { PageRow, RowSeat } from "~/components/settingsNext/pageRows";
import { Badge } from "~/components/ui/badge";
import { Dot } from "~/components/ui/dot";
import { useIsMobile } from "~/hooks/useMediaQuery";
import { Button } from "~/components/ui/button";
import { PROJECT_BEING_DELETED, STAGE_SETTING_UP } from "@t3tools/client-runtime/zerops";

import type { ProjectChange } from "~/zerops/useEnvironmentCreation";

import { ProjectPlaceRow } from "../project/ProjectPlaceRow";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

export const STAGE_MISSING_WORDS = {
  name: "Stage",
  optional: "Optional",
  /** The change of the whole project that holds it (`ProjectChange`). */
  held: {
    rename: "Not now: the project is being renamed.",
    delete: PROJECT_BEING_DELETED,
  },
  why: "Try each release on Stage before it goes live.",
  /** It opens the confirm (`AddPlaceDialog`): nothing is made before its own press. */
  add: "Add a Stage…",
  /** The same press on the project page, its plus before it. */
  addShort: "Add a Stage",
} as const;

/**
 * A place nothing runs in, on one quiet line in its seat: a hollow dot, its name, what there is to
 * say, and its one way forward at the line's end, where it has one.
 */
export function MissingPlaceLine({
  name,
  words,
  children,
}: {
  readonly name: string;
  readonly words: string;
  readonly children?: ReactNode;
}) {
  return (
    <div
      className="flex min-h-8 min-w-0 items-center gap-x-2 text-body"
      data-zerops-missing-place=""
    >
      <Badge aria-label={words} dot hollow tone="neutral" />
      <span className="shrink-0 font-medium text-foreground">{name}</span>
      <span className="min-w-0 flex-1 text-muted-foreground">{words}</span>
      {children}
    </div>
  );
}

/**
 * A project with no Stage, said wherever its release would open on Stage: the project page's
 * places, the Places page, Production's page, Release in the app bar and the release's sheet.
 * Stage is optional, so it is one quiet line in Stage's seat (`MissingPlaceLine`), no taller than
 * Production's, that says it is optional; its way forward's tooltip says what Stage is for.
 */
export function StageMissing({
  onAdd,
  adding = false,
  blocked,
}: {
  /** *Add a Stage…*: the one flow that adds the application's Stage; none where the reader may not. */
  readonly onAdd?: (() => void) | undefined;
  /** A Stage is being added, from its press until HQ holds it. */
  readonly adding?: boolean | undefined;
  /** The project's rename or deletion, which holds every place's start. */
  readonly blocked?: ProjectChange | undefined;
}) {
  return (
    <MissingPlaceLine
      name={STAGE_MISSING_WORDS.name}
      words={
        blocked !== undefined && onAdd !== undefined
          ? STAGE_MISSING_WORDS.held[blocked]
          : STAGE_MISSING_WORDS.optional
      }
    >
      {onAdd === undefined || blocked !== undefined ? null : (
        <Tooltip>
          <TooltipTrigger
            render={<Button disabled={adding} onClick={onAdd} size="xs" variant="secondary" />}
          >
            {STAGE_MISSING_WORDS.add}
          </TooltipTrigger>
          <TooltipPopup>{STAGE_MISSING_WORDS.why}</TooltipPopup>
        </Tooltip>
      )}
    </MissingPlaceLine>
  );
}

/**
 * The project page's row for a Stage it has none of: a hollow dot, Stage, that it is optional
 * (on a phone under the name), and *Add a Stage* at the row's end; then, from the confirm's press
 * until HQ holds it, its setting-up row in the same place, which opens its steps.
 */
export function FirstStageSeat({
  adding,
  name,
  onOpen,
  onAdd,
  blocked,
}: {
  /** A Stage is being added, from its press until HQ holds it. */
  readonly adding: boolean;
  /** Its run's steps, from the row while it is being created. */
  readonly onOpen?: (() => void) | undefined;
  /** Its seat's name, as the setting-up row says it. */
  readonly name: string;
} & Omit<Parameters<typeof StageMissing>[0], "adding">) {
  const phone = useIsMobile();
  if (adding)
    return (
      <ProjectPlaceRow
        line={{
          projectId: undefined,
          kind: "stage",
          name,
          dot: "releasing",
          words: [STAGE_SETTING_UP],
          trouble: false,
          addresses: [],
        }}
        onOpen={onOpen}
      />
    );
  const words = (
    <span className="text-muted-foreground">
      {blocked !== undefined && onAdd !== undefined
        ? STAGE_MISSING_WORDS.held[blocked]
        : STAGE_MISSING_WORDS.optional}
    </span>
  );
  return (
    <div data-zerops-missing-place="">
      <PageRow
        badges={phone ? undefined : words}
        end={
          onAdd === undefined || blocked !== undefined ? undefined : (
            <Tooltip>
              <TooltipTrigger render={<Button onClick={onAdd} size="sm" variant="secondary" />}>
                <PlusIcon aria-hidden="true" />
                {STAGE_MISSING_WORDS.addShort}
              </TooltipTrigger>
              <TooltipPopup>{STAGE_MISSING_WORDS.why}</TooltipPopup>
            </Tooltip>
          )
        }
        lead={
          <RowSeat>
            <Dot aria-label={STAGE_MISSING_WORDS.optional} hollow />
          </RowSeat>
        }
        line={phone ? words : undefined}
        title={STAGE_MISSING_WORDS.name}
      />
    </div>
  );
}
