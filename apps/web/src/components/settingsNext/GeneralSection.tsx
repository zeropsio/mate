import type { CanonicalGroup } from "@t3tools/client-runtime/zerops";
import { Link } from "@tanstack/react-router";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Row } from "~/components/ui/row";
import { Skeleton } from "~/components/ui/skeleton";
import { Text } from "~/components/ui/text";
import { PAGE_TAB_BODY } from "~/components/zerops/project/pageLayout";
import { ZeropsRenameProjectDialog } from "~/components/zerops/ZeropsRenameProjectDialog";

import type { projectPageHeader } from "./settingsNext.logic";

/** The project itself: its name, renamed here, and at the foot the way to delete it. */
export function GeneralSection({
  groupId,
  name,
  group,
  actions,
}: {
  readonly groupId: string;
  /** HQ's name of the application; absent while unread. */
  readonly name: string | undefined;
  readonly group: Pick<CanonicalGroup, "groupId" | "name" | "nameSource"> | undefined;
  readonly actions: ReturnType<typeof projectPageHeader>["actions"];
}) {
  const [renaming, setRenaming] = useState(false);
  return (
    <div className={PAGE_TAB_BODY} data-settings-general="">
      <Card size="rows">
        <Row
          size="sm"
          title={<Text variant="heading">Name</Text>}
          line={name ?? <Skeleton className="h-2.5 w-36 max-w-full" surface="card" />}
          controlStays
          control={
            actions.includes("rename") ? (
              <Button
                disabled={group === undefined}
                onClick={() => setRenaming(true)}
                size="sm"
                variant="secondary"
              >
                Rename…
              </Button>
            ) : undefined
          }
        />
      </Card>
      {actions.includes("delete") ? (
        <div>
          <Button
            render={
              <Link
                params={{ projectKey: groupId }}
                search={{}}
                to="/projects/$projectKey/delete"
              />
            }
            size="sm"
            variant="destructive-ghost"
          >
            Delete project…
          </Button>
        </div>
      ) : null}
      {renaming && group !== undefined ? (
        <ZeropsRenameProjectDialog group={group} onClose={() => setRenaming(false)} />
      ) : null}
    </div>
  );
}
