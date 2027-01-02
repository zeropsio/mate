import { projectOffers } from "@t3tools/client-runtime/data";
import { Link, Navigate, useNavigate } from "@tanstack/react-router";
import { FolderXIcon } from "lucide-react";
import { Suspense, useEffect, useRef, useState } from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { EmptyState } from "~/components/ui/empty";
import { LogoTile } from "~/components/ui/logo-tile";
import { AUTOMATION_WORDS } from "~/components/zerops/automation/automationWords";
import { ZeropsHostedFrame } from "~/components/zerops/landing/ZeropsHostedFrame";
import { ProjectPageContent } from "~/components/zerops/ProjectPage";
import { ProjectPagePill } from "~/components/zerops/ProjectPagePill";
import { useAccessChanges } from "~/components/zerops/projects/ProjectPeople";
import { useApplicationPlaces } from "~/components/zerops/system/useApplicationPlaces";
import { appLazy } from "~/lib/appChunks";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useHqAppDetailHold } from "~/zerops/useHqAppDetail";
import { useReadAccessRequests } from "~/zerops/useReadAccessRequests";

import { AccessSection } from "./access/AccessSection";
import { rememberSeen } from "~/components/zerops/github/githubConnect.logic";

import { SettingsRepositoryPage } from "./code/SettingsRepositoryPage";
import { LinksSection } from "./links/LinksSection";
import { backToProject, PageTop } from "./PageTop";
import { MateSettingsPage } from "./mates/MateSettingsPage";
import { PlacesSection } from "./places/PlacesSection";
import { ProjectOwnSettings } from "./ProjectSettingsPage";
import { placeSubPages, type RepositoryQuery, type SettingsSearch } from "./settingsNext.logic";
import { useProjectName } from "~/zerops/projectDoor";
import { UNREAD_PROJECT_OFFERS } from "~/zerops/projectFallback";

/** Its forms and the organization's rows come with the page, never with a project's first screen. */
const AutomationPage = appLazy(() =>
  import("~/components/zerops/automation/AutomationPage").then((module) => ({
    default: module.AutomationPage,
  })),
);

export function SettingsNext({
  groupId,
  search,
}: {
  readonly groupId: string;
  readonly search: SettingsSearch;
}) {
  const projectName = useProjectName(groupId);
  return (
    <ZeropsHostedFrame
      pill={
        <ProjectPagePill
          groupId={groupId}
          // On a Mate's settings the pill names that Mate.
          mateRoute={search.mate}
          page="project"
          projectName={projectName}
        />
      }
      width="page"
    >
      <ProjectSettings groupId={groupId} search={search} />
    </ZeropsHostedFrame>
  );
}

