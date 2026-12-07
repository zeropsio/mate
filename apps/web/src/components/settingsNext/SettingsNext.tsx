import { Link, useNavigate } from "@tanstack/react-router";
import { CodeIcon, GlobeIcon, HouseIcon, ShieldIcon, UsersIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Badge } from "~/components/ui/badge";
import { Dot } from "~/components/ui/dot";
import { PageHeader } from "~/components/ui/page-header";
import { Skeleton } from "~/components/ui/skeleton";
import { Tab, TabLabel, TabPress, TabStrip, useTabFolded } from "~/components/ui/tab-strip";
import { ZeropsHostedFrame } from "~/components/zerops/landing/ZeropsHostedFrame";
import { BoardDoor } from "~/components/zerops/projectAutomation/BoardDoor";
import { ProjectOverview } from "~/components/zerops/ProjectPage";
import { useAccessChanges } from "~/components/zerops/projects/ProjectPeople";
import { PageTrail } from "~/components/zerops/system";
import {
  useApplicationPlaces,
  type ApplicationPlaces,
} from "~/components/zerops/system/useApplicationPlaces";
import { ZeropsProjectMenu, type ZeropsMenuEntry } from "~/components/zerops/ZeropsProjectMenu";
import { ZeropsRenameProjectDialog } from "~/components/zerops/ZeropsRenameProjectDialog";
import { useHqAppDetailHold } from "~/zerops/useHqAppDetail";
import { useHqStructure } from "~/zerops/useHqOffers";
import { useBoardNeedsYou } from "~/zerops/useNeedsYou";
import { useNowMs } from "~/zerops/useNowMs";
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
  projectTabMarks,
  settingsTabs,
  type SettingsSearch,
  type SettingsTab,
} from "./settingsNext.logic";

const TABS = {
  overview: { label: "Overview", Icon: HouseIcon },
  places: { label: "Places", Icon: GlobeIcon },
  mates: { label: "Mates", Icon: UsersIcon },
  access: { label: "Access", Icon: ShieldIcon },
  code: { label: "Code", Icon: CodeIcon },
} satisfies Record<SettingsTab, { label: string; Icon: typeof HouseIcon }>;
const TAB_ITEMS = settingsTabs.map((id) => ({ id, label: TABS[id].label }));

export function SettingsNext({
  groupId,
  search,
}: {
  readonly groupId: string;
  readonly search: SettingsSearch;
}) {
  return (
    <ZeropsHostedFrame bar={false} width="page">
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
  const requests = useReadAccessRequests(true, accessChanges.changes);
  const { registry } = useZeropsRegistry();
  const projectIds = registry.groups.find((group) => group.groupId === groupId)?.projects ?? [];
  const openAccess = projectReadRequests(
    [
      ...projectIds.map(({ projectId }) => projectId),
      ...(app?.hiddenEnvironments ?? []).map(({ id }) => id),
    ],
    requests.read,
  ).length;
  const repos = application.flow?.codeRepos ?? application.flow?.repos;
  const marks = projectTabMarks({
    places: application.places,
    openAccess,
    repos,
    now: useNowMs(repos?.some(({ remote }) => remote?.expiresAt != null) ?? false),
  });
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
  const crumb = {
    label: "Projects",
    onClick: () => void navigate({ to: "/zerops", search: {} }),
  };
  return (
    <>
      <div className="grid min-w-0 gap-4" data-zerops-surface="project-settings-next">
        <PageHeader
          actions={
            <>
              <BoardDoor compactOnPhone count={waits.length} groupId={groupId} place="page" />
              <ZeropsProjectMenu
                actions={header.menu.map((action) => actions[action])}
                label="Project actions"
              />
            </>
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
          trail={<PageTrail trail={[crumb]} />}
        />
        <nav aria-label="Project tabs" className="min-w-0">
          <TabStrip activeId={tab} items={TAB_ITEMS}>
            {TAB_ITEMS.map(({ id, label }) => {
              const mark =
                id === "places" || id === "access" || id === "code" ? marks[id] : undefined;
              return (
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
                    title={label}
                  >
                    <ProjectTabIcon tab={id} />
                    <TabLabel>{label}</TabLabel>
                    {mark === "danger" ? (
                      <Dot
                        aria-label={
                          id === "places" ? "A place needs attention" : "Repository sync stopped"
                        }
                        role="img"
                        size="sm"
                        tone="danger"
                      />
                    ) : typeof mark === "number" ? (
                      <Badge count tone="warning" aria-label={`${mark} open access requests`}>
                        {mark}
                      </Badge>
                    ) : null}
                  </TabPress>
                </Tab>
              );
            })}
          </TabStrip>
        </nav>
        {tab === "overview" ? (
          <ProjectOverview
            application={application}
            groupId={groupId}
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

function ProjectTabIcon({ tab }: { readonly tab: SettingsTab }) {
  const folded = useTabFolded();
  const { Icon } = TABS[tab];
  return folded ? <Icon aria-hidden="true" size={16} /> : null;
}
