import type { CanonicalGroup } from "@t3tools/client-runtime/zerops";
import { Suspense, useState, type ReactNode } from "react";

import { appLazy } from "~/lib/appChunks";
import { useProjectPress } from "~/zerops/useHqOffers";

import { ZeropsProjectMenu, type ZeropsMenuEntry } from "./ZeropsProjectMenu";

/** Its code comes the first time it is asked for: no first screen draws it. */
const ZeropsRenameProjectDialog = appLazy(() =>
  import("./ZeropsRenameProjectDialog").then((module) => ({
    default: module.ZeropsRenameProjectDialog,
  })),
);

/** A project's rename form, asked for by the project's id; who asks mounts `dialog`. */
export function useProjectRename(): {
  readonly rename: (groupId: string) => void;
  readonly dialog: ReactNode;
} {
  const [groupId, setGroupId] = useState<string | null>(null);
  return {
    rename: setGroupId,
    dialog:
      groupId === null ? null : (
        <Suspense fallback={null}>
          <ZeropsRenameProjectDialog
            groupId={groupId}
            key={`rename-group:${groupId}`}
            onClose={() => setGroupId(null)}
          />
        </Suspense>
      ),
  };
}

/** The project's rename and form, shared by its row and its detail. */
export function ZeropsProjectRenameMenu({
  group,
  actions = [],
}: {
  readonly group: Pick<CanonicalGroup, "groupId" | "name">;
  readonly actions?: ReadonlyArray<ZeropsMenuEntry>;
}) {
  const press = useProjectPress(group.groupId, "app_rename");
  const { rename, dialog } = useProjectRename();
  return (
    <>
      <ZeropsProjectMenu
        actions={[
          ...(press.kind !== "absent"
            ? [
                {
                  id: "rename-group",
                  label: "Rename project",
                  disabled: press.kind === "held",
                  ...(press.kind === "held" ? { why: press.why } : {}),
                  onSelect: () => rename(group.groupId),
                },
              ]
            : []),
          ...actions,
        ]}
        label={`More for ${group.name}`}
      />
      {dialog}
    </>
  );
}
