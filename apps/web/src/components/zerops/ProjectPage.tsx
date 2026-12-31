import { unreadEnvironmentsWords } from "@t3tools/client-runtime/zerops/hq";
import { appEnvironments, hqNavigation, projectPageAhead } from "@t3tools/client-runtime/data";
import { hostTimeZone } from "@t3tools/shared/dateWords";
import {
  applicationEnvironments,
  environmentSlots,
  NO_PRODUCTION_OFFER,
  productionRunsOf,
  releaseContentsSummary,
  releaseMoment,
} from "@t3tools/client-runtime/zerops";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { viewerOffers } from "@t3tools/client-runtime/zerops/teamRoles";
import { Link, useNavigate } from "@tanstack/react-router";
import { useAtomValue } from "@effect/atom-react";
import { useMemo, useState, type ComponentProps } from "react";
import { Settings2Icon } from "lucide-react";
import { placeRowsAtom } from "~/zerops/applicationFlow";
import { useProjection } from "~/zerops/accountData";
import { useAccountOrgId } from "~/zerops/ZeropsAccountData";
import { useAddAutomatedMates, useAddMate } from "~/zerops/newMate";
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
import type { HqNavigationRead, AppEnvironmentsRead } from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { Text } from "../ui/text";
import { useEnvironmentSetup } from "~/zerops/useEnvironmentSetup";
import { useEnvironmentCreationActivity } from "~/zerops/useEnvironmentCreation";
import { useAppOutsideProduction } from "~/zerops/useAppOutsideProduction";
import { useAddMateDoor } from "~/zerops/addMateDoor";
import { Button } from "../ui/button";
import { Loading } from "../ui/loading";
import { Skeleton } from "../ui/skeleton";
import { GitMirrorDialog } from "./GitMirrorDialog";
import { ProjectCode } from "./github/GithubRepoRows";
import { ProjectPeopleSection } from "./project/ProjectPeopleSection";
import { DoorRow, PageRows } from "../settingsNext/pageRows";
import { ProjectPageBody, type ProjectPageFacts } from "./project/ProjectPageBody";
import { useReleaseMoment } from "~/hooks/useHourClock";
import { useNowMs } from "~/zerops/useNowMs";
import { usePersonNames } from "~/zerops/useZeropsMateOwners";
import type {
  ProjectPageSlot,
  ProjectsFlowGroup,
  ZeropsProjectsFlowProps,
} from "./projects/ZeropsProjectsFlow";
import { ProjectSpend } from "./projects/ProjectSpend";
import { useReleaseOffer } from "./ZeropsReleaseVerb";
import { usePlaceFix } from "./projects/usePlaceFix";
import { HiddenPlaceRow } from "./project/HiddenPlaceRow";
import { MovedPlaceRow } from "./project/ProjectPlaceRow";
import { ZeropsProjectsContent } from "./ZeropsProjectsPage";
import { ProjectReadFailures, useStageFirstDeploys, useWithheldStops } from "./projectStopReads";
import { PageBody } from "../ui/page";

/**
 * A project's own page: what waits on the person, its places, its Mates, its designs, then what
 * is set up once — spend, code, who has access — and the way to its settings (`ProjectPageBody`).
 * It draws through the overview's flow (`ZeropsProjectsContent`), so a Mate's row, a place and a
 * change are one thing on both, and its dialogs (connect) are the overview's own.
 */
