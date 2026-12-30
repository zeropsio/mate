import { useAtomValue } from "@effect/atom-react";
import { Link } from "@tanstack/react-router";
import type { EnvironmentId } from "@t3tools/contracts";

import { Button } from "~/components/ui/button";
import { menuTreeAtom } from "~/zerops/menuRows";
import { useZeropsMate } from "~/zerops/useZeropsMates";

import { mateSettingsOf } from "./mates.logic";

/** Where an environment's Mate has its settings; nothing while it or its project's Mates are not known. */
function useMateSettings(environmentId: EnvironmentId) {
  const at = useZeropsMate(environmentId);
  const groups = useAtomValue(menuTreeAtom).groups;
  const mate = at.kind === "mate" ? at.mate : undefined;
  return mate?.groupId === undefined || mate.projectId === undefined
    ? null
    : mateSettingsOf(groups, mate.groupId, mate.projectId);
}

/**
 * A surface that needs a newer Mate opens that Mate's settings, whose version row is the one home
 * of the update.
 */
export function MateSettingsLink({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const location = useMateSettings(environmentId);
  if (location === null) return null;
  return (
    <Button size="sm" variant="secondary" render={<Link {...location} />}>
      Open Mate settings
    </Button>
  );
}

/** Who came into the Mate's server, each with its time: the page its settings keep. */
export function MateEntriesLink({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const location = useMateSettings(environmentId);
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
