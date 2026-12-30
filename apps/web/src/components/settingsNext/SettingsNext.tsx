import { projectOffers } from "@t3tools/client-runtime/data";
import { projectRepositories } from "@t3tools/client-runtime/data/projections/project";
import { UNREAD_REPOSITORIES } from "~/zerops/projectDoor";
import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronLeftIcon, FolderXIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Badge } from "~/components/ui/badge";
import { Button, InlineButton } from "~/components/ui/button";
import { EmptyState } from "~/components/ui/empty";
import { LogoTile } from "~/components/ui/logo-tile";
import { ZeropsHostedFrame } from "~/components/zerops/landing/ZeropsHostedFrame";
import { ProjectPageContent } from "~/components/zerops/ProjectPage";
import { ProjectPagePill } from "~/components/zerops/ProjectPagePill";
import { useAccessChanges } from "~/components/zerops/projects/ProjectPeople";
import {
  useApplicationPlaces,
  type ApplicationPlaces,
} from "~/components/zerops/system/useApplicationPlaces";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useHqAppDetailHold } from "~/zerops/useHqAppDetail";
import { useReadAccessRequests } from "~/zerops/useReadAccessRequests";

import { AccessSection } from "./access/AccessSection";
import { rememberSeen } from "~/components/zerops/github/githubConnect.logic";

import { CodeSection } from "./code/CodeSection";
import { GeneralSection } from "./GeneralSection";
import { LinksSection } from "./links/LinksSection";
import { MateSettingsPage } from "./mates/MateSettingsPage";
import { MatesSection } from "./mates/MatesSection";
import { PlacesSection } from "./places/PlacesSection";
import { ProjectSettingsPage } from "./ProjectSettingsPage";
import { placeSubPages, type RepositoryQuery, type SettingsSearch } from "./settingsNext.logic";
import { useAddressTime } from "~/components/zerops/system/useAddressTime";
import { useProjectName } from "~/zerops/projectDoor";
import { UNREAD_PROJECT_OFFERS } from "~/zerops/projectFallback";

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
  // Moments on the reader's clock, one reading for every tab.
  const when = useAddressTime();
  const requests = useReadAccessRequests(
    tab === "access" || tab === "overview",
    accessChanges.changes,
  );
  const { shown: repos } = useProjection(
    projectRepositories,
    orgId === null ? null : { orgId, appId: groupId },
    UNREAD_REPOSITORIES,
  );
  if (application.groupRead === "unavailable")
    return <ProjectNotHere failure={application.readFailure} />;
  return (
    <div className="grid min-w-0 gap-4" data-zerops-surface="project-settings-next">
      {tab === "overview" ? (
        offers.readOnly ? (
          <Badge className="justify-self-start">You can read this project</Badge>
        ) : null
      ) : (
        // A part of the project opens under the pill as its own page; its way back is the project.
        <InlineButton
          className="justify-self-start"
          data-zerops-surface="project-back"
          render={<Link params={{ groupId }} to="/group/$groupId/settings" />}
          tone="muted"
        >
          <ChevronLeftIcon aria-hidden="true" />
          {groupName ?? "Project"}
        </InlineButton>
      )}
      {tab === "overview" ? (
        <>
          {/* The project itself: its rename and deletion, last and quiet (the title
              row went; the overview is a signpost), under Production and stage while it has no
              Mate, where the way to delete stands in view. */}
          <ProjectPageContent
            general={<GeneralSection actions={offers.actions} groupId={groupId} name={groupName} />}
            groupId={groupId}
          />
        </>
      ) : null}
      {tab === "places" ? (
        <PlacesSection
          addresses={{ domain: search.domain, intent: search.intent }}
          application={application}
          askRead={requests.ask}
          groupId={groupId}
          place={search.place}
          when={when}
          sub={placeSubPages.find((id) => id === search.sub)}
        />
      ) : null}
      {tab === "mates" && search.mate === undefined ? <MatesSection groupId={groupId} /> : null}
      {tab === "mates" && search.mate !== undefined ? (
        // A Mate is a page of the Mates tab under the project's head (r5 §2).
        <MateSettingsPage
          addresses={{ domain: search.domain, intent: search.intent }}
          groupId={groupId}
          key={search.mate}
          mateKey={search.mate}
          sub={search.sub}
        />
      ) : null}
      {tab === "access" ? (
        <AccessSection
          accessChanges={accessChanges}
          groupId={groupId}
          repos={repos}
          requests={requests}
        />
      ) : null}
      {tab === "links" ? <LinksSection groupId={groupId} /> : null}
      {tab === "settings" ? (
        <ProjectSettingsPage actions={offers.actions} groupId={groupId} name={groupName} />
      ) : null}
      {tab === "code" ? (
        <SettingsCodeTab
          application={application}
          groupId={groupId}
          projectName={groupName}
          search={search}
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

/** The callback belongs to this project tab. Leaving it discards the return. */
function SettingsCodeTab({
  application,
  groupId,
  projectName,
  search,
}: {
  readonly application: Pick<ApplicationPlaces, "flow">;
  readonly groupId: string;
  readonly projectName: string | undefined;
  readonly search: SettingsSearch;
}) {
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
      search: { tab: "code" },
      replace: true,
    });
  }, [github, groupId, mirror, navigate, repo, seen]);
  return (
    <CodeSection
      application={application}
      connectReturned={returned}
      groupId={groupId}
      key={returned?.key}
      projectName={projectName}
      {...(mirror === undefined ? { repo, query: repositoryQuery(search) } : {})}
    />
  );
}
