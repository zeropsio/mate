import { appEnvironments, hqNavigation } from "@t3tools/client-runtime/data";
import { unreadEnvironmentsWords } from "@t3tools/client-runtime/zerops/hq";
import type { HqHiddenEnvironment } from "@t3tools/shared/hqStream";
import { roleAtLeast } from "@t3tools/shared/zeropsRoles";
import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronRightIcon } from "lucide-react";
import { useMemo } from "react";
import { useProjection } from "~/zerops/accountData";
import { useAddMateDoor } from "~/zerops/addMateDoor";
import { useAddAutomatedMates, useAddMate } from "~/zerops/newMate";
import { useFlowNavigation, useProjectFlows, type ZeropsProjectFlow } from "~/zerops/projectFlows";
import { useOpenPutLive } from "~/zerops/putLive";
import { useAddEnvironment } from "~/zerops/useAddEnvironment";
import { useAppMergers } from "~/zerops/useAppMergers";
import { useAppOutsideProduction } from "~/zerops/useAppOutsideProduction";
import { useHqAppDetail, useHqAppFailure } from "~/zerops/useHqAppDetail";
import { useRepoGovernance } from "~/zerops/useRepoGovernance";
import { useOrgTaskSource } from "~/zerops/useTaskSourceSettings";
import { useAccountOrgId } from "~/zerops/ZeropsAccountData";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";
import { Button } from "../ui/button";
import { List } from "../ui/list";
import { Loading } from "../ui/loading";
import { Row } from "../ui/row";
import { Section } from "../ui/section";
import { Skeleton } from "../ui/skeleton";
import { Text } from "../ui/text";
import { GitMirrorDialog } from "./GitMirrorDialog";
import { ProjectRepositories } from "./github/GithubRepoRows";
import { ZeropsHostedFrame } from "./landing/ZeropsHostedFrame";
import { MateFace } from "./primitives";
import { MateRosterLink } from "./project/MateConfigurationRow";
import { ProjectIdentitySettings } from "./project/ProjectIdentitySettings";
import { ProjectPageBody, type ProjectPageFacts } from "./project/ProjectPageBody";
import { ProjectSettingsFrame } from "./project/ProjectSettingsFrame";
import type { ProjectSettingsSection } from "./project/projectSettings.logic";
import { useProjectSettings, useProjectSettingsReads } from "./project/useProjectSettings";
import { ProjectPeople } from "./projects/ProjectPeople";
import { HiddenEnvironmentAsks, useHiddenEnvironments } from "./projects/ReadAccessRequests";
import { spendProjectIds } from "./projects/projectSpend.logic";
import type {
  ProjectPageSlot,
  ProjectsFlowGroup,
  ZeropsProjectsFlowProps,
} from "./projects/ZeropsProjectsFlow";
import { ProjectTaskSources, useAutomatedMates } from "./projectAutomation/ProjectAutomation";
import { spendLine } from "./projectAutomation/taskBoard.logic";
import { ProjectMerging } from "./projectMerging/ProjectMerging";
import { openMains } from "./projectMerging/projectMerging.logic";
import { projectMateOffers } from "./SidebarProjectRow.logic";
import { useReleaseOffer } from "./ZeropsReleaseVerb";
import {
  NO_ROUTE_ENVIRONMENTS,
  NO_ROUTE_NAVIGATION,
  Note,
  ProjectReadFailures,
  UnreadDetail,
  useGroupName,
  useStageFirstDeploys,
  useWithheldStops,
} from "./ZeropsGroupDetail";
import { ZeropsProjectsContent } from "./ZeropsProjectsPage";

import type { AgentSettingsTarget } from "../settings/agentSettingsLocation";

interface SettingsTarget {
  readonly section?: ProjectSettingsSection | undefined;
  readonly place?: string | undefined;
  readonly mate?: string | undefined;
  readonly person?: string | undefined;
  readonly agentSettings?: AgentSettingsTarget | undefined;
}

/** Project configuration, with the same account reads and writes as the overview's cards. */
export function ZeropsGroupDetailPage({
  groupId,
  section,
  place,
  mate,
  person,
  agentSettings,
  mirror,
}: SettingsTarget & {
  readonly groupId: string;
  readonly mirror?: { readonly repo: string | undefined; readonly close: () => void } | undefined;
}) {
  const groupName = useGroupName(groupId);
  const addMate = useAddMate();
  const project = useMemo(
    (): ProjectPageSlot => ({
      groupId,
      render: ({ entry, props, addMateWhy }) => (
        <ProjectSettings
          agentSettings={agentSettings}
          addMateWhy={addMateWhy}
          entry={entry}
          groupId={groupId}
          mate={mate}
          onAddMate={() => addMate(groupId)}
          person={person}
          place={place}
          props={props}
          section={section}
        />
      ),
      unread: (undrawn) => (
        <UnreadSettings groupId={groupId} person={person} section={section} undrawn={undrawn} />
      ),
    }),
    [addMate, agentSettings, groupId, mate, person, place, section],
  );
  return (
    <ZeropsHostedFrame bar={false} width="page">
      <ZeropsProjectsContent project={project} search={NO_SEARCH} />
      {mirror !== undefined && section === "code" && groupName !== undefined ? (
        <GitMirrorDialog
          appId={groupId}
          appName={groupName}
          key={mirror.repo}
          onClose={mirror.close}
          repo={mirror.repo}
        />
      ) : null}
    </ZeropsHostedFrame>
  );
}

