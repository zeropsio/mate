import { Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import {
  Dialog,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { List } from "~/components/ui/list";
import { Row } from "~/components/ui/row";
import { SectionHeader } from "~/components/ui/section";
import { Skeleton } from "~/components/ui/skeleton";
import { ProjectMergingLimit } from "~/components/zerops/projectMerging/ProjectMerging";
import {
  MERGING_TITLE,
  mergingLine,
  openMains,
} from "~/components/zerops/projectMerging/projectMerging.logic";
import { ProjectCreditLine } from "~/components/zerops/projects/ProjectCreditLine";
import { ZeropsRenameProjectDialog } from "~/components/zerops/ZeropsRenameProjectDialog";
import { useProjectInventoryEntry } from "~/zerops/projectsInventory";
import { useAppMergers, type AppMergers } from "~/zerops/useAppMergers";
import { useOrgOffers } from "~/zerops/useHqOffers";
import { useRepoGovernance } from "~/zerops/useRepoGovernance";

import { settingsSections } from "../settingsNext.logic";
import { generalRows, type GeneralFacts } from "./automation.logic";
import { useSettingsRepositories } from "./useSettingsRepositories";

export function GeneralSection({ groupId }: { readonly groupId: string }) {
  const group = useProjectInventoryEntry(groupId)?.group;
  const offer = useOrgOffers();
  const merging = useAppMergers(groupId);
  const [dialog, setDialog] = useState<"name" | "merging" | null>(null);
  const close = () => setDialog(null);
  return (
    <>
      <GeneralSettingsView
        credit={
          group === undefined ? undefined : (
            <ProjectCreditLine
              projectIds={group.environments.flatMap(({ project }) =>
                project === undefined ? [] : [project.id],
              )}
            />
          )
        }
        facts={{
          group,
          rename: offer("rename_app").kind,
          deletion: offer("delete_app").kind,
          merging,
        }}
        groupId={groupId}
        onMerging={() => setDialog("merging")}
        onRename={() => setDialog("name")}
      />
      {group !== undefined && dialog === "name" ? (
        <ZeropsRenameProjectDialog group={group} onClose={close} />
      ) : null}
      {dialog === "merging" ? (
        <MergeLimitDialog groupId={groupId} merging={merging} onClose={close} />
      ) : null}
    </>
  );
}

export function GeneralSettingsView({
  groupId,
  facts,
  credit,
  onRename,
  onMerging,
}: {
  readonly groupId: string;
  readonly facts: GeneralFacts;
  readonly credit?: ReactNode;
  readonly onRename: () => void;
  readonly onMerging: () => void;
}) {
  const rows = generalRows(facts);
  return (
    <div className="grid min-w-0 gap-4" data-zerops-surface="settings-next-general">
      <SectionHeader line={settingsSections.general.line} title={settingsSections.general.title} />
      <Card size="rows" variant="flat">
        <List>
          <Row
            control={
              rows.rename === undefined ? undefined : (
                <Button disabled={!rows.rename} onClick={onRename} size="sm" variant="secondary">
                  Rename project
                </Button>
              )
            }
            line={rows.name ?? <Skeleton aria-label="Reading project name" className="h-4 w-32" />}
            size="sm"
            title="Project name"
          />
          <Row
            control={
              rows.mergingAction === undefined ? undefined : (
                <Button onClick={onMerging} size="sm" variant="secondary">
                  {rows.mergingAction === "edit" ? "Manage merging" : "View merging"}
                </Button>
              )
            }
            line={
              rows.mergers === undefined ? (
                <Skeleton aria-label="Reading merge permissions" className="h-4 w-32" />
              ) : (
                mergingLine(rows.mergers)
              )
            }
            lineWraps
            size="sm"
            title={MERGING_TITLE}
          />
        </List>
      </Card>
      {credit}
      {rows.deletion === undefined ? null : (
        <div>
          {rows.deletion === "pressable" ? (
            <Button
              render={
                <Link
                  params={{ projectKey: groupId }}
                  search={{}}
                  to="/projects/$projectKey/delete"
                />
              }
              size="sm"
              variant="destructive"
            >
              Delete project…
            </Button>
          ) : (
            <Button disabled size="sm" variant="destructive">
              Delete project…
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function MergeLimitDialog({
  groupId,
  merging,
  onClose,
}: {
  readonly groupId: string;
  readonly merging: AppMergers;
  readonly onClose: () => void;
}) {
  const repos = useSettingsRepositories(groupId);
  const rules = useRepoGovernance(groupId).of;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>{MERGING_TITLE}</DialogTitle>
        </DialogHeader>
        <DialogPanel>
          <ProjectMergingLimit merging={merging} open={openMains(repos, rules)} />
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
