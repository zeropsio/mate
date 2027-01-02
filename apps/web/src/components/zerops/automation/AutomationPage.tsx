/**
 * A project's Automation on its own page, in the order a task passes: where tasks come from, the
 * Mates that take them, what those run on and what they may spend. Its sources' forms are its next
 * level, at `?source=<kind>`. The page stands whole once it knows its sources and its Mates, so no
 * group moves as a read lands under it.
 */
import { Link, useNavigate } from "@tanstack/react-router";

import { backToProject, PageTop } from "~/components/settingsNext/PageTop";
import { automationLocation } from "~/components/settingsNext/settingsNext.logic";
import { Loading } from "~/components/ui/loading";
import { PageBody } from "~/components/ui/page";

import { AutomationMates } from "./AutomationMates";
import { OrganizationGroupsView, useRowsOwner } from "./OrganizationGroups";
import { SourceFormPage } from "./SourceFormPage";
import type { SourceKind } from "./sourceKinds";
import { TasksFromView, useSourcesReadOnReturn, type TasksFromControls } from "./TasksFrom";
import { AUTOMATION_WORDS } from "./automationWords";
import {
  useOrgRunAdmin,
  useProjectAutomation,
  type ProjectSourcesRead,
} from "./useProjectAutomation";

export function AutomationPage({
  groupId,
  source,
  connectReturned = null,
}: {
  readonly groupId: string;
  /** The kind of source whose form stands in the list's place: an Owner's or an Admin's. */
  readonly source: SourceKind | undefined;
  /** Back from GitHub's install page, which the GitHub issues form left for. */
  readonly connectReturned?: { readonly repo?: string | undefined } | null;
}) {
  const automation = useProjectAutomation(groupId, { whole: true });
  const { sources } = automation;
  const admin = sources.admin;
  const runAdmin = useOrgRunAdmin(admin);
  const owner = useRowsOwner();
  const navigate = useNavigate();
  const controls: TasksFromControls | undefined = admin
    ? {
        onTakeFrom: (kind) => {
          void navigate(automationLocation(groupId, kind));
        },
        onEdit: (row) => {
          void navigate(automationLocation(groupId, row.kind === "failed" ? row.source : row.kind));
        },
        onReadAgain: readAgainOf(sources.controls),
      }
    : undefined;
  useSourcesReadOnReturn(source, controls?.onReadAgain);
  if (source !== undefined && admin)
    return (
      <SourceFormPage
        connectReturned={connectReturned}
        groupId={groupId}
        kind={source}
        sources={sources}
      />
    );
  const known = !sources.reading && automation.mates !== undefined;
  const { standing } = automation;
  return (
    <PageBody data-zerops-surface="automation-page">
      <PageTop back={backToProject(groupId)} name={AUTOMATION_WORDS.title} />
      {known ? (
        <>
          <TasksFromView
            admin={controls}
            board={<Link params={{ groupId }} to="/group/$groupId/board" />}
            sources={sources}
            waiting={automation.waiting}
          />
          <AutomationMates automation={automation} groupId={groupId} />
          <OrganizationGroupsView
            admin={admin ? runAdmin : null}
            keyStops={standing.kind === "set" && standing.trouble?.kind === "key"}
            limits={automation.limits}
            owner={owner}
          />
        </>
      ) : (
        <Loading count={6} label="Reading Automation" shape="rows" />
      )}
    </PageBody>
  );
}

/** A source read again: a channel together with whether its app is connected. */
function readAgainOf(controls: ProjectSourcesRead["controls"]): TasksFromControls["onReadAgain"] {
  return (source) => {
    if (source === "slack") {
      controls.slack.again();
      controls.orgSlack.again();
    } else if (source === "discord") {
      controls.discord.again();
      controls.orgDiscord.again();
    } else if (source === "webhook") controls.webhooks.again();
    else controls.schedules.again();
  };
}
