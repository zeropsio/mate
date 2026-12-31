import { Link } from "@tanstack/react-router";
import type { EnvironmentId } from "@t3tools/contracts";

import { Button } from "~/components/ui/button";

import { useMateSettingsHere } from "./useMateSettingsLocation";

interface AtMate {
  readonly environmentId: EnvironmentId;
}

/**
 * A surface that needs a newer Mate opens that Mate's settings, whose version row is the one home
 * of the update.
 */
export function MateSettingsLink({ environmentId }: AtMate) {
  const location = useMateSettingsHere(environmentId);
  if (location === null) return null;
  return (
    <Button size="sm" variant="secondary" render={<Link {...location} />}>
      Open Mate settings
    </Button>
  );
}

/** Who came into the Mate's server, each with its time: the page its settings keep. */
export function MateEntriesLink({ environmentId }: AtMate) {
  const location = useMateSettingsHere(environmentId);
  if (location === null) return null;
  return (
    <Button
      size="sm"
      variant="ghost"
      render={<Link {...location} search={{ ...location.search, sub: "entries" }} />}
    >
      See who came in
    </Button>
  );
}