const NO_SEARCH = {};
const NO_ASKS: ReadonlyArray<HqHiddenEnvironment> = [];

function ProjectSettings<T>({
  groupId,
  entry,
  props,
  addMateWhy,
  onAddMate,
  section,
  mate,
  person,
  place,
  agentSettings,
}: {
  readonly groupId: string;
  readonly entry: ProjectsFlowGroup<T>;
  readonly props: ZeropsProjectsFlowProps<T>;
  readonly addMateWhy: string | null;
  readonly onAddMate: () => void;
  readonly section: ProjectSettingsSection | undefined;
  readonly mate: string | undefined;
  readonly person: string | undefined;
  readonly place: string | undefined;
  readonly agentSettings: AgentSettingsTarget | undefined;
}) {
  const recipeFailure = useHqAppFailure(groupId);
  const addMateDoor = useAddMateDoor();
  const { flows } = useProjectFlows(useMemo(() => [groupId], [groupId]));
  const flow = flows.get(groupId);
  const asks = useHiddenEnvironments(groupId) ?? NO_ASKS;
  const release = useReleaseOffer(groupId);
  const settings = useProjectSettings(groupId, flow, release.offered);
  const { withheldNotice } = useWithheldStops(settings.environments);
  const firstDeployOf = useStageFirstDeploys(flow);
  const addEnvironment = useAddEnvironment();
  const openPutLive = useOpenPutLive();
  const facts: ProjectPageFacts = {
    environments: settings.environments,
    declarations: flow?.declarations,
    slots: settings.slots,
    onAdd: (tier) => {
      if (tier === "production") openPutLive(groupId);
      else addEnvironment(groupId, tier);
    },
    onFinish: (projectId) => {
      const entry = settings.halfMadeHere.find((candidate) => candidate.projectId === projectId);
      if (entry !== undefined) settings.finishing.finish(entry);
    },
    finishing: settings.finishing.finishing.has(groupId),
    withheldNotice,
    firstDeployOf,
    declared: flow?.declarationsRead === true,
    readFailures:
      flow === undefined ? null : (
        <ProjectReadFailures recipe={recipeFailure} comparison={undefined} />
      ),
    outside: useAppOutsideProduction(groupId),
    accessAsks: asks.length === 0 ? undefined : <HiddenEnvironmentAsks hidden={asks} />,
  };
  const groupName = entry.group.name;
  const repos = flow?.repos;
  return (
    <ProjectPageBody
      agentSettings={agentSettings}
      addMateHidden={addMateDoor(groupId).kind === "none"}
      addMateWhy={addMateWhy}
      attention={settings.attention}
      entry={entry}
      facts={facts}
      mate={mate}
      onAddMate={onAddMate}
      place={place}
      placeReads={settings.placeReads}
      props={props}
      section={section}
      setup={{
        automation: (
          <ProjectAutomationSettings
            groupId={groupId}
            name={groupName}
            repos={flow?.codeRepos ?? repos}
          />
        ),
        people: <ProjectPeople groupId={groupId} personId={person} />,
        merging: <ProjectMergingSettings flow={flow} groupId={groupId} key={groupId} />,
        code: <ProjectRepositories groupId={groupId} groupName={groupName} repos={repos} />,
        project: (
          <ProjectIdentitySettings
            group={entry.group}
            operation={settings.attention.projectOperation}
            projectIds={spendProjectIds(entry.flow)}
          />
        ),
      }}
    />
  );
}

function ProjectMergingSettings({
  groupId,
  flow,
}: {
  readonly groupId: string;
  readonly flow: ZeropsProjectFlow | undefined;
}) {
  const merging = useAppMergers(groupId);
  const rules = useRepoGovernance(groupId).of;
  const open = openMains(flow?.codeRepos ?? flow?.repos, rules);
  return <ProjectMerging ladder={flow?.ladder} merging={merging} open={open} />;
}

