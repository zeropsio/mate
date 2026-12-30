import { Link } from "@tanstack/react-router";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Section } from "~/components/ui/section";
import { Skeleton } from "~/components/ui/skeleton";
import { PageBody } from "~/components/ui/page";
import { ZeropsRenameProjectDialog } from "~/components/zerops/ZeropsRenameProjectDialog";
import { FollowSettingsFold } from "~/components/zerops/FollowSettings";

import { PageRow, PageRows } from "./pageRows";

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
          <PageRows>
            <PageRow
              end={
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
              line={
                actions.length === 0 ? "Only an Owner or Admin renames or deletes it" : undefined
              }
              title={
                name === undefined ? (
                  <Skeleton className="h-2.5 w-36 max-w-full" surface="card" />
                ) : (
                  name
                )
              }
            />
            {actions.includes("delete") ? (
              <PageRow
                end={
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
                line="Its Mates go; you choose which places and code go too"
                title="Delete"
              />
            ) : null}
          </PageRows>
        </Section>
      </FollowSettingsFold>
      {renaming && name !== undefined ? (
        <ZeropsRenameProjectDialog groupId={groupId} onClose={() => setRenaming(false)} />
      ) : null}
    </PageBody>
  );
}