function ProjectSettings({
  groupId,
  search,
}: {
  readonly groupId: string;
  readonly search: SettingsSearch;
}) {
  const tab = search.tab ?? "overview";
  const application = useApplicationPlaces(groupId);
  useHqAppDetailHold([groupId]);
  const orgId = useAccountOrgId();
  const groupName = useProjectName(groupId);
  const offers = useProjection(
    projectOffers,
    orgId === null ? null : { orgId, appId: groupId },
    UNREAD_PROJECT_OFFERS,
  );
  const accessChanges = useAccessChanges();
  const requests = useReadAccessRequests(
    tab === "access" || tab === "overview" ? JSON.stringify([groupId, tab]) : false,
    accessChanges.changes,
  );
  const connectReturned = useConnectReturn(groupId, search);
  if (application.groupRead === "unavailable")
    return <ProjectNotHere failure={application.readFailure} />;
  return (
    <div className="grid min-w-0 gap-4" data-zerops-surface="project-settings-next">
      {tab === "overview" && offers.readOnly ? (
        <Badge className="justify-self-start">You can read this project</Badge>
      ) : null}
      {tab === "overview" ? (
        <ProjectPageContent
          connectReturned={connectReturned}
          groupId={groupId}
          key={connectReturned?.key}
          requests={requests}
        />
      ) : null}
      {tab === "places" ? (
        <PlacesSection
          addresses={{ domain: search.domain, intent: search.intent }}
          groupId={groupId}
          place={search.place}
          release={application.release}
          access={{ accessChanges, requests }}
          sub={placeSubPages.find((id) => id === search.sub)}
        />
      ) : null}
      {tab === "mates" && search.mate === undefined ? (
        // The Mates list has no page: the project page lists them.
        <Navigate params={{ groupId }} replace to="/group/$groupId/settings" />
      ) : null}
      {tab === "mates" && search.mate !== undefined ? (
        // A Mate is a page under the project, its line its own (`PageTop`).
        <MateSettingsPage
          access={{ accessChanges, requests }}
          addresses={{ domain: search.domain, intent: search.intent }}
          groupId={groupId}
          key={search.mate}
          mateKey={search.mate}
          sub={search.sub}
        />
      ) : null}
      {tab === "automation" ? (
        <Suspense
          fallback={<PageTop back={backToProject(groupId)} name={AUTOMATION_WORDS.title} />}
          key={connectReturned?.key}
        >
          <AutomationPage
            connectReturned={connectReturned}
            groupId={groupId}
            source={search.source}
          />
        </Suspense>
      ) : null}
      {tab === "access" ? (
        <AccessSection accessChanges={accessChanges} groupId={groupId} requests={requests} />
      ) : null}
      {tab === "links" ? <LinksSection groupId={groupId} /> : null}
      {tab === "settings" ? (
        <ProjectOwnSettings
          groupId={groupId}
          name={groupName}
          remove={offers.remove}
          rename={offers.rename}
        />
      ) : null}
      {tab === "code" && search.repo !== undefined ? (
        <SettingsRepositoryPage
          application={application}
          groupId={groupId}
          projectName={groupName ?? "Project"}
          query={repositoryQuery(search)}
          repo={search.repo}
        />
      ) : null}
    </div>
  );
}

/**
 * A project the reader's organization does not hold, as one page instead of each tab's own
 * "unavailable": deleted, out of the reader's Zerops role, or unread because Zerops failed.
 */
function ProjectNotHere({ failure }: { readonly failure: string | undefined }) {
  return (
    <EmptyState
      action={
        <Button render={<Link to="/zerops" />} variant="secondary">
          Back to Overview
        </Button>
      }
      mark={
        <LogoTile size="xl">
          <FolderXIcon />
        </LogoTile>
      }
      size="page"
      title={failure === undefined ? "This project is not here" : "This project can’t be read"}
    >
      {failure ?? "It was deleted, or your Zerops role does not reach it."}
    </EmptyState>
  );
}

/** Where in a repository's page the Code tab stands: the settings keys left out. */
function repositoryQuery(search: SettingsSearch): RepositoryQuery {
  const {
    tab: _tab,
    place: _place,
    mate: _mate,
    sub: _sub,
    source: _source,
    domain: _domain,
    intent: _intent,
    mirror: _mirror,
    repo: _repo,
    "connect-seen": _seen,
    github: _github,
    ...query
  } = search;
  return query;
}

/**
 * Back from GitHub's install page, or sent to connect a repository: the project page opens its
 * connect dialog again, for the repository it was open for. The return is read once; the address
 * is left for the project's own.
 */
function useConnectReturn(groupId: string, search: SettingsSearch) {
  const navigate = useNavigate();
  const [returned, setReturned] = useState<{ key: number; repo: string | undefined } | null>(null);
  const handled = useRef(false);
  const { mirror, repo, "connect-seen": seen, github } = search;
  useEffect(() => {
    if (mirror === undefined) {
      handled.current = false;
      return;
    }
    if (handled.current) return;
    handled.current = true;
    rememberSeen(seen, github);
    setReturned((previous) => ({ key: (previous?.key ?? 0) + 1, repo }));
    void navigate({
      to: "/group/$groupId/settings",
      params: { groupId },
      // Back to the GitHub issues form it left from, or the project's page.
      search: search.tab === "automation" ? { tab: "automation", source: "github" } : {},
      replace: true,
    });
  }, [github, groupId, mirror, navigate, repo, search.tab, seen]);
  return returned;
}
