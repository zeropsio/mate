/**
 * Naming a project, from wherever a project is drawn.
 *
 * A project's name is its application's in HQ (ADR 0002), and every project of the application is
 * named in full in Zerops after it. Renaming it is one start at HQ (`start-app-rename`) on the
 * person's access token: HQ renames the application in the start's write, then each of its
 * projects in Zerops, as its operation, with or without this tab; the tab renames nothing itself.
 */
import { useCallback } from "react";

import { useAccountOperations } from "./accountOperations";
import { useZeropsSession } from "./ZeropsSessionProvider";

export function useRenameGroup() {
  const { activeOrganization } = useZeropsSession();
  const operations = useAccountOperations();
  return useCallback(
    async (appId: string, name: string, id: string) => {
      if (activeOrganization === null) throw new Error("No organization is open.");
      return operations.submit({
        kind: "start-app-rename",
        orgId: activeOrganization.id,
        appId,
        id,
        name,
      });
    },
    [activeOrganization, operations],
  );
}
