import { unreadEnvironmentsWords } from "@t3tools/client-runtime/zerops/hq";
import { accessAsksOf, appEnvironments, hqNavigation } from "@t3tools/client-runtime/data";
import { useAtomValue } from "@effect/atom-react";
import {
  applicationEnvironments,
  environmentSlots,
  NO_PRODUCTION_OFFER,
  productionRunsOf,
  releaseContentsSummary,
} from "@t3tools/client-runtime/zerops";
import { useAskMateToFix } from "~/zerops/fixRequest";
import { useFixMates } from "~/zerops/fixMates";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { viewerOffers } from "@t3tools/client-runtime/zerops/teamRoles";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState, type ReactNode } from "react";
import { useProjection } from "~/zerops/accountData";
import { useNextReleaseSummary } from "./place/useNextReleaseSummary";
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
import { useApplicationEnvironmentFacts } from "~/zerops/useAddEnvironment";
import { useOpenAddStage, useOpenStageDetails } from "~/zerops/placeSheet";
import { useProjectName, useProjectOffers } from "~/zerops/projectDoor";
import { unreadFlowWords, type UnreadFlowWords } from "~/zerops/hqRead.logic";
import { projectMates } from "@t3tools/client-runtime/data/projections/mate";
import type { HqNavigationRead, AppEnvironmentsRead } from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { projectRepositories } from "@t3tools/client-runtime/data/projections/project";
import { UNREAD_REPOSITORIES } from "~/zerops/projectDoor";
import { useReadAccessRequests } from "~/zerops/useReadAccessRequests";
import { AccessSection } from "../settingsNext/access/AccessSection";
import { Text } from "../ui/text";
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
import { ProjectRepositoryRows } from "./github/GithubRepoRows";
import { ProjectPeopleRow, useAccessChanges } from "./projects/ProjectPeople";
import {
  AutomatedMatesLine,
  ProjectPageBody,
  type ProjectPageAutomated,
  type ProjectPageFacts,
  type ProjectPageSetup,
} from "./project/ProjectPageBody";
import { SetupRow } from "./project/SetupCard";
import { mateSpent } from "./project/projectPage.logic";
import { useReleaseMoment } from "~/hooks/useHourClock";
import { usePersonNames } from "~/zerops/useZeropsMateOwners";
import type {
  ProjectPageSlot,
  ProjectsFlowGroup,
  ZeropsProjectsFlowProps,
} from "./projects/ZeropsProjectsFlow";
import { ProjectSpendRow, useAutomatedSpend } from "./projects/ProjectSpend";
import { costWords } from "./projectAutomation/taskBoard.logic";
import { ProjectMerging, ProjectMergingRow } from "./projectMerging/ProjectMerging";
import { openMains } from "./projectMerging/projectMerging.logic";
import { useReleaseOffer } from "./ZeropsReleaseVerb";
import { placeLabel } from "./projects/projectCard.logic";
import { HiddenEnvironmentAsks } from "./projects/ReadAccessRequests";
import { ZeropsProjectsContent } from "./ZeropsProjectsPage";
import { PageHeader } from "../ui/page-header";
import { ProjectReadFailures, useStageFirstDeploys, useWithheldStops } from "./projectStopReads";
import { PageBody } from "../ui/page";

/**
 * A project's own page: its header, then what changes day to day — what waits on the person, its
 * places, its Mates, its changes — beside the cards of what is set up once (`ProjectPageBody`). It
 * draws through the overview's flow (`ZeropsProjectsContent`), so a Mate's row, a place and a change
 * are one thing on both, and its dialogs (rename, delete, connect) are the overview's own.
 */
