import { unreadEnvironmentsWords } from "@t3tools/client-runtime/zerops/hq";
import {
  accessAsksOf,
  appEnvironments,
  hqNavigation,
  shownHqNavigationAtom,
} from "@t3tools/client-runtime/data";
import type { HqHiddenEnvironment } from "@t3tools/shared/hqStream";
import { useAtomValue } from "@effect/atom-react";
import {
  environmentSlots,
  productionRunsOf,
  releaseContentsSummary,
} from "@t3tools/client-runtime/zerops";
import { useAskMateToFix } from "~/zerops/fixRequest";
import { useFixMates } from "~/zerops/fixMates";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { viewerOffers } from "@t3tools/client-runtime/zerops/teamRoles";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useProjection } from "~/zerops/accountData";
import { menuTreeAtom } from "~/zerops/menuRows";
import { useAccountOrgId } from "~/zerops/ZeropsAccountData";
import { useAddAutomatedMates, useAddMate } from "~/zerops/newMate";
import { useOrgTaskSource } from "~/zerops/useTaskSourceSettings";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";
import { useZeropsCandidates } from "~/zerops/useZeropsCandidates";
import {
  useFlowNavigation,
  useProjectFlows,
  useStopDeploymentsShown,
  type ZeropsProjectFlow,
} from "~/zerops/projectFlows";
import { useHqAppDetail, useHqAppFailure } from "~/zerops/useHqAppDetail";
import { useAddEnvironment, useApplicationEnvironmentFacts } from "~/zerops/useAddEnvironment";
import { useOpenPutLive } from "~/zerops/putLive";
import { useEnvironmentSetup } from "~/zerops/useEnvironmentSetup";
import { useEnvironmentCreationActivity } from "~/zerops/useEnvironmentCreation";
import { useRepoGovernance } from "~/zerops/useRepoGovernance";
import { useAppMergers } from "~/zerops/useAppMergers";
import { useAppOutsideProduction } from "~/zerops/useAppOutsideProduction";
import { useAddMateDoor } from "~/zerops/addMateDoor";
import { Button } from "../ui/button";
import { Loading } from "../ui/loading";
import { Skeleton } from "../ui/skeleton";
import { GitMirrorDialog } from "./GitMirrorDialog";
import { ProjectRepositories } from "./github/GithubRepoRows";
import { ZeropsHostedFrame } from "./landing/ZeropsHostedFrame";
import { ProjectPeople, ProjectPeopleRow, useProjectBuilders } from "./projects/ProjectPeople";
import {
  AutomatedMatesLine,
  ProjectPageBody,
  type ProjectPageAutomated,
  type ProjectPageFacts,
  type ProjectPageSetup,
} from "./project/ProjectPageBody";
import { SetupRow } from "./project/SetupCard";
import { automatedMateSpent, liveBrought } from "./project/projectPage.logic";
import type {
  ProjectPageSlot,
  ProjectsFlowGroup,
  ZeropsProjectsFlowProps,
} from "./projects/ZeropsProjectsFlow";
import { ProjectSpendRow, useAutomatedSpend } from "./projects/ProjectSpend";
import { spendPartsOf } from "./projects/projectSpend.logic";
import { useAutomatedMates, useBoardWaitingCount } from "./projectAutomation/ProjectAutomation";
import { spendLine } from "./projectAutomation/taskBoard.logic";
import { projectMateOffers } from "./SidebarProjectRow.logic";
import { ProjectMerging, ProjectMergingRow } from "./projectMerging/ProjectMerging";
import { openMains } from "./projectMerging/projectMerging.logic";
import { useReleaseOffer } from "./ZeropsReleaseVerb";
import { fixProblemOf, type ProductionChip } from "./SidebarProductionChip.logic";
import { placeLabel } from "./projects/projectCard.logic";
import { HiddenEnvironmentAsks } from "./projects/ReadAccessRequests";
import { ZeropsProjectsContent } from "./ZeropsProjectsPage";
import { PageHeader } from "../ui/page-header";
import { PageTrail, usePageTrail } from "./system";
import {
  NO_ROUTE_ENVIRONMENTS,
  NO_ROUTE_NAVIGATION,
  Note,
  ProjectReadFailures,
  UnreadDetail,
  useGroupName,
  useRuntimeStops,
  useStageFirstDeploys,
  useWithheldStops,
  ZeropsRuntimeStops,
} from "./ZeropsGroupDetail";
import { PAGE, PAGE_COLS, PAGE_MAIN, PAGE_SIDE } from "./project/pageLayout";

/**
 * A project's own page: its header, then what changes day to day — what waits on the person, its
 * places, its Mates, its changes — beside the cards of what is set up once (`ProjectPageBody`). It
 * draws through the overview's flow (`ZeropsProjectsContent`), so a Mate's row, a place and a change
 * are one thing on both, and its dialogs (rename, delete, connect) are the overview's own.
 */
