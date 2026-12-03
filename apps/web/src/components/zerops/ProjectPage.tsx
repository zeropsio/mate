import { appEnvironments, hqNavigation } from "@t3tools/client-runtime/data";
import { unreadEnvironmentsWords } from "@t3tools/client-runtime/zerops/hq";
import type { HqHiddenEnvironment } from "@t3tools/shared/hqStream";
import { roleAtLeast } from "@t3tools/shared/zeropsRoles";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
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
import { Card } from "../ui/card";
import { Loading } from "../ui/loading";
import { RealName } from "../ui/real-name";
import { Skeleton } from "../ui/skeleton";
import { Text } from "../ui/text";
import { GitMirrorDialog } from "./GitMirrorDialog";
import { ProjectRepositories } from "./github/GithubRepoRows";
import { ZeropsHostedFrame } from "./landing/ZeropsHostedFrame";
import {
  AutomatedMatesLine,
  ProjectPageBody,
  type ProjectPageAutomated,
  type ProjectPageFacts,
} from "./project/ProjectPageBody";
import { ProjectSettingsFrame } from "./project/ProjectSettingsFrame";
import { automatedMateSpent } from "./project/projectPage.logic";
import type { ProjectSettingsSection } from "./project/projectSettings.logic";
import { useProjectSettings, useProjectSettingsReads } from "./project/useProjectSettings";
import { ProjectCreditLine } from "./projects/ProjectCreditLine";
import { ProjectPeople } from "./projects/ProjectPeople";
import { ProjectSpendRow, useAutomatedSpend } from "./projects/ProjectSpend";
import { HiddenEnvironmentAsks, useHiddenEnvironments } from "./projects/ReadAccessRequests";
import { spendPartsOf, spendProjectIds } from "./projects/projectSpend.logic";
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

interface SettingsTarget {
  readonly section?: ProjectSettingsSection | undefined;
  readonly place?: string | undefined;
  readonly mate?: string | undefined;
}