export function ProjectPageContent({
  groupId,
  connectReturned = null,
  general,
}: {
  readonly groupId: string;
  /** The project itself (rename, delete): its page places it (`ProjectPageBody`). */
  readonly general?: ReactNode;
  /**
   * Back from GitHub's install page, which the connect dialog left for: it opens again, for the
   * code repository it was open for (`repo`; absent: asked first).
   */
  readonly connectReturned?: { readonly repo?: string | undefined } | null;
}) {
  const groupName = useProjectName(groupId);
  const [mirroring, setMirroring] = useState(connectReturned !== null);
  // The New Mate dialog over this page, as from every "Add a Mate" (`ZeropsNewMateHost`).
  const addMate = useAddMate();
  const project = useMemo(
    (): ProjectPageSlot => ({
      groupId,
      render: ({ entry, props, addMateWhy }) => (
        <ProjectPage
          addMateWhy={addMateWhy}
          entry={entry}
          groupId={groupId}
          general={general}
          onAddMate={() => {
            addMate(groupId);
          }}
          props={props}
        />
      ),
      unread: (undrawn: boolean) => (
        <UnreadGroupDetail general={general} groupId={groupId} undrawn={undrawn} />
      ),
    }),
    [addMate, general, groupId],
  );
  return (
    <>
      <ZeropsProjectsContent project={project} search={NO_SEARCH} />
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
    </>
  );
}

const NO_SEARCH = {};
const NO_ASKS: ReturnType<typeof accessAsksOf> = [];

/** The page once the overview's flow holds the project: its own reads, then its body. */
function ProjectPage<T>({
  groupId,
  entry,
  props,
  addMateWhy,
  onAddMate,
  general,
}: {
  readonly groupId: string;
  readonly general: ReactNode;
  readonly entry: ProjectsFlowGroup<T>;
  readonly props: ZeropsProjectsFlowProps<T>;
  readonly addMateWhy: string | null;
  readonly onAddMate: () => void;
}) {
  const recipeFailure = useHqAppFailure(groupId);
  // A person who only reads here is offered no Mate to add (`addMateDoor`).
  const addMateDoor = useAddMateDoor();
  // *Add a Mate* asks which kind: one door for both, read from the first frame.
  const addAutomatedMates = useAddAutomatedMates();
  const automated = useProjectAutomated(groupId);
  const { flows } = useProjectFlows(useMemo(() => [groupId], [groupId]));
  const flow = flows.get(groupId);
  // Read access asked from the page while the person reaches none of its stages and productions.
  const asks = useAtomValue(menuTreeAtom, (tree) => {
    const group = tree.groups.find(({ id }) => id === groupId);
    return group === undefined ? NO_ASKS : accessAsksOf(group);
  });
  const facts = {
    ...useProjectPageFacts(groupId, flow, recipeFailure),
    fixOf: usePlaceFix(groupId),
    // Its production said to be deployed outside Mate: Change, in production's slot.
    outside: useAppOutsideProduction(groupId),
    accessAsks: asks.length === 0 ? undefined : <HiddenEnvironmentAsks hidden={asks} />,
  };
  const groupName = useProjectName(groupId);
  const repos = flow?.repos;
  // Who merges: one read and one write for the row and the section it opens.
  const merging = useAppMergers(groupId);
  const rules = useRepoGovernance(groupId).of;
  const openOnGithub = useMemo(() => openMains(repos, rules), [repos, rules]);
  const setup: ProjectPageSetup = {
    rows: (open) => (
      <>
        <ProjectPeopleRow groupId={groupId} onManage={open.access} />
        <ProjectMergingRow merging={merging} onManage={open.merging} open={openOnGithub} />
        {/* Each code repository and where its code goes; before any, what will stand here. */}
        {groupName === undefined || flow === undefined || repos === undefined ? (
          recipeFailure === undefined ? (
            // Read still, a row's room: come late, it pushed what stands under the card 125 px down.
            <SetupRow busy label="Code" rows surface="project-repositories" wide>
              <div className="flex h-14 items-center px-2">
                <Skeleton className="h-4 w-48" />
              </div>
            </SetupRow>
          ) : null
        ) : (
          <SetupRow label="Code" rows surface="project-repositories" wide>
            <ProjectRepositoryRows groupId={groupId} groupName={groupName} repos={repos} />
          </SetupRow>
        )}
        <ProjectSpendRow appId={groupId} />
      </>
    ),
    access: <ProjectAccess groupId={groupId} />,
    merging: <ProjectMerging merging={merging} open={openOnGithub} />,
  };
  return (
    <ProjectPageBody
      addMateHidden={addMateDoor(groupId).kind === "none"}
      addMateWhy={addMateWhy}
      automated={automated}
      entry={entry}
      facts={facts}
      general={general}
      onAddAutomated={() => addAutomatedMates(groupId)}
      onAddMate={onAddMate}
      props={props}
      setup={setup}
    />
  );
}

