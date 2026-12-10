import { useAtomValue } from "@effect/atom-react";
import { Link } from "@tanstack/react-router";
import type { EnvironmentId } from "@t3tools/contracts";

import { Button } from "~/components/ui/button";
import { menuTreeAtom } from "~/zerops/menuRows";
import { useZeropsMate } from "~/zerops/useZeropsMates";

import { mateSettingsOf } from "./mateSettings.logic";

/**
 * A surface that needs a newer Mate opens that Mate's settings, whose version row is the one home
 * of the update. Nothing while the environment's Mate or its project's Mates are not known.
 */
export function MateSettingsLink({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const at = useZeropsMate(environmentId);
  const groups = useAtomValue(menuTreeAtom).groups;
  const mate = at.kind === "mate" ? at.mate : undefined;
  const location =
    mate?.groupId === undefined || mate.projectId === undefined
      ? null
      : mateSettingsOf(groups, mate.groupId, mate.projectId);
  if (location === null) return null;
  return (
    <Button size="sm" variant="secondary" render={<Link {...location} />}>
      Open Mate settings
    </Button>
  );
}
