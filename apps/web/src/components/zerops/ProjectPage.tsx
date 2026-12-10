import { unreadEnvironmentsWords } from "@t3tools/client-runtime/zerops/hq";
import { accessAsksOf, appEnvironments, hqNavigation } from "@t3tools/client-runtime/data";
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
import { useApplicationEnvironmentFacts } from "~/zerops/useAddEnvironment";
import { useOpenAddStage, useOpenPutLive } from "~/zerops/placeSheet";
import { useProjectName } from "~/zerops/projectDoor";
import { useBoardNeedsYou } from "~/zerops/useNeedsYou";
import { unreadFlowWords, type UnreadFlowWords } from "~/zerops/hqRead.logic";
import { NO_MATE_ROWS, rowName } from "~/zerops/mateRowFallback";
import { orgMateRows, projectMates } from "@t3tools/client-runtime/data/projections/mate";
import type { HqNavigationRead, AppEnvironmentsRead } from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { projectRepositories } from "@t3tools/client-runtime/data/projections/project";
import { UNREAD_REPOSITORIES } from "~/zerops/projectDoor";
import { useReadAccessRequests } from "~/zerops/useReadAccessRequests";
import { AccessSection } from "../settingsNext/access/AccessSection";
import { useApplicationPlaces } from "./system/useApplicationPlaces";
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
import { ProjectRepositories } from "./github/GithubRepoRows";
import { ProjectPeopleRow, useAccessChanges, useProjectBuilders } from "./projects/ProjectPeople";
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
import { costWords } from "./projectAutomation/taskBoard.logic";
import { ProjectMerging, ProjectMergingRow } from "./projectMerging/ProjectMerging";
import { openMains } from "./projectMerging/projectMerging.logic";
import { useReleaseOffer } from "./ZeropsReleaseVerb";
import { placeLabel } from "./projects/projectCard.logic";
import { HiddenEnvironmentAsks } from "./projects/ReadAccessRequests";
import { ZeropsProjectsContent } from "./ZeropsProjectsPage";
import { PageHeader } from "../ui/page-header";
import { ProjectReadFailures, useStageFirstDeploys, useWithheldStops } from "./projectStopReads";
import { PAGE, PAGE_COLS, PAGE_MAIN, PAGE_SIDE } from "./project/pageLayout";

/**
 * A project's own page: its header, then what changes day to day — what waits on the person, its
 * places, its Mates, its changes — beside the cards of what is set up once (`ProjectPageBody`). It
 * draws through the overview's flow (`ZeropsProjectsContent`), so a Mate's row, a place and a change
 * are one thing on both, and its dialogs (rename, delete, connect) are the overview's own.
 */
export function ProjectPageContent({
  groupId,
  connectReturned = null,
}: {
  readonly groupId: string;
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
          onAddMate={() => {
            addMate(groupId);
          }}
          props={props}
        />
      ),
      unread: (undrawn: boolean) => <UnreadGroupDetail groupId={groupId} undrawn={undrawn} />,
    }),
    [addMate, groupId],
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
const NO_ASKS: ReadonlyArray<HqHiddenEnvironment> = [];

