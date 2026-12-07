import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import { Badge } from "~/components/ui/badge";
import { PageHeader } from "~/components/ui/page-header";
import { Skeleton } from "~/components/ui/skeleton";
import { Tab, TabPress, TabStrip } from "~/components/ui/tab-strip";
import { ZeropsHostedFrame } from "~/components/zerops/landing/ZeropsHostedFrame";
import { ProjectOverview } from "~/components/zerops/ProjectPage";
import { ProjectPagePill } from "~/components/zerops/ProjectPagePill";
import { useAccessChanges } from "~/components/zerops/projects/ProjectPeople";
import { PageTrail, usePageTrail } from "~/components/zerops/system";
import {
  useApplicationPlaces,
  type ApplicationPlaces,
} from "~/components/zerops/system/useApplicationPlaces";
import { ZeropsProjectMenu, type ZeropsMenuEntry } from "~/components/zerops/ZeropsProjectMenu";
import { ZeropsRenameProjectDialog } from "~/components/zerops/ZeropsRenameProjectDialog";
import { useHqAppDetailHold } from "~/zerops/useHqAppDetail";
import { useHqStructure } from "~/zerops/useHqOffers";
import { useBoardNeedsYou } from "~/zerops/useNeedsYou";
import { viewerOffers } from "@t3tools/client-runtime/zerops/teamRoles";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useReadAccessRequests } from "~/zerops/useReadAccessRequests";
import { useZeropsRegistry } from "~/zerops/useZeropsRegistry";

import { AccessSection } from "./access/AccessSection";
import { projectReadRequests } from "./access/access.logic";
import { rememberSeen } from "~/components/zerops/github/githubConnect.logic";

import { CodeSection } from "./code/CodeSection";
import { MateSettingsPage } from "./mates/MateSettingsPage";
import { MatesSection } from "./mates/MatesSection";
import { PlacesSection } from "./places/PlacesSection";
import {
  projectPageHeader,
  settingsTabs,
  type SettingsSearch,
  type SettingsTab,
} from "./settingsNext.logic";

const TABS = {
  overview: "Overview",
  places: "Places",
  mates: "Mates",
  access: "Access",
  code: "Code",
} satisfies Record<SettingsTab, string>;
const TAB_ITEMS = settingsTabs.map((id) => ({ id, label: TABS[id] }));

export function SettingsNext({
  groupId,
  search,
}: {
  readonly groupId: string;
  readonly search: SettingsSearch;
}) {
  // HQ's record of the application names it, as it does the menu's group: one name, one owner.
  const projectName = useHqStructure()?.apps.find(({ id }) => id === groupId)?.name;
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
      {search.mate === undefined ? (
        <ProjectSettings groupId={groupId} search={search} />
      ) : (
        <MateSettingsPage groupId={groupId} key={search.mate} mateKey={search.mate} />
      )}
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
  const navigate = useNavigate();
  const [renaming, setRenaming] = useState(false);
  const tab = search.tab ?? "overview";
  const application = useApplicationPlaces(groupId);
  useHqAppDetailHold([groupId]);
  const structure = useHqStructure();
  const app = structure?.apps.find(({ id }) => id === groupId);
  // HQ's record of the application names it, as it does the menu's group: one name, one owner.
  const groupName = app?.name;
  const header = projectPageHeader({ app: app?.can, org: structure?.can });
  const waits = useBoardNeedsYou(groupId);
  const accessChanges = useAccessChanges();
  const session = useZeropsSessionOptional();
  const canDecideAccess = !header.readOnlyTag && viewerOffers(session).editAccess;
  const requests = useReadAccessRequests(
    tab === "access" || (tab === "overview" && canDecideAccess),
    accessChanges.changes,
  );
  const { registry } = useZeropsRegistry();
  const projectIds = registry.groups.find((group) => group.groupId === groupId)?.projects ?? [];
  const openAccess = canDecideAccess
    ? projectReadRequests(
        [
          ...projectIds.map(({ projectId }) => projectId),
          ...(app?.hiddenEnvironments ?? []).map(({ id }) => id),
        ],
        requests.read,
      ).length
    : 0;
  const repos = application.flow?.codeRepos ?? application.flow?.repos;
  const actions: Record<(typeof header.menu)[number], ZeropsMenuEntry> = {
    rename: { id: "rename", label: "Rename", onSelect: () => setRenaming(true) },
    delete: {
      id: "delete",
      label: "Delete…",
      variant: "destructive",
      onSelect: () =>
        void navigate({
          to: "/projects/$projectKey/delete",
          params: { projectKey: groupId },
          search: {},
        }),
    },
  };
  // The project's name and its Board stand in the pill; the trail keeps only Overview (I8).
  const trail = usePageTrail({});
  return (
    <>
      <div className="grid min-w-0 gap-4" data-zerops-surface="project-settings-next">
        <PageHeader
          actions={
            <ZeropsProjectMenu
              actions={header.menu.map((action) => actions[action])}
              label="Project actions"
            />
          }
          tag={header.readOnlyTag ? <Badge>You can read this project</Badge> : undefined}
          title={
            structure === null ? (
              <span className="flex h-7 items-center">
                <Skeleton className="h-4 w-40" />
              </span>
            ) : (
              groupName
            )
          }
          trail={<PageTrail trail={trail} />}
        />
        <nav aria-label="Project tabs" className="min-w-0">
          <TabStrip activeId={tab} items={TAB_ITEMS}>
            {TAB_ITEMS.map(({ id, label }) => (
              <Tab active={id === tab} key={id} size="md" tabId={id}>
                <TabPress
                  aria-current={id === tab ? "page" : undefined}
                  render={
                    <Link
                      activeOptions={{ exact: true }}
                      params={{ groupId }}
                      search={id === "overview" ? {} : { tab: id }}
                      to="/group/$groupId/settings"
                    />
                  }
                >
                  {label}
                </TabPress>
              </Tab>
            ))}
          </TabStrip>
        </nav>
        {tab === "overview" ? (
          <ProjectOverview
            application={application}
            groupId={groupId}
            openAccess={openAccess}
            readOnly={header.readOnlyTag}
            waits={waits}
          />
        ) : null}
        {tab === "places" ? (
          <PlacesSection
            application={application}
            domain={search.domain}
            groupId={groupId}
            place={search.place}
            projectName={groupName}
          />
        ) : null}
        {tab === "mates" ? <MatesSection groupId={groupId} /> : null}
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
      </div>
      {renaming && application.group !== undefined ? (
        <ZeropsRenameProjectDialog group={application.group} onClose={() => setRenaming(false)} />
      ) : null}
    </>
  );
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
    />
  );
}
