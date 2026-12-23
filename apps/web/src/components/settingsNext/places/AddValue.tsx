import { Link } from "@tanstack/react-router";

import { Button } from "~/components/ui/button";
import { useStageOperator } from "~/zerops/useStageValues";

import { placePageLocation } from "../settingsNext.logic";

/** Opens the Stage's page, which holds the field; nothing for whoever may not change the Stage. */
export function AddValue({
  groupId,
  projectId,
}: {
  readonly groupId: string;
  readonly projectId: string;
}) {
  if (useStageOperator(projectId).operates === false) return null;
  return (
    <Button
      render={<Link {...placePageLocation(groupId, projectId)} />}
      size="sm"
      variant="secondary"
    >
      Add value
    </Button>
  );
}