export function ZeropsGroupDetailPage({
  groupId,
  connectReturned = null,
  embedded = false,
}: {
  readonly embedded?: boolean;
  readonly groupId: string;
  /**
   * Back from GitHub's install page, which the connect dialog left for: it opens again, for the
   * code repository it was open for (`repo`; absent: asked first).
   */
  readonly connectReturned?: { readonly repo?: string | undefined } | null;
}) {
  const groupName = useGroupName(groupId);
  const [mirroring, setMirroring] = useState(connectReturned !== null);
  // The New Mate dialog over this page, as from every "Add a Mate" (`ZeropsNewMateHost`).
  const addMate = useAddMate();
  const project = useMemo(
    (): ProjectPageSlot => ({
      groupId,
      render: ({ entry, props, addMateWhy }) => (
        <ProjectPage
          addMateWhy={addMateWhy}
          embedded={embedded}
          entry={entry}
          groupId={groupId}
          onAddMate={() => {
            addMate(groupId);
          }}
          props={props}
        />
      ),
      unread: (undrawn: boolean) => (
        <UnreadGroupDetail embedded={embedded} groupId={groupId} undrawn={undrawn} />
      ),
    }),
    [addMate, embedded, groupId],
  );
  const content = <ZeropsProjectsContent project={project} search={NO_SEARCH} />;
  if (embedded) return content;
  return (
    <ZeropsHostedFrame bar={false} width="page">
      {content}
      {mirroring && groupName !== undefined ? (
        <GitMirrorDialog
          appId={groupId}
          appName={groupName}
          onClose={() => {
            setMirroring(false);
          }}
          repo={connectReturned?.repo}
        />
      ) : null}
    </ZeropsHostedFrame>
  );
}

const NO_SEARCH = {};
const NO_ASKS: ReadonlyArray<HqHiddenEnvironment> = [];

/** The page once the overview's flow holds the project: its own reads, then its body. */
function ProjectPage<T>({
  groupId,
  entry,
  props,
  addMateWhy,
  onAddMate,
  embedded,
}: {
  readonly embedded: boolean;
  readonly groupId: string;
  readonly entry: ProjectsFlowGroup<T>;
  readonly props: ZeropsProjectsFlowProps<T>;
  readonly addMateWhy: string | null;
  readonly onAddMate: () => void;
}) {
  const recipeFailure = useHqAppFailure(groupId);
  // A person who only reads here is offered no Mate to add (`addMateDoor`).
  const addMateDoor = useAddMateDoor()(groupId);
  // *Add an automated Mate* stands in the Mates' heading line where the menu offers it.
  const addAutomatedMates = useAddAutomatedMates();
  const automatedOffered = projectMateOffers({
    door: addMateDoor,
    automatedMates: true,
  }).automatedMates;
  const automated = useProjectAutomated(
    groupId,
    automatedOffered ? () => addAutomatedMates(groupId) : undefined,
    embedded,
  );
  const { flows } = useProjectFlows(useMemo(() => [groupId], [groupId]));
  const flow = flows.get(groupId);
  // Read access asked from the page while the person reaches none of its stages and productions.
  const asks = useAtomValue(menuTreeAtom, (tree) => {
    const group = tree.groups.find(({ id }) => id === groupId);
    return group === undefined ? NO_ASKS : accessAsksOf(group);
  });
  const facts = {
    ...useProjectPageFacts(groupId, flow, recipeFailure),
    fixOf: usePlaceFix(groupId, flow, props.cardPlaces?.(entry)),
    // Whether its production is deployed outside Mate: the press that says so, on Going live.
    outside: useAppOutsideProduction(groupId),
    accessAsks: asks.length === 0 ? undefined : <HiddenEnvironmentAsks hidden={asks} />,
  };
  const groupName = useGroupName(groupId);
  const spendParts = useMemo(() => spendPartsOf(entry.flow), [entry.flow]);
  const repos = flow?.codeRepos ?? flow?.repos;
  // Who merges: one read and one write for the row and the section it opens.
  const merging = useAppMergers(groupId);
  const builders = useProjectBuilders(groupId);
  const rules = useRepoGovernance(groupId).of;
  const openOnGithub = useMemo(() => openMains(repos, rules), [repos, rules]);
  const setup: ProjectPageSetup = {
    rows: (open) => (
      <>
        <ProjectPeopleRow groupId={groupId} onManage={open.access} />
        <ProjectMergingRow
          builders={builders}
          merging={merging}
          onManage={open.merging}
          open={openOnGithub}
        />
        {/* Each code repository and where its code goes: once it has one. */}
        {groupName === undefined || flow === undefined || (repos ?? []).length === 0 ? null : (
          <SetupRow label="Code" rows surface="project-repositories" wide>
            <ProjectRepositories groupId={groupId} groupName={groupName} repos={repos} />
          </SetupRow>
        )}
        <ProjectSpendRow appId={groupId} parts={spendParts} />
      </>
    ),
    access: embedded ? undefined : <ProjectPeople groupId={groupId} />,
    boardWaiting: useBoardWaitingCount(groupId),
    merging: <ProjectMerging ladder={flow?.ladder} merging={merging} open={openOnGithub} />,
  };
  return (
    <ProjectPageBody
      addMateHidden={embedded ? addMateDoor.kind !== "offered" : addMateDoor.kind === "none"}
      addMateWhy={addMateWhy}
      automated={automated}
      embedded={embedded}
      entry={entry}
      facts={facts}
      onAddMate={onAddMate}
      props={props}
      setup={setup}
    />
  );
}

