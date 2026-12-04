import { mayReadBilling } from "@t3tools/client-runtime/zerops/billingAccess";
import { Link } from "@tanstack/react-router";
import { ChevronRightIcon } from "lucide-react";
import { useState } from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { List } from "~/components/ui/list";
import { Row } from "~/components/ui/row";
import { SectionHeader } from "~/components/ui/section";
import { useOrgOffers } from "~/zerops/useHqOffers";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";
import { ProjectCreditLine } from "../projects/ProjectCreditLine";
import { ProjectSpendRow } from "../projects/ProjectSpendRow";
import type { ProjectsFlowGroup } from "../projects/ZeropsProjectsFlow";
import { ZeropsRenameProjectDialog } from "../ZeropsRenameProjectDialog";
import { APP_RENAME } from "../ZeropsRenameProjectDialog.logic";
import { PAGE_GROUP } from "./pageLayout";

export function ProjectIdentitySettings({
  group,
  operation,
  projectIds,
}: {
  readonly group: ProjectsFlowGroup<unknown>["group"];
  readonly operation: string | undefined;
  readonly projectIds: ReadonlyArray<string>;
}) {
  const [renaming, setRenaming] = useState(false);
  const offer = useOrgOffers();
  const rename = offer("rename_app").kind;
  const deletion = offer("delete_app").kind;
  const showsRename = rename !== "refused";
  const role = useZeropsSession().activeOrganization?.roleCode;
  const chevron = <ChevronRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />;
  return (
    <div className="grid min-w-0 gap-6">
      <div className={PAGE_GROUP}>
        <ProjectCreditLine projectIds={projectIds} />
        <List edges render={<ul />}>
          <li>
            <Row
              aria-disabled={rename === "unknown" ? true : undefined}
              control={
                showsRename ? (
                  <>
                    {operation === APP_RENAME && (
                      <Badge aria-label="Needs attention" dot role="img" tone="warning" />
                    )}
                    {chevron}
                  </>
                ) : undefined
              }
              controlStays
              line={<span className="wrap-anywhere">{group.name}</span>}
              lineWraps
              pressable={showsRename}
              render={
                showsRename ? (
                  <Button
                    disabled={rename !== "allowed"}
                    onClick={() => setRenaming(true)}
                    variant="bare"
                  />
                ) : undefined
              }
              setting
              size="sm"
              title="Name"
            />
          </li>
          {mayReadBilling(role) ? (
            <li>
              <ProjectSpendRow appId={group.groupId} projectIds={projectIds} />
            </li>
          ) : null}
        </List>
      </div>
      {deletion === "refused" ? null : (
        <div className={PAGE_GROUP}>
          <SectionHeader title="Danger zone" />
          <List edges render={<ul />}>
            <li>
              <Row
                control={
                  <>
                    {operation === "app_deletion" && (
                      <Badge aria-label="Needs attention" dot role="img" tone="warning" />
                    )}
                    {chevron}
                  </>
                }
                controlStays
                pressable
                render={
                  <Link
                    disabled={deletion !== "allowed"}
                    params={{ projectKey: group.groupId }}
                    search={{}}
                    to="/projects/$projectKey/delete"
                  />
                }
                setting
                size="sm"
                title={<span className="text-destructive-foreground">Delete project…</span>}
              />
            </li>
          </List>
        </div>
      )}
      {renaming ? (
        <ZeropsRenameProjectDialog group={group} onClose={() => setRenaming(false)} />
      ) : null}
    </div>
  );
}
