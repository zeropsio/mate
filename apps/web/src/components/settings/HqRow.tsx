/**
 * HQ's row in How Mates work › Upkeep, drawn from what HQ's card on the projects page reads
 * (`ZeropsHqCard`): its state in a few words, its version and what it holds.
 */
import { ChevronRightIcon } from "lucide-react";
import { useState } from "react";

import { cn } from "~/lib/utils";

import { Button } from "../ui/button";
import { Dot } from "../ui/dot";
import { Text } from "../ui/text";
import { STATUS_BADGE_TONE } from "../zerops/primitives/statusBadgeTone";
import type { HqCardView } from "../zerops/ZeropsHqCard.logic";
import { AttentionLine, Reveal } from "./IntegrationRow";
import { SettingsRow } from "./settingsLayout";
import { searchableSetting } from "./settingsSearch";

/** HQ's state in a few words, as its row's title says it. */
function hqTitle(state: HqCardView["state"]): string {
  if (state === null) return "Mate's servers";
  if (state.kind === "healthy") return "Mate's servers are running";
  if (state.kind === "degraded") return "Mate's servers need attention";
  return `Mate's servers · ${state.word}`;
}

/**
 * HQ's own state with its version and what it holds; for its Owner and Admins it opens to the
 * whole version it runs, and what is wrong with it stands under its line in the attention ink.
 */
export function HqRow({
  view,
  onSignInAgain,
}: {
  readonly view: HqCardView;
  readonly onSignInAgain: () => void;
}) {
  const [open, setOpen] = useState(false);
  const facts = [view.coreDay, view.counts].filter((fact) => fact !== null);
  return (
    <SettingsRow
      {...searchableSetting("zerops-hq")}
      control={
        <span className="flex items-center gap-2">
          {view.press === "sign-in-again" ? (
            <Button onClick={onSignInAgain} size="sm" variant="secondary">
              Sign in again
            </Button>
          ) : null}
          {view.opens ? (
            <Button
              aria-expanded={open}
              aria-label={open ? "Close the servers' version" : "Open the servers' version"}
              onClick={() => setOpen(!open)}
              size="icon-sm"
              variant="ghost"
            >
              <ChevronRightIcon
                className={cn(
                  "transition-transform duration-200 ease-out-strong motion-reduce:transition-none",
                  open && "rotate-90",
                )}
              />
            </Button>
          ) : null}
        </span>
      }
      data-hq-state={view.state?.kind ?? "unknown"}
      data-zerops-surface="settings-hq"
      description={
        facts.length === 0 && view.troubles.length === 0 ? undefined : (
          <>
            {facts.join(" · ")}
            {view.troubles.map((trouble) => (
              <span className="block" data-hq-trouble="" key={trouble} role="status">
                <AttentionLine>{trouble}</AttentionLine>
              </span>
            ))}
          </>
        )
      }
      title={
        <span className="flex items-center gap-2">
          {view.state === null ? null : <Dot tone={STATUS_BADGE_TONE[view.state.tone]} />}
          {hqTitle(view.state)}
        </span>
      }
    >
      {view.core === null ? null : (
        <Reveal open={open && view.opens}>
          <Text className="block px-2.5 pb-3" variant="note">
            Version {view.core}
          </Text>
        </Reveal>
      )}
    </SettingsRow>
  );
}
