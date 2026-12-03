import { appEnvironments, hqNavigation } from "@t3tools/client-runtime/data";
import { mayReadBilling } from "@t3tools/client-runtime/zerops/billingAccess";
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
import { Button, InlineButton } from "../ui/button";
import { Card } from "../ui/card";
import { Loading } from "../ui/loading";
import { SectionHeader } from "../ui/section";
import { Skeleton } from "../ui/skeleton";
import { Text } from "../ui/text";
import { GitMirrorDialog } from "./GitMirrorDialog";
import { ProjectRepositories } from "./github/GithubRepoRows";
import { ZeropsHostedFrame } from "./landing/ZeropsHostedFrame";
import { ProjectPageBody, type ProjectPageFacts } from "./project/ProjectPageBody";
import { ProjectSettingsFrame } from "./project/ProjectSettingsFrame";
import type { ProjectSettingsSection } from "./project/projectSettings.logic";
import { useProjectSettings, useProjectSettingsReads } from "./project/useProjectSettings";
import { ProjectCreditLine } from "./projects/ProjectCreditLine";
import { ProjectPeople } from "./projects/ProjectPeople";
import { ProjectSpendRow } from "./projects/ProjectSpend";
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
  readonly person?: string | undefined;
}

/** Project configuration, with the same account reads and writes as the overview's cards. */
export function ZeropsGroupDetailPage({
  groupId,
  section,
  place,
  mate,
  person,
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
    [addMate, groupId, mate, person, place, section],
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
  person,
  place,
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
}) {
  const recipeFailure = useHqAppFailure(groupId);
  const addMateDoor = useAddMateDoor();
  const { flows } = useProjectFlows(useMemo(() => [groupId], [groupId]));
  const flow = flows.get(groupId);
  const asks = useHiddenEnvironments(groupId) ?? NO_ASKS;
  const role = useZeropsSession().activeOrganization?.roleCode;
  const release = useReleaseOffer(groupId);
  const settings = useProjectSettings(groupId, flow, release.offered);
  const { withheldNotice } = useWithheldStops(settings.environments);
  const firstDeployOf = useStageFirstDeploys(flow);
  const addEnvironment = useAddEnvironment();
  const openPutLive = useOpenPutLive();
  const facts: ProjectPageFacts = {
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
  const repos = flow?.repos;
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
        automation: (
          <ProjectAutomationSettings
            groupId={groupId}
            name={groupName}
            repos={flow?.codeRepos ?? repos}
          />
        ),
        people: <ProjectPeople groupId={groupId} personId={person} />,
        merging: <ProjectMergingSettings flow={flow} groupId={groupId} />,
        code: <ProjectRepositories groupId={groupId} groupName={groupName} repos={repos} />,
        project: (
          <>
            <ProjectCreditLine projectIds={spendProjectIds(entry.flow)} />
            {mayReadBilling(role) ? (
              <ProjectSpendRow appId={groupId} parts={spendPartsOf(entry.flow)} />
            ) : null}
            {props.renderProjectSettings(entry, settings.attention.projectOperation)}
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
  const hasPool = pool.length > 0;
  const { read: limits } = useOrgTaskSource("hqTaskLimits", hasPool);
  const admin = roleAtLeast(useZeropsSession().activeOrganization?.roleCode, "ADMIN");
  const mayAdd = projectMateOffers({
    door: addMateDoor(groupId),
    automatedMates: true,
  }).automatedMates;
  return (
    <>
      {hasPool || mayAdd ? (
        <Card size="md">
          <SectionHeader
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
            title="Automated Mates"
          />
          {hasPool ? (
            <ul className="flex min-w-0 flex-wrap gap-x-3 gap-y-1">
              {pool.map(({ name, projectId }) => (
                <li className="min-w-0" key={projectId}>
                  <InlineButton
                    className="min-w-0 whitespace-normal wrap-anywhere text-start"
                    render={
                      <Link
                        params={{ groupId }}
                        search={{ setup: "mates", mate: projectId }}
                        to="/group/$groupId/flow"
                      />
                    }
                    tone="plain"
                  >
                    {name}
                  </InlineButton>
                </li>
              ))}
            </ul>
          ) : (
            <Text variant="description">Automated Mates take tasks from the Board.</Text>
          )}
          {hasPool ? (
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              {limits.setting.state === "known" ? (
                <Text variant="description">
                  Organization spend · {spendLine(limits.setting.held)}
                </Text>
              ) : null}
              {admin ? (
                <InlineButton render={<Link to="/settings/automation" />}>
                  Automation settings
                </InlineButton>
              ) : null}
            </div>
          ) : null}
        </Card>
      ) : null}
      <ProjectTaskSources groupId={groupId} name={name} repos={repos} />
    </>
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
