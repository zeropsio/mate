/** What a crewmate runs on, small, where a card lists who is at what: its agent's mark. */
import type { ReactNode } from "react";

import { ProviderInstanceIcon } from "~/components/chat/ProviderInstanceIcon";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import type { CrewRunsOnMark } from "@t3tools/client-runtime/zerops/crew/crewRunsOn";
import { cn } from "~/lib/utils";

/** The mark alone, in the 16 px seat every row keeps for it. */
export function RunsOnGlyph({
  runsOn,
  quiet = false,
}: {
  readonly runsOn: CrewRunsOnMark;
  /** Its crewmate rests: the mark goes grey with the face and the words beside it. */
  readonly quiet?: boolean;
}) {
  return (
    <span className="flex size-4 shrink-0 items-center justify-center">
      <ProviderInstanceIcon
        displayName={runsOn.words}
        driverKind={runsOn.driver}
        iconClassName={cn("size-3", quiet && "opacity-45 grayscale")}
      />
    </span>
  );
}

/** Whom a row is of, its login, model and effort on hover anywhere on it; plain where none is known. */
export function RunsOnHover({
  runsOn,
  className,
  children,
}: {
  readonly runsOn: CrewRunsOnMark | undefined;
  /** Places what it holds (gap, width). */
  readonly className?: string | undefined;
  readonly children: ReactNode;
}) {
  const look = cn("flex min-w-0 items-center", className);
  return runsOn === undefined ? (
    <span className={look}>{children}</span>
  ) : (
    <Tooltip>
      <TooltipTrigger render={<span className={look} />}>{children}</TooltipTrigger>
      <TooltipPopup>{runsOn.words}</TooltipPopup>
    </Tooltip>
  );
}

/** The mark standing by itself, its login, model and effort on hover. */
export function RunsOnMark(props: { readonly runsOn: CrewRunsOnMark; readonly quiet?: boolean }) {
  return (
    <Tooltip>
      <TooltipTrigger
        aria-label={props.runsOn.words}
        render={<span className="flex shrink-0" role="img" />}
      >
        <RunsOnGlyph {...props} />
      </TooltipTrigger>
      <TooltipPopup>{props.runsOn.words}</TooltipPopup>
    </Tooltip>
  );
}