export function ProjectPageContent({
  requests,
  groupId,
  connectReturned = null,
}: {
  readonly requests: ComponentProps<typeof HiddenPlaceRow>["requests"];
  readonly groupId: string;
  /**
   * Back from GitHub's install page, which the connect dialog left for: it opens again, for the
   * code repository it was open for (`repo`; absent: asked first).
   */
  readonly connectReturned?: { readonly repo?: string | undefined } | null;
}) {
  const orgId = useAccountOrgId();
  // Asked here, before the page's parts are drawn: they show its people and its cost from them.
  const now = useNowMs(false);
  const [openedAt] = useState(now);
  useProjection(
    projectPageAhead,
    orgId === null ? null : { orgId, appId: groupId, openedAt, timeZone: hostTimeZone() },
    NONE_PLACED,
  );
  const groupName = useProjectName(groupId);
  const [mirroring, setMirroring] = useState(connectReturned !== null);
  // The New Mate dialog over this page, as from every "Add a Mate" (`ZeropsNewMateHost`).
  const addMate = useAddMate();
  const project = useMemo(
    (): ProjectPageSlot => ({
      groupId,
      render: ({ entry, props, addMateWhy }) => (
        <ProjectPage
          requests={requests}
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
    [addMate, groupId, requests],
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
const NONE_PLACED = Atom.make<ReadonlyArray<string>>([]);
const NO_ASKER = { kind: "none" } as const;

/** The page once the overview's flow holds the project: its own reads, then its body. */
function ProjectPage<T>({
  requests,
  groupId,
  entry,
  props,
  addMateWhy,
  onAddMate,
}: {
  readonly requests: ComponentProps<typeof HiddenPlaceRow>["requests"];
  readonly groupId: string;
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
  // Settings › Automation, for an Owner or Admin: what automated Mates may spend, their model.
  const { automation } = viewerOffers(useZeropsSession());
  const { flows } = useProjectFlows(useMemo(() => [groupId], [groupId]));
  const flow = flows.get(groupId);
  const facts = {
    ...useProjectPageFacts(groupId, flow, recipeFailure),
    fixOf: usePlaceFix(groupId),
    // Its production said to be deployed outside Mate: Change, in production's slot.
    outside: useAppOutsideProduction(groupId),
    hidden: useAtomValue(placeRowsAtom(groupId, NO_ASKER))
      .rows.filter((row) => row.hidden)
      .map((row) => ({
        kind: "hidden" as const,
        id: row.id,
        tier: row.kind,
        row:
          row.movedAway === true && row.kind !== "dev" ? (
            <MovedPlaceRow kind={row.kind} title={row.name} />
          ) : (
            <HiddenPlaceRow requests={requests} row={row} />
          ),
      })),
  };
  const groupName = useProjectName(groupId);
  // The repositories the Mates' open changes touch, once the project's changes are read.
  const changedRepos = useMemo(
    () =>
      new Set(
        flow?.changesKnown === true
          ? flow.pullRequests.flatMap((pull) => pull.repos.map(({ repo }) => repo))
          : [],
      ),
    [flow],
  );
  return (
    <ProjectPageBody
      addMateHidden={addMateDoor(groupId).kind === "none"}
      addMateWhy={addMateWhy}
      after={
        <>
          <ProjectSpend appId={groupId} />
          {recipeFailure !== undefined && flow?.repos === undefined ? null : (
            <ProjectCode
              changed={changedRepos}
              groupId={groupId}
              groupName={groupName}
              repos={flow?.repos}
            />
          )}
          <ProjectPeopleSection groupId={groupId} />
          {/* Its name, how changes move, its deletion: the project's own page of settings. */}
          <PageRows>
            <DoorRow
              icon={<Settings2Icon />}
              link={
                <Link
                  params={{ groupId }}
                  search={{ tab: "settings" }}
                  to="/group/$groupId/settings"
                />
              }
              title="Project settings"
            />
          </PageRows>
        </>
      }
      automation={automation ? <Link to={AUTOMATION_SETTINGS} /> : undefined}
      entry={entry}
      facts={facts}
      onAddAutomated={() => addAutomatedMates(groupId)}
      onAddMate={onAddMate}
      props={props}
    />
  );
}

/** Where the organization's automated Mates are set up: what they may spend, their model, its key. */
const AUTOMATION_SETTINGS = "/settings/automation" as const;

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
            when: moment(releaseMoment(live)),
            backTo: live.rollbackOf,
            by: live.by === undefined ? undefined : personName(live.by),
          },
    repos: flow?.repos,
    environments,
    slots,
    release,
    // Only the project's rename or deletion holds an add; a Stage being created holds none.
    addingBlocked: placesHeld.get(groupId),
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
}: {
  readonly groupId: string;
  /** The tree leaves the project out for good (`ProjectPageSlot.unread`). */
  readonly undrawn: boolean;
}) {
  // The page in its own boxes, as it will stand: the app's bar names the project.
  return (
    <PageBody data-zerops-surface="project-page">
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
  writesHeld: false,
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
