import type { AccessOperationRow, ReadAccessRead } from "@t3tools/client-runtime/data";

import { changeConcerns } from "~/components/zerops/projects/projectPeople.logic";

/** Organization reads carry other projects too. Only named targets belong in this section. */
export function accessActivity(
  scope: { readonly appId: string; readonly projectIds: ReadonlyArray<string> },
  requests: ReadAccessRead,
  changes: ReadonlyArray<AccessOperationRow>,
) {
  return {
    requests:
      requests.state === "known"
        ? requests.requests.filter(({ projectId }) => scope.projectIds.includes(projectId))
        : [],
    changes: changes.filter(
      (change) =>
        (change.appId !== undefined || change.projectIds !== undefined) &&
        changeConcerns(change, scope),
    ),
  };
}
