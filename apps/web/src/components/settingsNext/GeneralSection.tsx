import { Link } from "@tanstack/react-router";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { List } from "~/components/ui/list";
import { Row } from "~/components/ui/row";
import { Section } from "~/components/ui/section";
import { Skeleton } from "~/components/ui/skeleton";
import { PageBody } from "~/components/ui/page";
import { ZeropsRenameProjectDialog } from "~/components/zerops/ZeropsRenameProjectDialog";
import { FollowSettingsFold } from "~/components/zerops/FollowSettings";

/**
 * The project's own settings, all folded shut under Advanced: How changes move, then the project
 * itself, its name with Rename…, and Delete project…, each as the organization offers it
 * (`rename_app`, `delete_app`); to anyone offered neither, who may.
 */
export function GeneralSection({
  groupId,
  name,
  actions,
}: {
  readonly groupId: string;
  /** HQ's name of the application; absent while unread. */
  readonly name: string | undefined;
  readonly actions: ReadonlyArray<"rename" | "delete">;
}) {
  const [renaming, setRenaming] = useState(false);
  return (
    <PageBody data-settings-general="">
      <FollowSettingsFold level={{ level: "application", appId: groupId }}>
        <Section level={3} title="Project">
          <Card size="rows">
            <List>
              <Row
                control={
                  actions.includes("rename") ? (
                    <Button
                      disabled={name === undefined}
                      onClick={() => setRenaming(true)}
                      size="sm"
                      variant="secondary"
                    >
                      Rename…
                    </Button>
                  ) : undefined
                }
                controlStays
                line={
                  actions.length === 0 ? "Only an Owner or Admin renames or deletes it" : undefined
                }
                lineWraps
                size="sm"
                title={
                  name === undefined ? (
                    <Skeleton className="h-2.5 w-36 max-w-full" surface="card" />
                  ) : (
                    name
                  )
                }
              />
              {actions.includes("delete") ? (
                <Row
                  control={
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
                  }
                  controlStays
                  line="Its Mates go; you choose which places and code go too"
                  lineWraps
                  size="sm"
                  title="Delete"
                />
              ) : null}
            </List>
          </Card>
        </Section>
      </FollowSettingsFold>
      {renaming && name !== undefined ? (
        <ZeropsRenameProjectDialog groupId={groupId} onClose={() => setRenaming(false)} />
      ) : null}
    </PageBody>
  );
}