/** Where the organization's automated Mates are set up: what they may spend, their model, its key. */
const AUTOMATION_SETTINGS = "/settings/automation" as const;

/**
 * The project's automated Mates, as its Mates' section says them: how many, what the
 * organization's automated Mates spent this month against what they may, the way to Settings ›
 * Automation for an Owner or Admin, and what each spent this month. With none, the section says
 * nothing of them; *Add a Mate* adds one.
 */
function useProjectAutomated(groupId: string): ProjectPageAutomated | undefined {
  const count = useAutomatedMateCount(groupId);
  const shown = count > 0;
  const limits = useOrgTaskSource("hqTaskLimits", shown);
  const spent = useAutomatedSpend(groupId, shown);
  const { automation } = viewerOffers(useZeropsSession());
  if (!shown) return undefined;
  return {
    line: (
      <AutomatedMatesLine
        count={count}
        settings={automation ? <Link to={AUTOMATION_SETTINGS} /> : undefined}
        spend={limits.read.setting.state === "known" ? spendLine(limits.read.setting.held) : null}
      />
    ),
    spentOf: (projectId) => mateSpent(spent, projectId),
  };
}

/**
 * "Ask <Mate> to fix it" on a place that is not well: the person's own Mate in the project they
 * last talked to (`useFixMates`), its composer written with the problem as the menu's chip words it
 * (`fixProblemOf`) — none where the person has no Mate here.
 */
