/**
 * The project a Mate's panels show: its application, as the Mate's row holds it
 * (`mateRow.application`), its places and what goes to production next, and the
 * door to the project's page. A place opens its own page, and the release its review, from the
 * shared components themselves.
 */
import type { EnvironmentId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { useMemo } from "react";

import { useMateOfEnvironment } from "~/zerops/accountEnvironments";
import { useMateRow } from "~/zerops/useMateRow";
import { useKnownMate } from "~/zerops/useZeropsMates";
import { useApplicationPlaces } from "~/components/zerops/system/useApplicationPlaces";
import type { MatePanelProject } from "./MatePanelPlaces";

const NO_ENVIRONMENT = "" as EnvironmentId;

export function useMatePanelProject(
  environmentId: EnvironmentId | null | undefined,
): MatePanelProject | undefined {
  const navigate = useNavigate();
  const mate = useKnownMate(environmentId ?? NO_ENVIRONMENT);
  const location = useMateOfEnvironment(environmentId);
  const { application } = useMateRow(location?.projectId ?? mate?.projectId);
  const groupId = application?.id;
  const { places, next, groupFlow } = useApplicationPlaces(groupId ?? "");
  const name = application?.name;
  return useMemo(
    () =>
      groupId === undefined || name === undefined
        ? undefined
        : {
            groupId,
            name,
            places,
            next,
            groupFlow,
            onOpenProject: () => {
              void navigate({ to: "/group/$groupId/settings", params: { groupId } });
            },
          },
    [groupFlow, groupId, name, navigate, next, places],
  );
}
