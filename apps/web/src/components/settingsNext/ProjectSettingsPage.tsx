import { pressWhy, type ProjectPress } from "@t3tools/client-runtime/data";
import { PressesHelp, WhoMergesHelp } from "~/components/zerops/project/projectHelp";
import { projectRepositories } from "@t3tools/client-runtime/data/projections/project";
import { Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";

import { Button } from "~/components/ui/button";
import { Section } from "~/components/ui/section";
import { Skeleton } from "~/components/ui/skeleton";
import { PageBody } from "~/components/ui/page";
import { ZeropsRenameProjectDialog } from "~/components/zerops/ZeropsRenameProjectDialog";
import { FollowSettings } from "~/components/zerops/FollowSettings";
import { ProjectDraftSettings } from "~/components/zerops/projectMerging/ProjectDraftSettings";
import { ProjectMergingLimit } from "~/components/zerops/projectMerging/ProjectMerging";
import { openMains } from "~/components/zerops/projectMerging/projectMerging.logic";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { UNREAD_REPOSITORIES } from "~/zerops/projectDoor";
import { useAppMergers } from "~/zerops/useAppMergers";
import { useRepoGovernance } from "~/zerops/useRepoGovernance";

import { backToProject, PageTop } from "./PageTop";
import { PageRow, PageRows } from "./pageRows";

/**
 * The project's own settings as a page under it (`?tab=settings`), each a section: its name with Rename…, who merges and
 * releases, how changes move (After Accept, After Merge), where new work starts while a change
 * waits, what dropping a change does on GitHub, then Delete. Rename and Delete stand where HQ lets
 * the reader (`app_rename`, `app_deletion`), held with its sentence while something else runs; to
 * anyone offered neither, who may.
 */
export function ProjectOwnSettings({
  groupId,
  name,
  rename,
  remove,
}: {
  readonly groupId: string;
  /** HQ's name of the application; absent while unread. */
  readonly name: string | undefined;
  /** The one answer about each of its own presses. */
  readonly rename: ProjectPress;
  readonly remove: ProjectPress;
}) {
  const [renaming, setRenaming] = useState(false);
  const merging = useAppMergers(groupId);
  const orgId = useAccountOrgId();
  const { shown: repos } = useProjection(
    projectRepositories,
    orgId === null ? null : { orgId, appId: groupId },
    UNREAD_REPOSITORIES,
  );
  const rules = useRepoGovernance(groupId).of;
  const open = useMemo(() => openMains(repos, rules), [repos, rules]);
  return (
    <PageBody data-zerops-surface="project-settings-page">
      <PageTop back={backToProject(groupId)} help={<PressesHelp />} name="Project settings" />
      <PageRows>
        <PageRow
          end={
            rename.kind === "absent" ? undefined : (
              <Button
                disabled={name === undefined || rename.kind === "held"}
                onClick={() => setRenaming(true)}
                size="sm"
                variant="secondary"
              >
                Rename…
              </Button>
            )
          }
          line={
            rename.kind === "absent" && remove.kind === "absent"
              ? "Only an Owner or Admin renames or deletes it"
              : rename.kind === "absent"
                ? undefined
                : pressWhy(rename)
          }
          title={
            name === undefined ? (
              <Skeleton className="h-2.5 w-36 max-w-full" surface="card" />
            ) : (
              name
            )
          }
        />
      </PageRows>
      {/* Absent outside an account, where nothing is saved. */}
      {merging.save === undefined ? null : (
        <Section help={<WhoMergesHelp />} title="Who merges and releases">
          <ProjectMergingLimit merging={merging} open={open} />
        </Section>
      )}
      <FollowSettings level={{ level: "application", appId: groupId }} />
      <ProjectDraftSettings drafts={merging.drafts} />
      {remove.kind === "absent" ? null : (
        <PageRows>
          <PageRow
            end={
              remove.kind === "offered" ? (
                <Button
                  className="-me-2.5"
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
                  Delete…
                </Button>
              ) : (
                <Button className="-me-2.5" disabled size="sm" variant="destructive-ghost">
                  Delete…
                </Button>
              )
            }
            line={pressWhy(remove) ?? "Its Mates go; you choose which places and code go too"}
            title={name === undefined ? "Delete the project" : `Delete ${name}`}
          />
        </PageRows>
      )}
      {renaming && name !== undefined ? (
        <ZeropsRenameProjectDialog groupId={groupId} onClose={() => setRenaming(false)} />
      ) : null}
    </PageBody>
  );
}
