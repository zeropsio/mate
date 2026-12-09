import { projectOffers, projectRelease } from "@t3tools/client-runtime/data";
import { projectRepositories } from "@t3tools/client-runtime/data/projections/project";
import { UNREAD_REPOSITORIES } from "~/zerops/projectDoor";
import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import { Badge } from "~/components/ui/badge";
import { Tab, TabPress, TabStrip } from "~/components/ui/tab-strip";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { ZeropsHostedFrame } from "~/components/zerops/landing/ZeropsHostedFrame";
import { ProjectOverview } from "./overview/ProjectOverview";
import { ProjectPagePill } from "~/components/zerops/ProjectPagePill";
import { useAccessChanges } from "~/components/zerops/projects/ProjectPeople";
import {
  useApplicationPlaces,
  type ApplicationPlaces,
} from "~/components/zerops/system/useApplicationPlaces";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useHqAppDetailHold } from "~/zerops/useHqAppDetail";
import { useBoardNeedsYou } from "~/zerops/useNeedsYou";
import { useReadAccessRequests } from "~/zerops/useReadAccessRequests";

import { AccessSection } from "./access/AccessSection";
import { rememberSeen } from "~/components/zerops/github/githubConnect.logic";

import { CodeSection } from "./code/CodeSection";
import { GeneralSection } from "./GeneralSection";
import { MateSettingsPage } from "./mates/MateSettingsPage";
import { MatesSection } from "./mates/MatesSection";
import { PlacesSection } from "./places/PlacesSection";
import {
  placeSubPages,
  projectPageHeader,
  settingsTabs,
  type RepositoryQuery,
  type SettingsSearch,
  type SettingsTab,
} from "./settingsNext.logic";
import { useProjectName } from "~/zerops/projectDoor";
import { UNREAD_PROJECT_OFFERS, UNREAD_PROJECT_RELEASE } from "~/zerops/projectFallback";

/** Each tab's name and what it holds, said on the tab before it opens and under the row once open. */
const TABS = {
  overview: {
    label: "Overview",
    holds: "What needs you, where the project runs and a door to each part",
  },
  places: {
    label: "Places",
    holds: "Dev, each Stage and Production: their services, addresses and cost",
  },
  mates: { label: "Mates", holds: "The Mates on this project and whether each can work" },
  access: { label: "Access", holds: "Who reaches this project and what each person may change" },
  code: { label: "Code", holds: "The project's repositories and where each is kept" },
  general: { label: "General", holds: "The project's name, and deleting it" },
} satisfies Record<SettingsTab, { label: string; holds: string }>;
const TAB_ITEMS = settingsTabs.map((id) => ({ id, label: TABS[id].label }));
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
  const release = useProjection(
    projectRelease,
    orgId === null ? null : { orgId, appId: groupId },
    UNREAD_PROJECT_RELEASE,
  );
  const header = projectPageHeader({ ...offers, mayRelease: release.known && !release.refused });
  const waits = useBoardNeedsYou(groupId);
  const accessChanges = useAccessChanges();
  const canDecideAccess = !header.readOnlyTag && offers.editAccess === true;
  const requests = useReadAccessRequests(
    tab === "access" || (tab === "overview" && canDecideAccess),
    accessChanges.changes,
  );
  const { shown: repos } = useProjection(
    projectRepositories,
    orgId === null ? null : { orgId, appId: groupId },
    UNREAD_REPOSITORIES,
  );
  const navigate = useNavigate();
  // The pill names the project and leads to its Overview: the page starts with its tabs, and
  // the project's own actions stand on its General tab (r5 §2).
  return (
    <div className="grid min-w-0 gap-4" data-zerops-surface="project-settings-next">
      <nav aria-label="Project tabs" className="min-w-0">
        <TabStrip
          action={header.readOnlyTag ? <Badge>You can read this project</Badge> : undefined}
          activeId={tab}
          fold="menu"
          items={TAB_ITEMS}
          onSelect={(id) => {
            const next = settingsTabs.find((each) => each === id);
            if (next === undefined) return;
            void navigate({
              to: "/group/$groupId/settings",
              params: { groupId },
              search: next === "overview" ? {} : { tab: next },
            });
          }}
        >
          {TAB_ITEMS.map(({ id, label }) => (
            <Tab active={id === tab} key={id} size="md" tabId={id}>
              {/* The open tab's line stands under the row; only the others say theirs on hover. */}
              <Tooltip disabled={id === tab}>
                <TabPress
                  aria-current={id === tab ? "page" : undefined}
                  render={
                    <TooltipTrigger
                      render={
                        <Link
                          activeOptions={{ exact: true }}
                          params={{ groupId }}
                          search={id === "overview" ? {} : { tab: id }}
                          to="/group/$groupId/settings"
                        />
                      }
                    />
                  }
                >
                  {label}
                </TabPress>
                <TooltipPopup side="bottom">{TABS[id].holds}</TooltipPopup>
              </Tooltip>
            </Tab>
          ))}
        </TabStrip>
        <Text className="mt-1.5 block px-2.5" data-settings-tab-holds render={<p />} variant="note">
          {TABS[tab].holds}
        </Text>
      </nav>
      {tab === "overview" ? (
        <ProjectOverview
          application={application}
          groupId={groupId}
          readRequests={canDecideAccess ? requests.read : undefined}
          readOnly={header.readOnlyTag}
          waits={waits}
        />
      ) : null}
      {tab === "places" ? (
        <PlacesSection
          addresses={{ domain: search.domain, intent: search.intent }}
          application={application}
          groupId={groupId}
          place={search.place}
          projectName={groupName}
          sub={placeSubPages.find((id) => id === search.sub)}
        />
      ) : null}
      {tab === "mates" && search.mate === undefined ? (
        <MatesSection groupId={groupId} ladder={application.flow?.ladder} />
      ) : null}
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
      {tab === "code" ? (
        <SettingsCodeTab
          application={application}
          groupId={groupId}
          projectName={groupName}
          search={search}
        />
      ) : null}
      {tab === "general" ? (
        <GeneralSection actions={header.actions} groupId={groupId} name={groupName} />
      ) : null}
    </div>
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
  readonly application: Pick<ApplicationPlaces, "flow" | "groupRead">;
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
