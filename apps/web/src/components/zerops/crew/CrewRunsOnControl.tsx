/**
 * A crewmate chat's composer footer (PRD §2.3 *Runs on*): what the crewmate runs on, in the look of
 * the model control every other chat has there (its agent's mark, the model, its effort) and
 * read-only — its model and effort are its own, not this message's, and the crew gate decides its
 * permissions. Pressed, it opens the crewmate's editor, where they change. While its agent is not
 * fully available, it carries the model control's dot, and opens on why before the way to its
 * editor (S6).
 */
import type { CrewRunsOnMark } from "@t3tools/client-runtime/zerops/crew/crewRunsOn";
import { crewRunsOnWord } from "@t3tools/client-runtime/zerops/crew/phrases";
import { useState } from "react";

import { AvailabilityDot, AvailabilityNote, availabilityName } from "../../chat/AgentAvailability";
import type { ProviderAvailability } from "../../chat/providerAvailability.logic";
import { ProviderInstanceIcon } from "../../chat/ProviderInstanceIcon";
import { withoutAgentName } from "../../chat/providerIconUtils";
import { Button, InlineButton } from "../../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../../ui/popover";

export interface CrewRunsOnShown {
  /** As its login names them (`crewRunsOn`): `null` where it keeps the login's default. */
  readonly login: string;
  readonly model: string | null;
  readonly effort: string | null;
  /** Its agent, and the effort it really runs at; absent while the Mate's logins are not read. */
  readonly mark: CrewRunsOnMark | undefined;
}

export function CrewRunsOnControl({
  runsOn,
  onEdit,
  availability = null,
}: {
  readonly runsOn: CrewRunsOnShown;
  readonly onEdit: () => void;
  /** The crewmate's agent, when it is not fully available (`providerAvailability`). */
  readonly availability?: ProviderAvailability | null;
}) {
  const [open, setOpen] = useState(false);
  const { login, model, mark } = runsOn;
  const effort = mark?.effort ?? runsOn.effort;
  const label = crewRunsOnWord({ login, model, effort });
  const icon =
    mark === undefined ? null : (
      <ProviderInstanceIcon
        className="size-3.5"
        displayName={login}
        driverKind={mark.driver}
        iconClassName="size-3.5"
      />
    );
  const shown = (
    <>
      {availability === null ? (
        icon
      ) : (
        <span className="relative inline-flex shrink-0 [--mark-ground:var(--contrast-input)]">
          {icon}
          <AvailabilityDot availability={availability} corner={icon !== null} />
        </span>
      )}
      <span className="min-w-0 truncate">
        {model === null
          ? login
          : // The agent's mark beside it says the agent already.
            mark === undefined
            ? model
            : withoutAgentName(model, mark.driver)}
      </span>
      {effort === null ? null : (
        <span className="min-w-0 shrink-10000 truncate">{`· ${effort}`}</span>
      )}
    </>
  );
  if (availability === null) {
    return (
      <Button
        aria-label={`${label} — edit in the crewmate editor`}
        className="min-w-0 shrink"
        data-crew-runs-on
        onClick={onEdit}
        size="sm"
        variant="ghost-muted"
      >
        {shown}
      </Button>
    );
  }
  const close = (then: () => void) => () => {
    setOpen(false);
    then();
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            aria-label={availabilityName(label, availability)}
            className="min-w-0 shrink"
            data-crew-runs-on
            size="sm"
            variant="ghost-muted"
          />
        }
      >
        {shown}
      </PopoverTrigger>
      <PopoverPopup align="start" padding="none">
        <AvailabilityNote availability={availability} onOpenSetup={null}>
          <InlineButton className="mt-0.5 block" onClick={close(onEdit)}>
            Edit in the crewmate editor
          </InlineButton>
        </AvailabilityNote>
      </PopoverPopup>
    </Popover>
  );
}