/** Project configuration, with the same account reads and writes as the overview's cards. */
export function ZeropsGroupDetailPage({
  groupId,
  section = "vault",
  place,
  mate,
  connectReturned = null,
}: SettingsTarget & {
  readonly groupId: string;
  readonly connectReturned?: { readonly repo?: string | undefined } | null;
}) {
  const groupName = useGroupName(groupId);
  const [mirroring, setMirroring] = useState(connectReturned !== null);
  const addMate = useAddMate();
  const project = useMemo(
    (): ProjectPageSlot => ({
      groupId,
      render: ({ entry, props, addMateWhy }) => (
        <ProjectSettings
          addMateWhy={addMateWhy}
          entry={entry}
          groupId={groupId}
          mate={mate}
          onAddMate={() => addMate(groupId)}
          place={place}
          props={props}
          section={section}
        />
      ),
      unread: (undrawn) => <UnreadSettings groupId={groupId} section={section} undrawn={undrawn} />,
    }),
    [addMate, groupId, mate, place, section],
  );
  return (
    <ZeropsHostedFrame bar={false} width="page">
      <ZeropsProjectsContent project={project} search={NO_SEARCH} />
      {mirroring && section === "code" && groupName !== undefined ? (
        <GitMirrorDialog
          appId={groupId}
          appName={groupName}
          onClose={() => setMirroring(false)}
          repo={connectReturned?.repo}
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
  place,
}: {
  readonly groupId: string;
  readonly entry: ProjectsFlowGroup<T>;
  readonly props: ZeropsProjectsFlowProps<T>;
  readonly addMateWhy: string | null;
  readonly onAddMate: () => void;
  readonly section: ProjectSettingsSection;
  readonly mate: string | undefined;
  readonly place: string | undefined;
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
    repos: flow?.repos,
    environments: settings.environments,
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
  const repos = flow?.codeRepos ?? flow?.repos;
  return (
    <ProjectPageBody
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
        automation: <ProjectAutomationSettings groupId={groupId} name={groupName} repos={repos} />,
        people: <ProjectPeople groupId={groupId} />,
        merging: <ProjectMergingSettings flow={flow} groupId={groupId} />,
        code: <ProjectRepositories groupId={groupId} groupName={groupName} repos={repos} />,
        project: (
          <>
            <ProjectCreditLine projectIds={spendProjectIds(entry.flow)} />
            <Card size="md">
              <ProjectSpendRow appId={groupId} parts={spendPartsOf(entry.flow)} />
            </Card>
            {props.renderProjectSettings(entry)}
          </>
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
  const pool = useAutomatedMates(groupId);
  const mayAdd = projectMateOffers({
    door: addMateDoor(groupId),
    automatedMates: true,
  }).automatedMates;
  const automated = useProjectAutomated(
    groupId,
    pool,
    mayAdd ? () => addAutomatedMates(groupId) : undefined,
  );
  return (
    <>
      {automated === undefined ? null : (
        <Card size="md">
          <Text render={<div />} variant="description">
            {automated.line}
          </Text>
          <ul className="grid gap-1">
            {pool.map(({ name, projectId }) => (
              <li className="flex items-center justify-between gap-3 text-body" key={projectId}>
                <Link
                  params={{ groupId }}
                  search={{ setup: "mates", mate: projectId }}
                  to="/group/$groupId/flow"
                >
                  <RealName>{name}</RealName>
                </Link>
                {automated.spentOf(projectId)}
              </li>
            ))}
          </ul>
        </Card>
      )}
      <ProjectTaskSources groupId={groupId} name={name} repos={repos} />
    </>
  );
}

const AUTOMATION_SETTINGS = "/settings/automation" as const;

/**
 * The project's automated Mates, as its Automation section says them: what they do, what the
 * organization's automated Mates spent this month against what they may, the press that adds one
 * (`onAdd`, where the reader may), the way to Settings › Automation for an Owner or Admin, and what
 * each spent this month. Its spend is read only while the project has one; with none and nothing
 * to add, the section says nothing of them.
 */
function useProjectAutomated(
  groupId: string,
  pool: ReturnType<typeof useAutomatedMates>,
  onAdd: (() => void) | undefined,
): ProjectPageAutomated | undefined {
  const shown = pool.length > 0;
  const limits = useOrgTaskSource("hqTaskLimits", shown);
  const spent = useAutomatedSpend(groupId, shown);
  const admin = roleAtLeast(useZeropsSession().activeOrganization?.roleCode, "ADMIN");
  if (!shown && onAdd === undefined) return undefined;
  return {
    line: (
      <AutomatedMatesLine
        names={pool.map(({ name }) => name)}
        onAdd={onAdd}
        settings={shown && admin ? <Link to={AUTOMATION_SETTINGS} /> : undefined}
        spend={
          shown && limits.read.setting.state === "known"
            ? spendLine(limits.read.setting.held)
            : null
        }
      />
    ),
    // A Mate the month's report holds nothing of spent nothing; no report, no figure.
    spentOf: (projectId) =>
      spent === undefined ? undefined : automatedMateSpent(spent.get(projectId) ?? 0),
  };
}

function UnreadSettings({
  groupId,
  section,
  undrawn,
}: {
  readonly groupId: string;
  readonly section: ProjectSettingsSection;
  readonly undrawn: boolean;
}) {
  const groupName = useGroupName(groupId);
  const hidden = useHiddenEnvironments(groupId) ?? NO_ASKS;
  const settings = useProjectSettingsReads(groupId);
  const repos = useHqAppDetail(groupId).repos;
  const noPlace = undrawn && hidden.length > 0;
  return (
    <ProjectSettingsFrame attention={settings} groupId={groupId} name={groupName} section={section}>
      {undrawn ? (
        section === "places" && noPlace ? (
          <HiddenEnvironmentAsks hidden={hidden} />
        ) : section === "people" && noPlace ? (
          <ProjectPeople groupId={groupId} />
        ) : section === "code" ? (
          <ProjectRepositories
            groupId={groupId}
            groupName={groupName ?? "This project"}
            repos={repos}
          />
        ) : (
          <UndrawnGroupDetail groupId={groupId} />
        )
      ) : (
        <UnreadDetail
          groupId={groupId}
          standIn={
            <Loading label="This project">
              <Skeleton className="h-16 w-full" />
            </Loading>
          }
        />
      )}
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