/** Where the organization's automated Mates are set up: what they may spend, their model, its key. */
const AUTOMATION_SETTINGS = "/settings/automation" as const;

/**
 * The project's automated Mates, as its Mates' section says them: what they do, what the
 * organization's automated Mates spent this month against what they may, the press that adds one
 * (`onAdd`, where the reader may), the way to Settings › Automation for an Owner or Admin, and what
 * each spent this month. Its spend is read only while the project has one; with none and nothing
 * to add, the section says nothing of them.
 */
function useProjectAutomated(
  groupId: string,
  onAdd: (() => void) | undefined,
  embedded: boolean,
): ProjectPageAutomated | undefined {
  const pool = useAutomatedMates(groupId);
  const shown = pool.length > 0;
  const limits = useOrgTaskSource("hqTaskLimits", shown && !embedded);
  const spent = useAutomatedSpend(groupId, shown);
  const { automation } = viewerOffers(useZeropsSession());
  if (!shown && onAdd === undefined) return undefined;
  return {
    line: (
      <AutomatedMatesLine
        names={pool.map(({ name }) => name)}
        onAdd={onAdd}
        settings={
          shown && automation ? (
            embedded ? (
              <Link params={{ groupId }} search={{ tab: "mates" }} to="/group/$groupId/settings" />
            ) : (
              <Link to={AUTOMATION_SETTINGS} />
            )
          ) : undefined
        }
        spend={
          shown && !embedded && limits.read.setting.state === "known"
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

/**
 * "Ask <Mate> to fix it" on a place that is not well: the person's own Mate in the project they
 * last talked to (`useFixMates`), its composer written with the problem as the menu's chip words it
 * (`fixProblemOf`) — none where the person has no Mate here.
 */
function usePlaceFix(
  groupId: string,
  flow: ZeropsProjectFlow | undefined,
  places:
    | {
        readonly chip?: ProductionChip | undefined;
        readonly stageChips?: ReadonlyMap<string, ProductionChip | undefined> | undefined;
        readonly down?: ReadonlyMap<string, ReadonlyArray<string>> | undefined;
      }
    | undefined,
): ProjectPageFacts["fixOf"] {
  const fixer = useFixMates({ projectId: groupId, groupId })[0];
  const askToFix = useAskMateToFix();
  if (fixer === undefined) return undefined;
  const failure = flow?.releasesKnown ? flow.releaseFailure : undefined;
  return (line) => {
    const projectId = line.projectId ?? "";
    const chip = line.kind === "production" ? places?.chip : places?.stageChips?.get(projectId);
    const problem = (chip === undefined
      ? undefined
      : fixProblemOf({
          chip,
          failure,
          down: places?.down?.get(projectId) ?? [],
          ...(line.kind === "stage" ? { name: line.name } : {}),
        })) ?? {
      what: `${placeLabel(line)}: ${line.words.join(", ")}`,
      ask: "Find out why and fix it.",
    };
    return {
      name: fixer.name,
      onAsk: () => {
        askToFix(fixer.mateProjectId, problem);
      },
    };
  };
}

/**
 * What the page reads of the project beyond the overview's group: its environments as places, a
 * slot for each tier it lacks (drawn once HQ has told them: before that, or where HQ refuses them,
 * nothing is known to be absent), its release offer, and the verbs on its places.
 */
function useProjectPageFacts(
  groupId: string,
  flow: ZeropsProjectFlow | undefined,
  recipeFailure: ReturnType<typeof useHqAppFailure>,
): ProjectPageFacts {
  const deployments = useStopDeploymentsShown();
  const environments = flow?.environments ?? NO_ENVIRONMENTS;
  const hasMatePreview = useAtomValue(
    shownHqNavigationAtom,
    (read) =>
      read.structure?.apps
        .find(({ id }) => id === groupId)
        ?.projects.some(({ mate }) => mate?.preview?.some(({ kind }) => kind !== "unknown")) ===
      true,
  );
  const release = useReleaseOffer(groupId, flow?.productionRelease);
  const { withheldNotice } = useWithheldStops(environments);
  const firstDeployOf = useStageFirstDeploys(flow);
  const environmentFacts = useApplicationEnvironmentFacts();
  const addEnvironment = useAddEnvironment();
  const { blocked: creationsBlocked } = useEnvironmentCreationActivity();
  const openPutLive = useOpenPutLive();
  const { listing } = useZeropsCandidates();
  const { halfMade, finishing } = useEnvironmentSetup(
    useMemo(() => heldCandidates(listing).rows.map(({ project }) => project.id), [listing]),
  );
  const halfMadeHere = halfMade.filter((entry) => entry.groupId === groupId);
  const production = environments.find((entry) => entry.tier === "production");
  const slots =
    flow === undefined || !flow.declarationsRead
      ? []
      : environmentSlots({
          ...environmentFacts(groupId, flow),
          halfMade: halfMadeHere.map((entry) => ({
            id: entry.projectId,
            tier: entry.tier,
            finish: entry.finish,
          })),
          productionRuns:
            production?.target.kind !== "zerops"
              ? "unknown"
              : productionRunsOf(deployments.get(production.target.projectId)),
          waiting: (() => {
            const { summary, contents } = flow.release;
            const waiting = summary ?? releaseContentsSummary(contents, 20);
            return {
              count: waiting.total,
              atLeast: waiting.atLeast,
              changeCount: summary?.changeCount,
            };
          })(),
          // Entries are what `main` would put in a release: none says it holds no code, once the
          // repositories and the recipe that names their services are both read.
          mainHasCode:
            flow.release.entries.length > 0
              ? true
              : flow.repos === undefined || !flow.recipeRead
                ? undefined
                : false,
          releaseAvailable: release.offered,
          releasing: release.inFlight,
        });
  return {
    brought: liveBrought(flow),
    repos: flow?.repos,
    environments,
    hasMatePreview,
    slots,
    release,
    addingBlocked: creationsBlocked.has(groupId),
    onAdd: (tier) => {
      if (tier === "production") openPutLive(groupId);
      else addEnvironment(groupId, tier);
    },
    onFinish: (projectId) => {
      const entry = halfMadeHere.find((candidate) => candidate.projectId === projectId);
      if (entry !== undefined) finishing.finish(entry);
    },
    finishing: finishing.finishing.has(groupId),
    withheldNotice,
    firstDeployOf,
    declared: flow?.declarationsRead === true,
    readFailures:
      flow === undefined ? null : (
        <ProjectReadFailures recipe={recipeFailure} comparison={flow.release.comparisonFailure} />
      ),
  };
}

const NO_ENVIRONMENTS: ProjectPageFacts["environments"] = [];

function UnreadGroupDetail({
  embedded,
  groupId,
  undrawn,
}: {
  readonly embedded: boolean;
  readonly groupId: string;
  /** The tree leaves the project out for good (`ProjectPageSlot.unread`). */
  readonly undrawn: boolean;
}) {
  const deployments = useStopDeploymentsShown();
  const runtimeStops = useRuntimeStops(groupId);
  const navigate = useNavigate();
  const groupName = useGroupName(groupId);
  const trail = usePageTrail({ project: { groupId, name: groupName } });
  // The page in its own boxes: its header, its main column's place, and its side column, where the
  // environments already read stand.
  return (
    <div className={PAGE} data-zerops-surface="project-page">
      {embedded ? null : <PageHeader title={groupName} trail={<PageTrail trail={trail} />} />}
      <div className={PAGE_COLS}>
        <div className={PAGE_MAIN}>
          {undrawn ? (
            <UndrawnGroupDetail groupId={groupId} />
          ) : (
            <UnreadDetail
              groupId={groupId}
              standIn={
                <Loading label="This project">
                  <div className={PAGE_MAIN}>
                    <Skeleton className="h-24 w-full" />
                    <Skeleton className="h-16 w-full" />
                  </div>
                </Loading>
              }
            />
          )}
        </div>
        <div className={PAGE_SIDE}>
          <ZeropsRuntimeStops
            stops={runtimeStops}
            deployments={deployments}
            onOpen={(projectId) => {
              void navigate({ to: "/group/$groupId/$projectId", params: { groupId, projectId } });
            }}
          />
        </div>
      </div>
    </div>
  );
}

/**
 * A project HQ knows that the tree draws nothing of: it says why, with the way to its repositories
 * where it has some. HQ unanswered says so first: what it last told may be out of date. Untold
 * environments are not an empty list, so they never read as "no environment".
 */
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