/** The page once the overview's flow holds the project: its own reads, then its body. */
function ProjectPage<T>({
  groupId,
  entry,
  props,
  addMateWhy,
  onAddMate,
}: {
  readonly groupId: string;
  readonly entry: ProjectsFlowGroup<T>;
  readonly props: ZeropsProjectsFlowProps<T>;
  readonly addMateWhy: string | null;
  readonly onAddMate: () => void;
}) {
  const recipeFailure = useHqAppFailure(groupId);
  // A person who only reads here is offered no Mate to add (`addMateDoor`).
  const addMateDoor = useAddMateDoor();
  // *Add an automated Mate* stands in the Mates' heading line where the menu offers it.
  const addAutomatedMates = useAddAutomatedMates();
  const automatedOffered = addMateDoor(groupId).kind === "offered";
  const automated = useProjectAutomated(
    groupId,
    automatedOffered ? () => addAutomatedMates(groupId) : undefined,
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
    fixOf: usePlaceFix(groupId),
    // Whether its production is deployed outside Mate: the press that says so, on Going live.
    outside: useAppOutsideProduction(groupId),
    accessAsks: asks.length === 0 ? undefined : <HiddenEnvironmentAsks hidden={asks} />,
  };
  const groupName = useProjectName(groupId);
  const repos = flow?.repos;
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
        {groupName === undefined ||
        flow === undefined ||
        repos === undefined ||
        repos.length === 0 ? null : (
          <SetupRow label="Code" rows surface="project-repositories" wide>
            <ProjectRepositories groupId={groupId} groupName={groupName} repos={repos} />
          </SetupRow>
        )}
        <ProjectSpendRow appId={groupId} />
      </>
    ),
    access: <ProjectAccess groupId={groupId} />,
    boardWaiting: useBoardNeedsYou(groupId).length,
    merging: <ProjectMerging ladder={flow?.ladder} merging={merging} open={openOnGithub} />,
  };
  return (
    <ProjectPageBody
      addMateHidden={addMateDoor(groupId).kind === "none"}
      addMateWhy={addMateWhy}
      automated={automated}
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
): ProjectPageAutomated | undefined {
  const pool = useAutomatedMateNames(groupId);
  const shown = pool.length > 0;
  const limits = useOrgTaskSource("hqTaskLimits", shown);
  const spent = useAutomatedSpend(groupId, shown);
  const { automation } = viewerOffers(useZeropsSession());
  if (!shown && onAdd === undefined) return undefined;
  return {
    line: (
      <AutomatedMatesLine
        names={pool}
        onAdd={onAdd}
        settings={shown && automation ? <Link to={AUTOMATION_SETTINGS} /> : undefined}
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
  // HQ no longer says a Mate's Preview on its navigation: the stage slot is always offered.
  const hasMatePreview = false;
  const { workAnswer, workRows } = useApplicationPlaces(groupId);
  const release = useReleaseOffer(groupId, flow?.productionRelease);
  const { withheldNotice } = useWithheldStops(environments);
  const firstDeployOf = useStageFirstDeploys(flow);
  const environmentFacts = useApplicationEnvironmentFacts();
  const openAddStage = useOpenAddStage();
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
    brought: liveBrought(
      { answer: workAnswer, rows: workRows },
      flow?.releases.find((entry) => entry.standing === "live")?.tag,
    ),
    repos: flow?.repos,
    environments,
    hasMatePreview,
    slots,
    release,
    addingBlocked: creationsBlocked.has(groupId),
    onAdd: (tier) => {
      if (tier === "production") openPutLive(groupId);
      else openAddStage(groupId);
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
  groupId,
  undrawn,
}: {
  readonly groupId: string;
  /** The tree leaves the project out for good (`ProjectPageSlot.unread`). */
  readonly undrawn: boolean;
}) {
  const groupName = useProjectName(groupId);
  // The page in its own boxes: its header, its main column's place, and its side column, where the
  // environments already read stand.
  return (
    <div className={PAGE} data-zerops-surface="project-page">
      <PageHeader title={groupName} />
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
        <div className={PAGE_SIDE} />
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

/** The organization's automated Mates on this project, by name: HQ's list, each named by its row. */
function useAutomatedMateNames(groupId: string): ReadonlyArray<string> {
  const orgId = useAccountOrgId();
  const members = useProjection(projectMates, orgId === null ? null : { orgId, groupId }, NO_MATES);
  const mateRows = useProjection(orgMateRows, orgId, NO_MATE_ROWS);
  return useMemo(
    () =>
      (members ?? [])
        .flatMap((member) =>
          member.automated && member.projectId !== null
            ? [rowName(mateRows, member.projectId)]
            : [],
        )
        .sort((a, b) => a.localeCompare(b)),
    [members, mateRows],
  );
}

const NO_MATES = Atom.make<ReturnType<typeof projectMates.derive>>(undefined);

/** What the organization's automated Mates spent this month, against its budget where it set one. */
function spendLine(limits: {
  readonly spentThisMonthUsd: number;
  readonly monthlyBudgetUsd?: number | null | undefined;
}): string {
  const spent = costWords(limits.spentThisMonthUsd);
  const budget = limits.monthlyBudgetUsd;
  if (budget == null) return `${spent} this month`;
  const cap = Number.isInteger(budget) ? `$${String(budget)}` : costWords(budget);
  return `${spent} of ${cap} this month${limits.spentThisMonthUsd >= budget ? " · spent" : ""}`;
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
  slow: false,
  updateRequired: false,
  coreBuild: undefined,
  link: { kind: "unreachable", since: null },
  retrying: false,
});
const NO_ROUTE_ENVIRONMENTS = Atom.make<AppEnvironmentsRead>({
  environments: undefined,
  unread: [],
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
