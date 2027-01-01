import type { CanonicalGroup } from "@t3tools/client-runtime/zerops";
import { Suspense, useState } from "react";

import { projectPress } from "@t3tools/client-runtime/data";
import { appLazy } from "~/lib/appChunks";
import { useHqStructure } from "~/zerops/useHqOffers";

import { ZeropsProjectMenu, type ZeropsMenuEntry } from "./ZeropsProjectMenu";

/** Its code comes the first time it is asked for: no first screen draws it. */
const ZeropsRenameProjectDialog = appLazy(() =>
  import("./ZeropsRenameProjectDialog").then((module) => ({
    default: module.ZeropsRenameProjectDialog,
  })),
);

/** The project's rename and form, shared by its row and its detail. */
export function ZeropsProjectRenameMenu({
  group,
  actions = [],
}: {
  readonly group: Pick<CanonicalGroup, "groupId" | "name">;
  readonly actions?: ReadonlyArray<ZeropsMenuEntry>;
}) {
  const rename = projectPress(
    useHqStructure()?.apps.find((app) => app.id === group.groupId),
    "app_rename",
  );
  const [renaming, setRenaming] = useState(false);
  return (
    <>
      <ZeropsProjectMenu
        actions={[
          ...(rename.kind !== "absent"
            ? [
                {
                  id: "rename-group",
                  label: "Rename project",
                  disabled: rename.kind === "held",
                  ...(rename.kind === "held" ? { why: rename.why } : {}),
                  onSelect: () => setRenaming(true),
                },
              ]
            : []),
          ...actions,
        ]}
        label={`More for ${group.name}`}
      />
      {renaming ? (
        <Suspense fallback={null}>
          <ZeropsRenameProjectDialog
            groupId={group.groupId}
            key={`rename-group:${group.groupId}`}
            onClose={() => setRenaming(false)}
          />
        </Suspense>
      ) : null}
    </>
  );
}