function usePlaceFix(groupId: string): ProjectPageFacts["fixOf"] {
  const fixer = useFixMates({ projectId: groupId, groupId })[0];
  const askToFix = useAskMateToFix();
  if (fixer === undefined) return undefined;
  return (line) => {
    const problem = {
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
  const next = useNextReleaseSummary(groupId);
  const moment = useReleaseMoment();
  const personName = usePersonNames(useAccountOrgId() ?? undefined);
  const live = flow?.releases.find((entry) => entry.standing === "live");
  const release = useReleaseOffer(groupId, flow?.productionRelease);
  const { withheldNotice } = useWithheldStops(environments);
  const firstDeployOf = useStageFirstDeploys(flow);
  const environmentFacts = useApplicationEnvironmentFacts();
  const openAddStage = useOpenAddStage();
  const openStageDetails = useOpenStageDetails();
  const offers = useProjectOffers(groupId);
  const { held: placesHeld, adding } = useEnvironmentCreationActivity();
  const { listing } = useZeropsCandidates();
  const { halfMade, finishing } = useEnvironmentSetup(
    useMemo(() => heldCandidates(listing).rows.map(({ project }) => project.id), [listing]),
  );
  const halfMadeHere = halfMade.filter((entry) => entry.groupId === groupId);
  const production = environments.find((entry) => entry.tier === "production");
  const productionOffer =
    flow === undefined
      ? NO_PRODUCTION_OFFER
      : applicationEnvironments(environmentFacts(groupId, flow)).production;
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
          rollsBackTo:
            release.standing?.inFlight === release.inFlight
              ? release.standing?.rollsBackTo
              : undefined,
        });
  return {
    live:
      live === undefined
        ? undefined
        : {
            tag: live.tag,
            when: moment(live.taggedAt),
            backTo: live.rollbackOf,
            by: live.by === undefined ? undefined : personName(live.by),
          },
    repos: flow?.repos,
    environments,
    next,
    slots,
    release,
    // Only the project's rename or deletion holds an add; a Stage being created holds none.
    addingBlocked: placesHeld.has(groupId),
    addingStage: adding.get(groupId) === "stage",
    onAddStage: () => openAddStage(groupId),
    onStageDetails: (projectId?: string) => openStageDetails(groupId, projectId),
    // Another Stage, its own Zerops project, where HQ offers one and one already stands.
    onAddAnotherStage:
      offers.addStage && environments.some((entry) => entry.tier === "stage")
        ? () => openAddStage(groupId)
        : undefined,
    productionOffer,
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
  groupId,
  undrawn,
  general,
}: {
  readonly groupId: string;
  readonly general: ReactNode;
  /** The tree leaves the project out for good (`ProjectPageSlot.unread`). */
  readonly undrawn: boolean;
}) {
  const groupName = useProjectName(groupId);
  // The page in its own boxes: its header, its main column's place, and its side column, where the
  // environments already read stand.
  return (
    <PageBody data-zerops-surface="project-page">
      <PageHeader title={groupName} />
      {undrawn ? (
        <UndrawnGroupDetail groupId={groupId} />
      ) : (
        <UnreadDetail
          groupId={groupId}
          standIn={
            <Loading label="This project">
              <PageBody>
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-16 w-full" />
              </PageBody>
            </Loading>
          }
        />
      )}
      {general}
    </PageBody>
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

/** How many of the project's Mates are the organization's automated ones (HQ's list). */
function useAutomatedMateCount(groupId: string): number {
  const orgId = useAccountOrgId();
  const members = useProjection(projectMates, orgId === null ? null : { orgId, groupId }, NO_MATES);
  return (members ?? []).filter((member) => member.automated && member.projectId !== null).length;
}

const NO_MATES = Atom.make<ReturnType<typeof projectMates.derive>>(undefined);

/**
 * What the organization's automated Mates spent this month, against its budget where it set one.
 * It says whose: beside this project's Mates and their own months, a bare figure reads as theirs.
 */
function spendLine(limits: {
  readonly spentThisMonthUsd: number;
  readonly monthlyBudgetUsd?: number | null | undefined;
}): string {
  const spent = costWords(limits.spentThisMonthUsd);
  const budget = limits.monthlyBudgetUsd;
  if (budget == null) return `All projects: ${spent} this month`;
  const cap = Number.isInteger(budget) ? `$${String(budget)}` : costWords(budget);
  return `All projects: ${spent} of ${cap} this month${limits.spentThisMonthUsd >= budget ? " · spent" : ""}`;
}

/** Who has access, in the page's Manage access dialog: the project's Access section. */
function ProjectAccess({ groupId }: { readonly groupId: string }) {
  const orgId = useAccountOrgId();
  const accessChanges = useAccessChanges();
  const requests = useReadAccessRequests(true, accessChanges.changes);
  const { shown: repos } = useProjection(
    projectRepositories,
    orgId === null ? null : { orgId, appId: groupId },
    UNREAD_REPOSITORIES,
  );
  return (
    <AccessSection
      accessChanges={accessChanges}
      groupId={groupId}
      repos={repos}
      requests={requests}
    />
  );
}

const NO_ROUTE_NAVIGATION = Atom.make<HqNavigationRead>({
  structure: null,
  organization: null,
  people: {},
  read: "unread",
  refusal: null,
  capped: false,
  unreachable: false,
  slow: false,
  updateRequired: false,
  coreBuild: undefined,
  link: { kind: "unreachable", since: null },
  retrying: false,
});
const NO_ROUTE_ENVIRONMENTS = Atom.make<AppEnvironmentsRead>({
  environments: undefined,
  unread: [],
  jobsWhole: false,
});

function Note({ children }: { readonly children: React.ReactNode }) {
  return (
    <Text render={<p />} variant="description">
      {children}
    </Text>
  );
}

/** What a page says in place of a project it cannot read (`unreadFlowWords`). */
function UnreadNote({ words }: { readonly words: UnreadFlowWords }) {
  if (typeof words === "string") return <Note>{words}</Note>;
  return (
    <div className="flex flex-col gap-0.5">
      <Text render={<p />} variant="heading">
        {words.title}
      </Text>
      <Note>{words.why}</Note>
    </div>
  );
}

/** A page whose flow is not read yet: `standIn` while the app reads it, its own words where nothing will. */
function UnreadDetail({
  groupId,
  standIn,
}: {
  readonly groupId: string;
  readonly standIn: React.ReactNode;
}) {
  const flows = useProjectFlows(useMemo(() => [groupId], [groupId]));
  const words = unreadFlowWords({
    failure: flows.readFailure,
    groupsRead: flows.groupsRead,
    groupKnown: flows.knownGroups.has(groupId),
  });
  if (words !== null) return <UnreadNote words={words} />;
  return standIn;
}