function ProjectAutomationSettings({
  groupId,
  name,
  repos,
}: {
  readonly groupId: string;
  readonly name: string;
  readonly repos: ZeropsProjectFlow["repos"];
}) {
  const addMateDoor = useAddMateDoor();
  const addAutomatedMates = useAddAutomatedMates();
  const { pool, complete } = useAutomatedMates(groupId);
  const hasPool = pool.length > 0;
  const { read: limits } = useOrgTaskSource("hqTaskLimits", hasPool);
  const admin = roleAtLeast(useZeropsSession().activeOrganization?.roleCode, "ADMIN");
  const mayAdd = projectMateOffers({
    door: addMateDoor(groupId),
    automatedMates: true,
  }).automatedMates;
  const spend = limits.setting.state === "known" ? spendLine(limits.setting.held) : undefined;
  return (
    <div className="grid min-w-0 gap-6">
      {hasPool || mayAdd ? (
        <Section
          action={
            mayAdd ? (
              <Button
                data-zerops-surface="add-automated-mate"
                onClick={() => addAutomatedMates(groupId)}
                size="sm"
                variant="secondary"
              >
                Add automated Mates…
              </Button>
            ) : undefined
          }
          actionWraps
          level={3}
          title="Automated Mates"
        >
          {hasPool ? (
            <List edges render={<ul />}>
              {pool.map(({ name, projectId, shape, tint }) => (
                <li key={projectId}>
                  <MateRosterLink
                    face={<MateFace shape={shape} size={24} state="idle" tint={tint} />}
                    groupId={groupId}
                    name={name}
                    projectId={projectId}
                  />
                </li>
              ))}
              {admin || spend !== undefined ? (
                <li>
                  <Row
                    className="[&_[data-slot=row-line]]:wrap-anywhere"
                    control={
                      admin ? (
                        <ChevronRightIcon
                          aria-hidden="true"
                          className="size-4 text-muted-foreground"
                        />
                      ) : undefined
                    }
                    controlStays
                    line={
                      admin ? [spend, "Automation settings"].filter(Boolean).join(" · ") : spend
                    }
                    lineWraps
                    pressable={admin}
                    render={admin ? <Link to="/settings/automation" /> : undefined}
                    setting
                    size="sm"
                    title="Organization spend"
                  />
                </li>
              ) : null}
            </List>
          ) : complete ? (
            <Text variant="description">Automated Mates take tasks from the Board.</Text>
          ) : null}
        </Section>
      ) : null}
      <ProjectTaskSources groupId={groupId} name={name} repos={repos} />
    </div>
  );
}

function UnreadSettings({
  groupId,
  person,
  section,
  undrawn,
}: {
  readonly groupId: string;
  readonly person: string | undefined;
  readonly section: ProjectSettingsSection | undefined;
  readonly undrawn: boolean;
}) {
  const groupName = useGroupName(groupId);
  const hidden = useHiddenEnvironments(groupId) ?? NO_ASKS;
  const settings = useProjectSettingsReads(groupId);
  const repos = useHqAppDetail(groupId).repos;
  const noPlace = undrawn && hidden.length > 0;
  const unread = (
    <UnreadDetail
      groupId={groupId}
      standIn={
        <Loading label="This project">
          <Skeleton className="h-16 w-full" />
        </Loading>
      }
    />
  );
  return (
    <ProjectSettingsFrame
      attention={settings}
      entryNotice={undrawn ? undefined : unread}
      groupId={groupId}
      name={groupName}
      section={section}
    >
      {(activeSection) =>
        undrawn ? (
          activeSection === "places" && noPlace ? (
            <HiddenEnvironmentAsks hidden={hidden} />
          ) : activeSection === "people" && noPlace ? (
            <ProjectPeople groupId={groupId} personId={person} />
          ) : activeSection === "code" ? (
            <ProjectRepositories
              groupId={groupId}
              groupName={groupName ?? "This project"}
              repos={repos}
            />
          ) : (
            <UndrawnGroupDetail groupId={groupId} />
          )
        ) : (
          unread
        )
      }
    </ProjectSettingsFrame>
  );
}

function UndrawnGroupDetail({ groupId }: { readonly groupId: string }) {
  const orgId = useAccountOrgId();
  const navigate = useNavigate();
  const failure = useFlowNavigation(orgId).readFailure;
  const navigation = useProjection(hqNavigation, orgId, NO_ROUTE_NAVIGATION);
  const read = useProjection(
    appEnvironments,
    orgId === null ? null : { orgId, appId: groupId },
    NO_ROUTE_ENVIRONMENTS,
  );
  const repos = useHqAppDetail(groupId).repos;
  if (failure !== undefined) return <Note>{failure}</Note>;
  const name =
    navigation?.structure?.apps.find((app) => app.id === groupId)?.name ?? "This project";
  return (
    <div className="flex flex-col items-start gap-2">
      <Note>
        {unreadEnvironmentsWords(read.unread) ??
          (read.environments === undefined
            ? `${name}'s environments could not be read. Reload to update them.`
            : `${name} has no environment of yours yet.`)}
      </Note>
      {repos !== undefined && repos.length > 0 ? (
        <Button
          onClick={() => {
            void navigate({
              to: "/git",
              search: { appId: groupId },
            });
          }}
          size="sm"
          variant="secondary"
        >
          See its repositories
        </Button>
      ) : null}
    </div>
  );
}
