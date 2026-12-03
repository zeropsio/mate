import { Failure } from "~/components/ui/failure";
import { keyRenewPress } from "~/zerops/renewDeployKey.logic";
import type { RunningLine } from "@t3tools/client-runtime/zerops/activity/runningNow";
import { useEnvironmentDeployHeld, useEnvironmentDeployOffer } from "../../zerops/useChangeOffers";
import { GitStopDetailPage, ProductionRemoval } from "./GitStopDetail";
import { PlaceAddressesPanel } from "./addresses/AddressesSheetContainer";
import { HqEnvironmentId, type ProjectId } from "@t3tools/contracts";
import { unreadEnvironmentsWords } from "@t3tools/client-runtime/zerops/hq";
import {
  appEnvironments,
  hqNavigation,
  environmentById,
  NOT_READ_INVENTORY,
  type VaultView,
} from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import * as Schema from "effect/Schema";
import * as Option from "effect/Option";
import { useProjection } from "~/zerops/accountData";
import { useReleaseOffer, type ReleaseOffer } from "./ZeropsReleaseVerb";
import { usePublicAccess } from "~/zerops/usePublicAccess";
import { useProjectRoleOffers } from "~/zerops/usePlatformCapabilities";
import { StopVaultDrawer } from "./vault/StopVault";
import { useProjectVault } from "./vault/VaultPanelContainer";
import { vaultOverview } from "./vault/vaultOverview.logic";
import { useAccountOrgId } from "~/zerops/ZeropsAccountData";
import { StopPublicAccessStatus } from "./StopPublicAccess";
/**
 * A project group's page, and one stop's, in place of the thread.
 *
 * The left menu draws a project as a timeline of where work *is*. These are
 * the same drawing with room: the group's over *time*, a stop's around the one
 * commit it happens to be running. They mount under the chat layout and stand
 * in the frame /zerops stands in, so the menu stays put and only the pane changes —
 * "I imagine the group and the prod/stage detail to be in place of the chat"
 * (the owner, 2026-09-19).
 *
 * The flow is the application's, read while the page is drawn (`projectFlows`),
 * and history summaries use recorded domain rows. Commit comparisons are requested only after
 * the person expands a release (`useReleaseComparisons`).
 *
 * Structural only — what a row says is `projectFlow.ts`'s and
 * `groupHistory.ts`'s (rule R5).
 */
import { StopReadAgain } from "./StopReadAgain";
import { StopTierStops } from "./StopTierStops";
import {
  cannotTellWhatRuns,
  flowStandingLine,
  type FlowPullRequest,
  flowVerbKey,
  flowVerbLabel,
  carriedReads,
  movedCommits,
  movedCount,
  releaseTagsByCommit,
  type MovedCommits,
  type ZeropsPublicRoute,
  type CanonicalEnvironmentRow as EnvironmentRow,
  type CompareRead,
  type FlowReleaseRow,
  type GroupEnvironmentRowInput,
  type GroupEnvironmentTier,
  type ZeropsEnvironmentRole,
  sameCommit,
} from "@t3tools/client-runtime/zerops";
import {
  DEPLOYS_ASIDE,
  earlierReleasesLabel,
  notInZerops,
  releaseNotCreated,
  releasesNotDeployed,
  serviceRows,
  rowsRunningAgain,
  stopFailedDeploys,
  stopKeyGap,
  stopTierStops,
  stopVerdict,
  stopView,
  type StopFailedDeploy,
  type StopServiceRow,
  type StopTierStop,
  type StopVerdict,
  type StopView,
} from "@t3tools/client-runtime/zerops/flow";
import { useCallback, useMemo, useState } from "react";

import type { HqDeployAnswer } from "@t3tools/shared/hqDeploys";

import { formatRelativeTimeLabel } from "../../timestampFormat";
import { useFlowVerbs, type FlowVerbOutcome } from "~/zerops/flowVerbs";
import {
  useFlowNavigation,
  useMateNames,
  useProjectFlows,
  useStopDeploymentsShown,
} from "~/zerops/projectFlows";
import { useKeepDeployKeyOffer } from "~/zerops/useChangeOffers";
import { useDeployKeyRenewal, type DeployKeyRenewal } from "~/zerops/useEnvironmentOperation";
import { useRunningNow } from "~/zerops/activity/useRunningNow";
import { useOpenReview } from "~/zerops/review";
import { useReleaseComparisons, type ComparedCommits } from "~/zerops/useReleaseComparisons";
import { useHqAppDetail, useHqAppFailure } from "~/zerops/useHqAppDetail";
import { type ZeropsHistoryState } from "~/zerops/useRepositoryHistory";
import { Card } from "~/components/ui/card";
import { EmptyState } from "~/components/ui/empty";
import { Button } from "../ui/button";
import { useAddressesSheet } from "~/zerops/addressesSheet";
import { useProjectSitesOfGroup } from "~/components/zerops/projectPartsShown";
import { placeLineAddress } from "./system/PlaceLine.logic";
import { Skeleton } from "../ui/skeleton";
import { AccessUnread } from "./projects/ProjectAccessTable";
import { usePlaceAccessPeople } from "./projects/ProjectPeople";
import type { AccessTableView, columnPeople } from "./projects/accessTable.logic";
import { possessive } from "./MatePanelPlaces.logic";
import { Link } from "@tanstack/react-router";
import { ZeropsRoleTag } from "./ZeropsEnvironmentRow";
import { ZeropsHistoryView, type HistoryChange, type HistoryNames } from "./ZeropsHistoryView";
import { MateFace, VerdictPanel, VerdictPanelWaiting } from "./primitives";
import { ZeropsDeployAnswer } from "./ZeropsDeployAnswer";
import { deployAnswerSaid, unverifiedStops } from "@t3tools/client-runtime/zerops/hq";
import type { HqProblem } from "@t3tools/shared/hqProblems";
import { HqProblems } from "./review/HqProblems";
import {
  ReleaseList,
  ReleaseListFoot,
  ReleaseRowsWaiting,
  ZeropsReleaseRows,
} from "./ZeropsReleaseRows";
import { RecordedStageHistory, type RecordedStageHistoryProps } from "./RecordedStageHistory";
import { ZeropsStopMenu } from "./ZeropsStopMenu";
import { useEnableRoute } from "~/zerops/useEnableRoute";
import {
  findInventoryProjectRef,
  useInventoryRead,
  withheldProjectNotice,
} from "~/zerops/inventoryContext";
import { useStopServices } from "~/zerops/accountForge";
import { unreadFlowWords, type UnreadFlowWords } from "~/zerops/hqRead.logic";
import type { ZeropsServiceRow } from "@t3tools/client-runtime/zerops/serviceMap";
import {
  PlaceAddressCard,
  PlaceMissingService,
  PlaceServiceTable,
  PlaceServicesWaiting,
  type StopDeployAgain,
} from "./place/PlaceServices";
import { PlaceAccessCard } from "./place/PlaceAccess";
import { PlaceDoors } from "./place/PlaceDoors";
import { PlaceNextCard, PlaceNextRelease } from "./place/PlaceNext";
import { PlaceVaultCard } from "./place/PlaceVaultCard";
import { usePlaceServiceMap } from "./place/usePlaceServiceMap";
import {
  placeServiceTable,
  placeTitle,
  environmentTitle,
  rollBackTarget,
} from "./place/place.logic";

import type { CardReady, PlaceLine as PlaceLineData } from "./projects/projectCard.logic";
import {
  changesFrom,
  changesOfRelease,
  changesWaitingForRelease,
  changesWaitingForStage,
  createsFirstLine,
  laterChangesLine,
  NO_PLACE,
  placeAbsent,
  placeFixProblem,
  placeHeaderLine,
  stageNextTitle,
} from "./place/placePage.logic";
import { useZeropsReviewMates } from "~/zerops/useZeropsReviewMates";
import { usePersonNames } from "~/zerops/useZeropsMateOwners";
import { useFixMates } from "~/zerops/fixMates";
import { useAskMateToFix, type FixProblem } from "~/zerops/fixRequest";
import {
  ChangeList,
  ChangeRow,
  changeRowLine,
  PlaceLine,
  readyOfFlow,
  RunningNow,
  useApplicationPlaces,
  usePageTrail,
  type Crumb,
} from "./system";
import {
  DetailShell,
  NO_ROUTE_ENVIRONMENTS,
  NO_ROUTE_NAVIGATION,
  Note,
  ProjectReadFailures,
  StopVerdictStandIn,
  UNREAD_DEPLOYMENT,
  UnreadDetail,
  UnreadNote,
  ZeropsRuntimeStops,
  runtimeStopsOf,
  useGroupName,
  useRuntimeStops,
  useStageFirstDeploys,
  useWithheldStops,
} from "./ZeropsGroupDetail";
import { Text } from "~/components/ui/text";
import { SectionHeader } from "~/components/ui/section";

/** Every environment of a group, by the sha it runs, whole or short as its version name spells it. */
function deployedShas(environments: ReadonlyArray<EnvironmentRow>): ReadonlyMap<string, string> {
  const deployed = new Map<string, string>();
  for (const environment of environments) {
    const sha = environment.version.sha;
    if (sha !== undefined) deployed.set(environment.name, sha);
  }
  return deployed;
}

/** What a history may call a Mate: its name rather than its bot login. */
function useHistoryNames(): HistoryNames {
  const mateNames = useMateNames();
  return useMemo(() => ({ mateNames }), [mateNames]);
}

const NO_ROUTE_ENVIRONMENT = Atom.make(undefined);

const decodeEnvironmentId = Schema.decodeUnknownOption(HqEnvironmentId);

/** The bookmark names an HQ environment; only its resolved Zerops target opens project readers. */
export function ZeropsStopDetailPage({
  groupId,
  environmentId,
  inline,
}: {
  readonly groupId: string;
  readonly environmentId: string;
  readonly inline?: boolean | undefined;
}) {
  const orgId = useAccountOrgId();
  const id = Option.getOrUndefined(decodeEnvironmentId(environmentId));
  const key = orgId === null ? null : { orgId, appId: groupId };
  const environment = useProjection(
    environmentById,
    key === null || id === undefined ? null : { ...key, id },
    NO_ROUTE_ENVIRONMENT,
  );
  const read = useProjection(appEnvironments, key, NO_ROUTE_ENVIRONMENTS);
  const inventory = useInventoryRead() ?? NOT_READ_INVENTORY;
  const navigation = useProjection(hqNavigation, orgId, NO_ROUTE_NAVIGATION);
  const status = useFlowNavigation(orgId);
  const unread = unreadFlowWords({
    failure: status.readFailure,
    groupsRead: status.groupsRead,
    groupKnown: status.knownGroups.has(groupId),
  });
  const trail = usePageTrail({
    project: { groupId, name: navigation?.structure?.apps.find((app) => app.id === groupId)?.name },
    here:
      environment === undefined ? undefined : environmentTitle(environment.tier, environment.name),
  });
  // A Git place's line, as every surface says it: production's one, or the stage of its name.
  const places = useApplicationPlaces(groupId).places;
  if (environment?.target.kind === "zerops") {
    const notice = withheldProjectNotice(
      inventory,
      environment.target.projectId,
      environment.tier === "production" ? "Production" : "Stage",
    );
    if (notice !== null) {
      return (
        <DetailShell
          inline={inline}
          title={environmentTitle(environment.tier, environment.name)}
          trail={trail}
        >
          <Note>{notice}</Note>
        </DetailShell>
      );
    }
    return (
      <>
        <ZeropsProjectStopDetailPage
          groupId={groupId}
          inline={inline}
          key={environment.target.projectId}
          projectId={environment.target.projectId}
        />
        {inline && environment.tier === "production" ? (
          <div className="grid gap-3 has-[>div:empty]:hidden">
            <SectionHeader title="Danger zone" />
            <div className="grid justify-items-start">
              <ProductionRemoval appId={groupId} environmentId={environment.id} />
            </div>
          </div>
        ) : null}
      </>
    );
  }
  const note = unreadEnvironmentsWords(read.unread) ?? unread;
  const gitPlaceLine =
    environment === undefined
      ? undefined
      : places.find(
          (line) =>
            line.projectId === environment.id ||
            (line.git !== undefined &&
              line.kind === environment.tier &&
              (environment.tier === "production" || line.name === environment.name)),
        );
  if (environment === undefined) {
    return (
      <ZeropsUnresolvedStopDetailPage
        groupId={groupId}
        inline={inline}
        environmentId={environmentId}
        environmentsTold={read.environments !== undefined}
        groupName={navigation?.structure?.apps.find((app) => app.id === groupId)?.name}
        note={note}
      />
    );
  }
  return (
    <DetailShell
      inline={inline}
      summary={
        gitPlaceLine === undefined ? undefined : <PlaceLine density="header" line={gitPlaceLine} />
      }
      title={environmentTitle(environment.tier, environment.name)}
      trail={trail}
    >
      <GitStopDetailPage
        appId={groupId}
        environment={{ ...environment, target: environment.target }}
      />
      {note !== null ? <UnreadNote words={note} /> : null}
    </DetailShell>
  );
}

/** Legacy bookmarks still show placed runtime facts while HQ has no environment identity. */
function ZeropsUnresolvedStopDetailPage({
  groupId,
  environmentId,
  environmentsTold,
  groupName,
  note,
  inline,
}: {
  readonly groupId: string;
  readonly environmentId: string;
  /** HQ told the project's environments, none of them this address's. */
  readonly environmentsTold: boolean;
  readonly groupName: string | undefined;
  readonly note: UnreadFlowWords | null;
  readonly inline?: boolean | undefined;
}) {
  const inventory = useInventoryRead() ?? NOT_READ_INVENTORY;
  const stops = runtimeStopsOf(groupId, inventory.projects, undefined).filter(
    (stop) => stop.projectId === environmentId,
  );
  const deployments = useStopDeploymentsShown(stops.map((stop) => stop.projectId));
  const trail = usePageTrail({ project: { groupId, name: groupName }, here: stops[0]?.name });
  const absent = placeAbsent({
    environmentsTold,
    inventoryRead: !inventory.isLoading,
    legacyStops: stops.length,
  });
  const shown = note ?? (absent ? NO_PLACE : null);
  return (
    <DetailShell inline={inline} title={stops[0]?.name} trail={trail}>
      {shown !== null ? <UnreadNote words={shown} /> : <StopVerdictStandIn />}
      <ZeropsRuntimeStops stops={stops} deployments={deployments} />
    </DetailShell>
  );
}

/**
 * The repository a stop's page reads its history from: none where the grant withholds the stop,
 * so its page names no commit of it and links none into the Git browser.
 */
export function stopRepository(
  withheld: string | null,
  stop: { readonly versionRepository: string | undefined } | undefined,
): string | undefined {
  return withheld === null ? stop?.versionRepository : undefined;
}

function ZeropsProjectStopDetailPage({
  groupId,
  projectId,
  inline,
}: {
  readonly groupId: string;
  readonly projectId: ProjectId;
  readonly inline?: boolean | undefined;
}) {
  const recipeFailure = useHqAppFailure(groupId);
  // Whether HQ has answered the application's detail (its recipe, its releases), or said why not.
  const hqDetail = useHqAppDetail(groupId);
  const hqAnswered =
    hqDetail.read === "read" ||
    hqDetail.failure !== null ||
    hqDetail.reconnecting ||
    hqDetail.unavailableReason !== undefined;
  // The environment's vault beside its page, where the account reads its organization.
  const orgId = useAccountOrgId();
  // HQ's findings on the application: navigation re-reads them on the commit that writes or
  // clears one, and says `[]` once none is left.
  const appProblems = useProjection(hqNavigation, orgId, NO_ROUTE_NAVIGATION)?.structure?.apps.find(
    (app) => app.id === groupId,
  )?.problems;
  // Closed on every place's page as it opens: the drawer is this page's, never carried across.
  const [vaultOpen, setVaultOpen] = useState(false);
  // Its vault as the drawer reads it, held while the page is drawn: the aside's card says it at a
  // glance. Only where the drawer is offered, and for this one project.
  const vaultView = useProjectVault(orgId === null ? null : projectId);
  const { flows } = useProjectFlows(useMemo(() => [groupId], [groupId]));
  const flow = flows.get(groupId);
  const deployments = useStopDeploymentsShown();
  const verbs = useFlowVerbs();
  const runtimeStops = useRuntimeStops(groupId).filter((entry) => entry.projectId === projectId);
  const stop = flow?.environments.find(
    (entry) => entry.target.kind === "zerops" && entry.target.projectId === projectId,
  );
  const declared = flow?.environmentInputs.find(
    (entry) => entry.target.kind === "zerops" && entry.target.projectId === projectId,
  );
  // A stop whose project the grant withholds draws nothing of it (DESIGN §3.4),
  // nor marks what it runs in another stop's history, and reads nothing its
  // repository and commit address.
  const { withheldNotice, shown } = useWithheldStops(flow?.environments);
  const withheld = withheldNotice(projectId);
  const repo = stopRepository(withheld, stop);
  const deployed = useMemo(() => deployedShas(shown), [shown]);
  const stage = stop?.tier === "stage";
  const production = stop?.tier === "production";
  // Only a stage draws its deploys: a production moves by release, and its
  // releases are the list it is read by.
  const history: ZeropsHistoryState = { kind: "read", commits: [], total: 0 };
  const [expandedReleases, setExpandedReleases] = useState<ReadonlySet<string>>(() => new Set());
  const onReleaseExpanded = (tag: string, open: boolean) =>
    setExpandedReleases((current) => {
      const next = new Set(current);
      if (open) next.add(tag);
      else next.delete(tag);
      return next;
    });
  const mainHead =
    repo === undefined
      ? undefined
      : (flow?.repos?.find(({ name }) => name === repo)?.mainHead ?? undefined);
  const tags = useReleaseTags(flow?.releases);
  const openChange = useOpenChange(groupId, repo);
  // Whose press each open change waits for where the application limits who merges.
  const openCarried = useOpenCarriedChange(groupId);
  const carried = useStopCarried(
    groupId,
    flow?.releases,
    production && withheld === null ? declared?.services : undefined,
    expandedReleases,
  );
  const release = useReleaseOffer(groupId, flow);
  const openReview = useOpenReview();
  const stopGroupName = useGroupName(groupId);
  const pageTitle =
    stop === undefined ? runtimeStops[0]?.name : placeTitle(stop.name, stop.tier).title;
  const trail = usePageTrail({ project: { groupId, name: stopGroupName }, here: pageTitle });
  const names = useHistoryNames();
  // The place's line as the overview, the project page and the menu say it.
  const places = useApplicationPlaces(groupId).places;
  // Lines carry the HQ environment, as the place's route does: never its Zerops project.
  const placeLine =
    stop === undefined ? undefined : places.find((entry) => entry.projectId === stop.id);
  // Who the next changes are from: each Mate's name and face, as the left menu draws them.
  const mates = useZeropsReviewMates(groupId);
  const personName = usePersonNames(orgId ?? undefined);
  // Who a failure here is offered to: the person's own Mate in the project, used last first.
  const [fixer] = useFixMates({ projectId, groupId });
  const askMateToFix = useAskMateToFix();
  const publicAccess = usePublicAccess(projectId);
  const { manageAddresses } = useProjectRoleOffers(projectId);
  // Who reaches the place, for the aside's card; its names are the project page's.
  const access = usePlaceAccessPeople({
    projectId,
    kind: stop?.tier ?? "production",
    name: stop?.name,
  });
  const routes = publicAccess.routes;
  const offers = publicAccess.offers;
  const route = useEnableRoute();
  const inventory = useInventoryRead();
  const platform = useStopServices(
    withheld === null && inventory !== null ? findInventoryProjectRef(inventory, projectId) : null,
  );
  // Every service the place runs, with its use and its last day, for the services table.
  const serviceMap = usePlaceServiceMap(withheld === null ? projectId : undefined);
  const runningNow = useRunningNow(withheld === null ? projectId : undefined);
  // Only a countdown reads the clock, and nothing here counts down: the time
  // the page was first drawn is enough, as it is for the left menu's rows.
  const [nowMs] = useState(Date.now);
  // Where a stage that runs nothing stands on its first deploy, as its cell and the menu say it.
  const firstDeployOf = useStageFirstDeploys(flow);
  const firstDeploy = stop?.tier === "stage" ? firstDeployOf(projectId) : undefined;
  // The services its tier declares and Zerops does not have there.
  const missing =
    declared === undefined || withheld !== null
      ? NOTHING_MISSING
      : notInZerops({ recipeServices: declared.recipeServices, platform });
  // Production's release that put nothing live because a service it needs was not created.
  const notCreated =
    flow === undefined || stop === undefined || declared === undefined || withheld !== null
      ? undefined
      : releaseNotCreated({
          tier: stop.tier,
          releases: flow.releases,
          services: declared.services,
          creationFailures: declared.creationFailures,
          missing,
        });
  // A withheld stop lists no service, so no build of one is read either.
  const services =
    declared === undefined || withheld !== null
      ? NO_SERVICE_ROWS
      : serviceRows({
          environment: declared.environment,
          services: declared.services,
          platform,
          mainHead: stage ? mainHead : undefined,
          routes,
          offers,
          nowMs,
          age: formatRelativeTimeLabel,
          firstDeploy,
          notCreated: notCreated?.tag,
        });
  const failedDeploys =
    flow === undefined || stop === undefined
      ? NO_FAILED_DEPLOYS
      : stopFailedDeploys({ tier: stop.tier, rows: services, releases: flow.releases });
  // *Run again* asks HQ, by its rule for who develops the application.
  const mayRunAgain = useEnvironmentDeployOffer()(projectId);
  // A production's, where the project limits who merges: held, saying who releases.
  const runAgainHeld = useEnvironmentDeployHeld()(projectId);
  const mayKeepKey = useKeepDeployKeyOffer();
  // The place's deploy key, renewed from its own sentence: the release sheet's verb, here.
  const renewKey = useDeployKeyRenewal(
    declared === undefined ? undefined : { appId: groupId, projectId, name: declared.environment },
  );
  // Why HQ refused the last *Run again*, until another is pressed.
  const [runAgainRefused, setRunAgainRefused] = useState<string | null>(null);
  // What HQ answered of the deploys the last verb pressed here asked for.
  const [deployAnswer, setDeployAnswer] = useState<HqDeployAnswer | undefined>(undefined);
  /** A verb pressed here, its refusal or its deploys said until the next. */
  const said = (asked: Promise<FlowVerbOutcome>) => {
    setRunAgainRefused(null);
    setDeployAnswer(undefined);
    void asked.then((outcome) => {
      setRunAgainRefused(outcome.ok ? null : outcome.reason);
      setDeployAnswer(outcome.ok ? outcome.deploys : undefined);
    });
  };

  if (flow === undefined || stop === undefined) {
    return (
      <DetailShell inline={inline} title={pageTitle} trail={trail}>
        <UnreadDetail groupId={groupId} standIn={<StopVerdictStandIn />} />
        <ZeropsRuntimeStops stops={runtimeStops} deployments={deployments} />
      </DetailShell>
    );
  }
  if (withheld !== null) {
    return (
      <DetailShell inline={inline} title={environmentTitle(stop.tier, stop.tier)} trail={trail}>
        <Note>{withheld}</Note>
      </DetailShell>
    );
  }

  const deployment = deployments.get(projectId) ?? UNREAD_DEPLOYMENT;
  const view = stopView({ deployment, row: stop, nowMs });
  const live = flow.releases.find((entry) => entry.standing === "live");
  const releasingTag = flow.release.inFlight ?? (release.releasing ? release.tag : undefined);
  const releasedAge = live?.taggedAt === undefined ? "" : formatRelativeTimeLabel(live.taggedAt);
  // One failed part is asked again from the verdict; several, each from its own row. None of a
  // release whose services were not created: HQ would deploy the part without them.
  const askedAgain = notCreated === undefined ? failedDeploys : NO_FAILED_DEPLOYS;
  const redeploy = askedAgain.length === 1 ? askedAgain[0]?.redeploy : undefined;
  // How many changes production lacks, at least that many where HQ stopped counting.
  const notLive =
    flow.release.summary === undefined
      ? movedCount(flow.release.contents)
      : { count: flow.release.summary.total, atLeast: flow.release.summary.atLeast };
  const verdict = stopVerdict({
    tier: stop.tier,
    view,
    releasing: releasingTag,
    failed: failedDeploys.map((entry) => ({ ...entry, mayRunAgain })),
    waiting: notLive.count,
    waitingAtLeast: notLive.atLeast,
    changeCount: flow.release.summary?.changeCount,
    waitingUnread: flow.release.summaryRead === "pending",
    untold: production ? flow.release.untold : NO_UNTOLD,
    release,
    releasedAge: releasedAge.length === 0 ? undefined : releasedAge,
    since: view.activatedAt === null ? undefined : formatRelativeTimeLabel(view.activatedAt),
    atMainHead: stage && sameCommit(view.version?.sha, mainHead),
    keyGap:
      declared === undefined
        ? undefined
        : withRenewal(
            stopKeyGap({ ...declared, mayKeep: mayKeepKey(projectId), project: stop.name }),
            renewKey.onRenew !== undefined,
          ),
    firstDeploy,
    notCreated,
  });
  // The changes that go next. While a release is on its way, the ones it carries; what merged
  // after it waits for the next and is only counted.
  const waitingChanges = !flow.changesKnown
    ? NO_CHANGES
    : production
      ? // Until HQ answers the releases, every merged change would read as waiting.
        flow.releasesKnown
        ? changesWaitingForRelease(flow.merged, flow.releases)
        : NO_CHANGES
      : flow.ladder.mainStages.some(({ id }) => id === stop.id)
        ? changesWaitingForStage(flow.pullRequests)
        : NO_CHANGES;
  const onItsWay =
    !production || releasingTag === undefined
      ? undefined
      : changesOfRelease(
          waitingChanges,
          flow.releases.find((entry) => entry.tag === releasingTag),
        );

  return (
    <>
      <StopPublicAccessStatus access={publicAccess} />
      <ZeropsStopPane
        access={access}
        inline={inline}
        addresses={
          inline && orgId !== null ? (
            <PlaceAddressesPanel
              readOnly={!manageAddresses}
              target={{ orgId, projectId, groupId }}
            />
          ) : undefined
        }
        groupName={stopGroupName}
        platformServices={serviceMap.rows}
        usageRead={serviceMap.usageRead}
        vault={
          inline || orgId === null
            ? undefined
            : { orgId, open: vaultOpen, onOpenChange: setVaultOpen, view: vaultView }
        }
        onManageAddresses={
          inline || orgId === null || !manageAddresses
            ? undefined
            : () => {
                useAddressesSheet.getState().open({ orgId, projectId, groupId });
              }
        }
        offerAddressSetup={
          stage && publicAccess.state === "ready" && publicAccess.pending.length === 0
        }
        readAgain={<StopReadAgain projectId={projectId} />}
        runningNow={runningNow}
        readFailures={
          <ProjectReadFailures recipe={recipeFailure} comparison={flow.release.comparisonFailure} />
        }
        carried={carried}
        onReleaseExpanded={onReleaseExpanded}
        recordedHistory={
          stage && repo !== undefined
            ? {
                repo: { appId: groupId, repo },
                changes: flow.changesKnown
                  ? flow.merged.filter((change) => change.repository === repo)
                  : undefined,
                publication: flow.repos?.find((entry) => entry.name === repo),
              }
            : undefined
        }
        trail={trail}
        line={placeLine}
        releasing={production ? releasingTag : undefined}
        deployFailed={failedDeploys.length > 0}
        ready={production ? readyOfFlow(flow) : undefined}
        releasesNotDeployed={
          production && declared !== undefined
            ? releasesNotDeployed({
                releases: flow.releases,
                failures: declared.releaseFailures,
                services: declared.services,
              })
            : undefined
        }
        nextChanges={onItsWay?.carried ?? waitingChanges}
        laterChanges={onItsWay?.later}
        releasesRead={flow.releasesKnown ? "known" : hqAnswered ? "unanswered" : "reading"}
        servicesRead={platform.state !== "unread" && platform.state !== "reading" && hqAnswered}
        faces={(mateProjectId) => {
          const mate = mates.get(mateProjectId);
          return mate === undefined ? undefined : (
            <MateFace shape={mate.shape} size={20} state="idle" tint={mate.tint} />
          );
        }}
        mateName={(mateProjectId) => mates.get(mateProjectId)?.name}
        onOpenPull={(pull, from) => {
          openReview(
            { kind: "change", groupId, repository: pull.repository, number: pull.number },
            { from },
          );
        }}
        liveBy={live?.by === undefined ? undefined : personName(live.by)}
        askToFix={
          fixer === undefined
            ? undefined
            : {
                mateName: fixer.name,
                onAsk: (problem) => {
                  askMateToFix(fixer.mateProjectId, problem);
                },
              }
        }
        deployed={deployed}
        enablingServiceId={route.enablingServiceId}
        history={history}

        groupId={groupId}
        names={names}
        onEnableRoute={(serviceId) => {
          void route.enable(projectId, serviceId);
        }}
        onOpenCarriedChange={openCarried}
        onOpenChange={openChange}
        onRollBack={(tag, from) => {
          openReview({ kind: "rollback", groupId, tag }, { from });
        }}
        pending={verbs.pending}
        release={release}
        releases={production ? flow.releases : NO_RELEASES}
        repo={repo}
        routeTrouble={route.trouble}
        routes={routes}
        deployAgain={
          mayRunAgain
            ? {
                running: (service) =>
                  verbs.pending.has(flowVerbKey({ kind: "redeploy", groupId, projectId, service })),
                onDeployAgain: (again) => said(verbs.redeploy(flow, projectId, again)),
              }
            : undefined
        }
        addService={
          // HQ adds a service to a production only by a release: never offered there.
          mayRunAgain && !production
            ? {
                running: (service) =>
                  verbs.pending.has(
                    flowVerbKey({ kind: "add-service", groupId, projectId, service }),
                  ),
                onAdd: (service) => said(verbs.addService(flow, projectId, service)),
              }
            : undefined
        }
        notInZerops={missing}
        tierStops={
          declared === undefined || withheld !== null
            ? undefined
            : stopTierStops({ tierStops: declared.tierStops, platform })
        }
        stopsUnverified={unverifiedStops(appProblems, projectId)}
        deployAnswer={deployAnswer}
        runAgain={
          redeploy === undefined || (!mayRunAgain && runAgainHeld === undefined)
            ? undefined
            : {
                running: verbs.pending.has(
                  flowVerbKey({ kind: "redeploy", groupId, projectId, service: redeploy.service }),
                ),
                refused: runAgainRefused,
                held: runAgainHeld,
                onRunAgain: () => said(verbs.redeploy(flow, projectId, redeploy)),
              }
        }
        services={
          declared === undefined ||
          !flow.recipeRead ||
          platform.state !== "known" ||
          platform.coverage !== "complete"
            ? undefined
            : rowsRunningAgain(services, askedAgain)
        }
        stop={stop}
        tags={tags}
        renewKey={renewKey}
        trouble={verbs.trouble}
        verdict={verdict}
        view={view}
        untold={production ? flow.release.untold : NO_UNTOLD}
        waiting={
          production
            ? {
                commits:
                  onItsWay !== undefined
                    ? onItsWay.unlisted.map((subject) => ({ subject }))
                    : flow.release.summary?.changeCount !== undefined
                      ? flow.release.summary.subjects.map((subject) => ({ subject }))
                      : [],
                total: notLive.count,
                changeCount: flow.release.summary?.changeCount,
                atLeast: notLive.atLeast,
              }
            : NOTHING_WAITING
        }
      />
    </>
  );
}

/** A commit merged to `main` and not in front of people yet. */
interface WaitingCommit {
  readonly sha?: string;
  readonly subject: string;
}

/**
 * What `main` has that a production does not: the commits HQ listed, and how many there are in
 * all — at least that many where HQ stopped counting.
 */
interface StopWaiting {
  readonly changeCount?: number | undefined;
  readonly commits: ReadonlyArray<WaitingCommit>;
  readonly total: number;
  readonly atLeast: boolean;
}

/** *Run again* on the verdict: the failed deploy, asked again in HQ. */
interface StopRunAgain {
  readonly running: boolean;
  /** Why HQ refused the last one, until another is pressed. */
  readonly refused: string | null;
  /**
   * Why it is not this person's to press, where the project's limit on who merges holds it: who
   * releases, by name. The button stands, held, with the line under it.
   */
  readonly held?: string | undefined;
  readonly onRunAgain: () => void;
}

/**
 * *Add <service>* on a service the recipe declares and the project lacks (audit D2): imported and
 * deployed by HQ, asked by whoever may *Run again* — HQ never adds one by itself.
 */
interface StopAddService {
  /** Whether it is under way for the service. */
  readonly running: (service: string) => boolean;
  readonly onAdd: (service: string) => void;
}

const NOTHING_MISSING: ReadonlyArray<string> = [];
const NO_TIER_STOPS: ReadonlyArray<StopTierStop> = [];
const NO_PROBLEMS: ReadonlyArray<HqProblem> = [];
const NO_FAILED_DEPLOYS: ReadonlyArray<StopFailedDeploy> = [];

const NOTHING_RUNNING: ReadonlyArray<RunningLine> = [];

/** The key's gap with whether the viewer may renew it from the page; none stays none. */
const withRenewal = (gap: ReturnType<typeof stopKeyGap>, mayRenew: boolean) =>
  gap === undefined ? undefined : { ...gap, mayRenew };

/** A stop's role, as its tag reads beside its name. */
const ROLE_TAG: Record<GroupEnvironmentTier, ZeropsEnvironmentRole> = {
  stage: "stage",
  production: "prod",
};

/** `full sha → the releases that shipped it`, from HQ's records (`releaseTagsByCommit`). */
function useReleaseTags(
  releases: ReadonlyArray<FlowReleaseRow> | undefined,
): ReadonlyMap<string, ReadonlyArray<string>> {
  return useMemo(() => releaseTagsByCommit(releases ?? NO_RELEASES), [releases]);
}

/** Opens the review of the change that landed a commit of `repo`, from where it was pressed. */
function useOpenChange(
  groupId: string,
  repo: string | undefined,
): ((change: HistoryChange, from: HTMLElement) => void) | undefined {
  const openReview = useOpenReview();
  return useMemo(
    () =>
      repo === undefined
        ? undefined
        : (change: HistoryChange, from: HTMLElement) => {
            openReview(
              { kind: "change", groupId, repository: repo, number: change.number },
              { from },
            );
          },
    [groupId, openReview, repo],
  );
}

/** Opens the review of the change that landed a commit a release carried, in its repository. */
function useOpenCarriedChange(
  groupId: string,
): (repository: string, change: HistoryChange, from: HTMLElement) => void {
  const openReview = useOpenReview();
  return useCallback(
    (repository, change, from) => {
      openReview({ kind: "change", groupId, repository, number: change.number }, { from });
    },
    [groupId, openReview],
  );
}

/**
 * What each of a production's releases carried, by its tag, as HQ compares it (`carriedReads`):
 * only expanded rows ask for commit content. Recorded exact ranges outrank legacy tag comparisons.
 * `undefined` without the services — a stage, or a withheld stop.
 */
function useStopCarried(
  groupId: string,
  releases: ReadonlyArray<FlowReleaseRow> | undefined,
  services: GroupEnvironmentRowInput["services"] | undefined,
  expanded: ReadonlySet<string>,
): ReadonlyMap<string, ComparedCommits> | undefined {
  const reads = useMemo(() => {
    if (services === undefined || releases === undefined) return undefined;
    const repositoryOf = new Map(
      services.flatMap((entry) =>
        entry.repository === undefined ? [] : [[entry.hostname, entry.repository] as const],
      ),
    );
    const legacy = carriedReads({ releases, repositoryOf });
    return new Map(
      releases.map((release) => [
        release.tag,
        release.history?.ranges === undefined
          ? (legacy.get(release.tag) ?? [])
          : release.history.ranges.map((range) => ({
              repository: range.repo,
              query: { head: range.head, ...(range.base === null ? {} : { base: range.base }) },
              services: [...repositoryOf]
                .filter(([, repo]) => repo === range.repo)
                .map(([service]) => service),
            })),
      ]),
    );
  }, [releases, services]);
  const asks = useMemo(
    () =>
      reads === undefined
        ? NO_ASKS
        : new Map([
            [
              groupId,
              [...reads].filter(([tag]) => expanded.has(tag)).flatMap(([, entries]) => entries),
            ],
          ]),
    [groupId, reads, expanded],
  );
  const compares = useReleaseComparisons(asks);
  return useMemo(() => {
    if (reads === undefined) return undefined;
    const answered = compares.get(groupId);
    return new Map(
      [...reads].map(([tag, tagReads]) => [
        tag,
        answered === undefined
          ? CARRIED_READING
          : {
              ...movedCommits({ reads: tagReads, ...answered }),
              again: () => answered.again(tagReads),
            },
      ]),
    );
  }, [compares, groupId, reads]);
}

/**
 * How many releases a production lists before the rest wait behind a quiet verb: what a page
 * 1000 px tall holds under its next release, so the column does not end well short of its aside.
 */
const RELEASES_SHOWN = 7;

/**
 * One stop, drawn — every read already done and handed in.
 *
 * Split from the page for the same reason the others are: the states worth
 * looking at are a production twelve changes behind, a deploy that failed with
 * nothing running, and a stop nobody has ever deployed to, and none of them is
 * reachable by waiting for an account to be in that state.
 *
 * It opens with its verdict — one sentence, at most one verb — and says the
 * rest in one card: what waits for a release, each service and what it runs,
 * and how the stop got here (a production's releases, a stage's deploys).
 */
export function ZeropsStopPane({
  inline,
  addresses,
  readFailures,
  readAgain,
  carried,
  onReleaseExpanded,
  recordedHistory,
  trail,
  line,
  releasing,
  deployFailed = false,
  ready,
  nextChanges = NO_CHANGES,
  laterChanges = 0,
  releasesNotDeployed,
  releasesRead = "known",
  servicesRead = true,
  faces,
  mateName,
  onOpenPull,
  liveBy,
  askToFix,
  deployed,
  enablingServiceId,
  groupId,
  history,
  names,
  onEnableRoute,
  onOpenCarriedChange,
  onOpenChange,
  onRollBack,
  pending,
  release,
  releases,
  repo,
  routeTrouble,
  routes,
  runAgain,
  deployAgain,
  addService,
  notInZerops = NOTHING_MISSING,
  tierStops = NO_TIER_STOPS,
  stopsUnverified = NO_PROBLEMS,
  deployAnswer,
  services: readServices,
  stop,
  tags,
  trouble,
  renewKey,
  runningNow,
  untold,
  verdict,
  view,
  waiting,
  vault,
  onManageAddresses,
  offerAddressSetup = false,
  access,
  groupName,
  platformServices,
  usageRead = false,
}: {
  readonly inline?: boolean | undefined;
  readonly addresses?: React.ReactNode;
  /**
   * Every service the platform lists in the place, with its use and its last day (the service
   * map's rows); undefined while unread, when the table holds only the code services.
   */
  readonly platformServices?: ReadonlyArray<ZeropsServiceRow> | undefined;
  /** Whether the services' use has been read: until then their meters hold their room. */
  readonly usageRead?: boolean;
  /**
   * Who reaches the environment's project (`usePlaceAccessPeople`): its people with their level,
   * or what stands for them while read; the aside's card links to the project page's section.
   */
  readonly access?:
    | { readonly summary: ReturnType<typeof columnPeople>; readonly view: AccessTableView }
    | undefined;
  /** The project's name, for the access card's link: "Manage on Tea Shop's page". */
  readonly groupName?: string | undefined;
  /** Opens the place's addresses when the viewer may manage them. */
  readonly onManageAddresses?: (() => void) | undefined;
  readonly offerAddressSetup?: boolean;
  /** The environment's vault, where the account reads its organization: a drawer over the page. */
  readonly vault?:
    | {
        readonly orgId: string;
        readonly open: boolean;
        readonly onOpenChange: (open: boolean) => void;
        /** What the drawer holds; the project's vault unless given (a harness's fixture). */
        readonly body?: React.ReactNode;
        /**
         * The vault as the drawer reads it (`useProjectVault`), for the aside's card: held while
         * the page is drawn. Absent, no card.
         */
        readonly view?: VaultView | undefined;
      }
    | undefined;
  readonly readFailures?: React.ReactNode;
  /** Runtime read recovery belongs beside the verdict that reports it. */
  readonly readAgain?: React.ReactNode;
  /** Where the page sits, outermost first, ending at this place (`usePageTrail`). */
  readonly trail: ReadonlyArray<Crumb>;
  /**
   * The place's line as every surface says it (`useApplicationPlaces`); undefined while unread,
   * when the page says it from its own reads (`placeHeaderLine`).
   */
  readonly line?: PlaceLineData | undefined;
  /** The release on its way to production; production only. */
  readonly releasing?: string | undefined;
  /** A deploy of the place failed: production's release, or a stage's deploy. */
  readonly deployFailed?: boolean;
  /** What waits for production's next release (`readyOfFlow`); production only. */
  readonly ready?: CardReady | undefined;
  /**
   * The changes that go next: on production, the Mates' merged changes no release put live yet;
   * on a stage, the open changes that merge to it.
   */
  readonly nextChanges?: ReadonlyArray<FlowPullRequest> | undefined;
  /** While a release is on its way: how many changes merged after it and wait for the next. */
  readonly laterChanges?: number | undefined;
  /** The releases HQ refused before anything of them deployed (`releasesNotDeployed`). */
  readonly releasesNotDeployed?: ReadonlySet<string> | undefined;
  /**
   * Where HQ's answer of the releases stands: until it is in (`reading`) their slot holds its
   * shape; `unanswered` where HQ said why not or is away, which the page says elsewhere.
   */
  readonly releasesRead?: "known" | "reading" | "unanswered" | undefined;
  /**
   * Whether the reads the services wait on have answered — the platform's listing and HQ's
   * detail. Until then the slot holds its cards' shape; once they have and `services` is still
   * undefined, HQ declares nothing here and the platform's own services are listed.
   */
  readonly servicesRead?: boolean | undefined;
  /** A change's Mate's face, by the Mate's project. */
  readonly faces?: ((mateProjectId: string) => React.ReactNode) | undefined;
  /** A change's Mate's name, by the Mate's project. */
  readonly mateName?: ((mateProjectId: string) => string | undefined) | undefined;
  /** Opens a change's review from the row pressed. */
  readonly onOpenPull?: ((pull: FlowPullRequest, from: HTMLElement) => void) | undefined;
  /** Who made the live release, by name; undefined where the person is not known. */
  readonly liveBy?: string | undefined;
  /**
   * "Ask <Mate> to fix it" on a failure: the person's own Mate in the project (`useFixMates`);
   * undefined where they have none.
   */
  readonly askToFix?:
    | { readonly mateName: string; readonly onAsk: (problem: FixProblem) => void }
    | undefined;
  readonly groupId: string;
  readonly stop: EnvironmentRow;
  /** What the stop runs, as the left menu reads it — its menu is that menu. */
  readonly view: StopView;
  readonly verdict: StopVerdict;
  /** The renewal of its deploy key, where the verdict offers it (`useDeployKeyRenewal`). */
  readonly renewKey?: Pick<DeployKeyRenewal, "run" | "onRenew"> | undefined;
  /** What the platform runs or holds waiting there now (`runningLines`); none while nothing does. */
  readonly runningNow?: ReadonlyArray<RunningLine> | undefined;
  /**
   * The code services as HQ deploys them; undefined until the recipe and the complete platform
   * listing are read, or for good where HQ declares none (`servicesRead`).
   */
  readonly services: ReadonlyArray<StopServiceRow> | undefined;
  /** Offered on a production that is behind — the one stop a release moves. */
  readonly release: ReleaseOffer;
  readonly runAgain?: StopRunAgain | undefined;
  /** Offered beside a service that runs what HQ did not deploy, to whoever may run it again. */
  readonly deployAgain?: StopDeployAgain | undefined;
  /** Offered beside a service the recipe declares and the project lacks, by the same rule. */
  readonly addService?: StopAddService | undefined;
  /** The services the stop's tier declares and its project lacks (`notInZerops`). */
  readonly notInZerops?: ReadonlyArray<string> | undefined;
  /** The services HQ stopped because the tier no longer declares them (`stopTierStops`). */
  readonly tierStops?: ReadonlyArray<StopTierStop> | undefined;
  /** HQ's open findings that a service stop here is not confirmed (`unverifiedStops`). */
  readonly stopsUnverified?: ReadonlyArray<HqProblem> | undefined;
  /** What HQ answered of the deploys the last verb pressed here asked for. */
  readonly deployAnswer?: HqDeployAnswer | undefined;
  /** What `main` has that this production does not; nothing for a stage. */
  readonly waiting: StopWaiting;
  /** A production's services whose commit cannot be told, said beside what waits. */
  readonly untold: ReadonlyArray<string>;
  /** Every public address of the stop, for its menu; each service row lists its own. */
  readonly routes: ReadonlyArray<ZeropsPublicRoute>;
  /** A production's releases, newest first; empty for a stage. */
  readonly releases: ReadonlyArray<FlowReleaseRow>;
  /**
   * What each of a production's releases carried, by its tag, as HQ compares it; `undefined` on a
   * stage, where the rows are their shas.
   */
  readonly carried?: ReadonlyMap<string, ComparedCommits> | undefined;
  readonly onReleaseExpanded?: ((tag: string, open: boolean) => void) | undefined;
  readonly recordedHistory?: RecordedStageHistoryProps | undefined;
  /** Opens the review of the change that landed a commit a release carried. */
  readonly onOpenCarriedChange?:
    | ((repository: string, change: HistoryChange, from: HTMLElement) => void)
    | undefined;
  /** The flow's verbs under way (`flowVerbKey`). */
  readonly pending: ReadonlySet<string>;
  /** Opens the roll back's review from the row pressed: nothing rolls back from a row (R1). */
  readonly onRollBack: (tag: string, from: HTMLElement) => void;
  /** What the last flow verb's refusal said — a *Roll back* refused says so here. */
  readonly trouble: string | null;
  /** A stage's deploys: what has landed on its repository, as HQ compares it. */
  readonly history: ZeropsHistoryState;
  /** `full sha → the release that shipped it`. */
  readonly tags: ReadonlyMap<string, ReadonlyArray<string>>;
  /** Opens the review of the change that landed a commit of the stage's history. */
  readonly onOpenChange?: ((change: HistoryChange, from: HTMLElement) => void) | undefined;
  /** `environment name → the whole sha it runs`, for the history's own marks. */
  readonly deployed: ReadonlyMap<string, string>;
  readonly names: HistoryNames;
  readonly repo: string | undefined;
  readonly onEnableRoute?: ((serviceId: string) => void) | undefined;
  /** Which one is being opened, so its row says so and takes no second press. */
  readonly enablingServiceId?: string | null;
  readonly routeTrouble?: string | null;
}) {
  const [allReleases, setAllReleases] = useState(false);
  // The part of the vault its drawer opens at: a part's row of the aside's card; else its top.
  const [vaultPart, setVaultPart] = useState<string | undefined>(undefined);
  const openVault = (part?: string) => {
    setVaultPart(part);
    vault?.onOpenChange(true);
  };
  const services = readServices ?? NO_SERVICE_ROWS;
  const production = stop.tier === "production";
  // One more than the list holds is listed too: a verb to show one row is no shorter than the row.
  const earlier = releases.length > RELEASES_SHOWN + 1 ? releases.length - RELEASES_SHOWN : 0;
  const listed = allReleases || earlier === 0 ? releases : releases.slice(0, RELEASES_SHOWN);
  const verb = verdict.verb;
  // Where the key's renewal stands, while the verdict is still its key.
  const renewing = verb?.kind === "renew-key" ? renewKey?.run : undefined;
  const answer = deployAnswer === undefined ? undefined : deployAnswerSaid(deployAnswer);
  const answered = new Map(
    answer?.environments
      .find(({ environment }) => environment === stop.name)
      ?.jobs.map((job) => [job.service, job] as const),
  );
  // Jobs of services not listed yet (including a recipe import), and HQ's note, stay in Services.
  const otherDeploys =
    deployAnswer === undefined
      ? undefined
      : {
          ...deployAnswer,
          jobs: deployAnswer.jobs.filter(
            ({ environment, service }) =>
              environment !== stop.name ||
              (!services.some((row) => row.hostname === service) &&
                !notInZerops.includes(service ?? "")),
          ),
        };
  const projectId = stop.target.kind === "zerops" ? stop.target.projectId : undefined;
  const { rows: table, slots: missingSlots } = placeServiceTable({
    code: services,
    platform: platformServices,
    notInZerops,
  });
  // A production gets a service only by a release: HQ refuses the verb.
  const addVerb = (hostname: string) =>
    addService === undefined || production ? null : (
      <Button
        disabled={addService.running(hostname)}
        onClick={() => addService.onAdd(hostname)}
        size="sm"
        variant="secondary"
      >
        {addService.running(hostname)
          ? flowVerbLabel("add-service", true)
          : `${flowVerbLabel("add-service", false)} ${hostname}`}
      </Button>
    );
  // Still being read: the slot holds its cards' shape. Read, with nothing declared by HQ: the
  // platform's own services stand in the same cards.
  const servicesWaiting =
    readServices === undefined && (!servicesRead || platformServices === undefined);
  const head = placeTitle(stop.name, stop.tier);
  const live = releases.find((entry) => entry.standing === "live");
  const headerLine =
    line ??
    placeHeaderLine({
      tier: stop.tier,
      name: stop.name,
      projectId,
      view,
      releasing,
      failed: deployFailed,
    });
  // The header's door to the place's addresses, where it answers at any; drawn once the menu
  // has drawn the project's places (`PlaceDoors`).
  const sitesDrawn = useProjectSitesOfGroup(groupId) !== undefined;
  const sites =
    projectId === undefined || placeLineAddress(headerLine) === undefined
      ? undefined
      : { groupId, kind: production ? ("production" as const) : ("stage" as const), projectId };
  const rollBackTo = production ? rollBackTarget(releases) : undefined;
  // The verdict speaks only where no section says it: a failure, or a place that runs nothing
  // and has more to say than the header's "Not released yet" — what deploys it, or its first
  // deploy under way. What waits for a release is Next release's, a release on its way is the
  // header's, calm is the header's dot.
  // A place the platform says is down, where no deploy failed: the header's Down, said as a failure.
  const down = headerLine.dot === "down" && verdict.tone !== "failed";
  // A release that created nothing it needed: the panel says it once, and its way out is the
  // next release's card in its ordinary form — no pill, no verb, saying it again.
  const reviewNext = !down && verdict.reviewNext === true;
  const nextReady = reviewNext && ready?.failed === true ? { ...ready, failed: false } : ready;
  const releasingNow = production && (releasing !== undefined || release.releasing);
  const laterLine = releasingNow ? laterChangesLine(laterChanges) : undefined;
  const runs = view.version?.label;
  const panel = down
    ? {
        tone: "failed" as const,
        text: `${head.title} is down.`,
        detail: headerLine.words.slice(1).join(" · ") || undefined,
      }
    : // Renewed, until HQ says the key works and the sentence goes with the fact: never the old
      // sentence again.
      renewing?.kind === "renewed"
      ? { tone: "ok" as const, text: "Key renewed.", detail: undefined }
      : verdict;
  const verdictShown =
    down ||
    verdict.tone === "failed" ||
    (view.version === undefined &&
      (verdict.detail !== undefined || verdict.tone === "busy") &&
      verb?.kind !== "release" &&
      !(production && releasing !== undefined));
  const changeRows = nextChanges.map((pull) => {
    const open = !pull.merged;
    // A merged change waiting for a release is calm: its row says no word. An open one says
    // where it stands.
    const words = open ? (flowStandingLine(pull)?.words ?? "Open") : undefined;
    return (
      <ChangeRow
        at={open ? pull.updatedAt : pull.mergedAt}
        face={faces?.(pull.mateProjectId)}
        key={`${pull.repository}#${String(pull.number)}`}
        line={
          words === undefined ? undefined : changeRowLine(mateName?.(pull.mateProjectId), words)
        }
        onOpen={onOpenPull === undefined ? undefined : (from) => onOpenPull(pull, from)}
        open={open}
        pull={pull}
      />
    );
  });
  // Where HQ listed only the subjects (commits outside a Mate's change), they stand as rows.
  const subjectRows =
    changeRows.length > 0
      ? []
      : waiting.commits.map((commit, index) => (
          <ChangeRow key={commit.sha ?? index} title={commit.subject} />
        ));
  const nextRows =
    changeRows.length + subjectRows.length === 0 && untold.length === 0 ? undefined : (
      <>
        <ChangeList label={production ? "Changes in the next release" : "Changes to approve"} page>
          {changeRows}
          {subjectRows}
        </ChangeList>
        {untold.length === 0 ? null : (
          <Text className="pt-1 pb-2" render={<p />} variant="description">
            {cannotTellWhatRuns(untold)}.
          </Text>
        )}
      </>
    );
  const nextShown =
    !inline &&
    (production
      ? release.offered || release.releasing || nextRows !== undefined
      : nextChanges.length > 0);
  const from = changesFrom(nextChanges.map((pull) => mateName?.(pull.mateProjectId)));
  // Where a code service answers to nobody, the Addresses card offers to open it.
  const offers = services.flatMap((row) => row.offers);
  return (
    <DetailShell
      inline={inline}
      actions={
        <>
          {offerAddressSetup && routes.length === 0 && onManageAddresses !== undefined ? (
            <Button onClick={onManageAddresses} size="sm" variant="secondary">
              Set up address
            </Button>
          ) : null}
          {/* The place's two doors, as its line has them wherever it is named. */}
          {inline ? (
            <Button
              render={
                <Link params={{ groupId }} search={{ setup: "vault" }} to="/group/$groupId/flow" />
              }
              size="sm"
              variant="secondary"
            >
              {head.title} vault
            </Button>
          ) : (
            <PlaceDoors
              look="page"
              name={head.title}
              sites={sites}
              vault={
                vault === undefined || projectId === undefined
                  ? undefined
                  : { onOpen: () => openVault(), open: vault.open }
              }
            />
          )}
          {projectId === undefined ? null : (
            <ZeropsStopMenu
              groupId={groupId}
              name={head.title}
              projectId={projectId}
              onOpenStop={undefined}
              routes={routes}
              stop={view}
              {...(rollBackTo === undefined
                ? {}
                : {
                    rollBack: {
                      tag: rollBackTo,
                      onRollBack: (from: HTMLElement) => onRollBack(rollBackTo, from),
                    },
                  })}
            />
          )}
        </>
      }
      summary={
        // An address is reached through Sites: beside that door the line prints none.
        <PlaceLine
          density="header"
          line={headerLine}
          sites={inline || (sites !== undefined && sitesDrawn)}
        />
      }
      title={head.title}
      titleTag={head.tag === undefined ? undefined : <ZeropsRoleTag label={ROLE_TAG[stop.tier]} />}
      trail={trail}
    >
      {readFailures}
      {/* A place the header already calls failed will say why: its statement's room is held
          until the statement is read, so it arrives without moving the page. */}
      {verdictShown || !headerLine.trouble ? null : <VerdictPanelWaiting />}
      {!verdictShown ? null : (
        <div>
          <VerdictPanel detail={panel.detail} text={panel.text} tone={panel.tone}>
            {askToFix === undefined ||
            panel.tone !== "failed" ||
            reviewNext ||
            // Its key is the person's to renew, here: no Mate is asked.
            verb?.kind === "renew-key" ? null : (
              <Button
                onClick={() => {
                  askToFix.onAsk(
                    placeFixProblem({
                      tier: stop.tier,
                      title: head.title,
                      text: panel.text,
                      detail: panel.detail,
                      down,
                      serving: production ? live?.tag : undefined,
                    }),
                  );
                }}
                size="sm"
                variant="secondary"
              >
                {`Ask ${askToFix.mateName} to fix it`}
              </Button>
            )}
            {!down &&
            verb?.kind === "renew-key" &&
            renewKey?.onRenew !== undefined &&
            renewing?.kind !== "renewed" ? (
              <Button
                data-zerops-primary-action={keyRenewPress(renewing)}
                disabled={renewing?.kind === "working"}
                onClick={renewKey.onRenew}
                size="sm"
                variant="secondary"
              >
                {renewing?.kind === "working" ? "Renewing…" : keyRenewPress(renewing)}
              </Button>
            ) : null}
            {!down && verb?.kind === "run-again" && runAgain !== undefined ? (
              <Button
                data-zerops-primary-action="Run again"
                disabled={runAgain.running || runAgain.held !== undefined}
                onClick={runAgain.onRunAgain}
                size="sm"
                variant="secondary"
              >
                {flowVerbLabel("redeploy", runAgain.running)}
              </Button>
            ) : (
              readAgain
            )}
          </VerdictPanel>
          {runAgain?.refused === null || runAgain?.refused === undefined ? null : (
            <Failure cause={runAgain.refused} className="mx-3 mt-1.5" role="alert" size="line" />
          )}
          {down || verb?.kind !== "run-again" || runAgain?.held === undefined ? null : (
            <Text className="mt-1.5 px-3" render={<p />} variant="description">
              {runAgain.held}
            </Text>
          )}
          {down || renewing?.kind !== "failed" ? null : (
            <Failure cause={renewing.words} className="mx-3 mt-1.5" role="alert" size="line" />
          )}
          {down || verdict.why === undefined ? null : (
            // HQ's own words for the cause, under the sentence that names it.
            <Text
              className="mt-1.5 px-3"
              render={<p />}
              variant="description"
              data-zerops-surface="place-why"
            >
              {verdict.why}
            </Text>
          )}
        </div>
      )}

      {/* What happens first, then what is set up, on the page's rhythm. */}
      <div className="@container/place min-w-0" data-zerops-surface="place-sections">
        <div className="flex min-w-0 flex-col gap-12">
          <div className="flex min-w-0 flex-col gap-12">
            {!nextShown ? null : production ? (
              <PlaceSection
                label={<SectionHeader title={releasingNow ? "Releasing now" : "Next release"} />}
              >
                <PlaceNextRelease
                  creates={releasingNow ? undefined : createsFirstLine(notInZerops)}
                  from={from}
                  ready={nextReady}
                  release={release}
                >
                  {nextRows}
                </PlaceNextRelease>
                {laterLine === undefined ? null : (
                  <Text
                    className="px-1"
                    render={<p />}
                    variant="description"
                    data-zerops-surface="place-later-changes"
                  >
                    {laterLine}
                  </Text>
                )}
              </PlaceSection>
            ) : (
              <PlaceSection label={<SectionHeader title={<>Next on {head.title}</>} />}>
                <PlaceNextCard state="stage" title={stageNextTitle(nextChanges, head.title)}>
                  {nextRows}
                </PlaceNextCard>
              </PlaceSection>
            )}

            {!production || releases.length > 0 ? null : releasesRead === "reading" ? (
              // Its releases are not answered yet: a place that runs something has some, so the
              // slot holds their rows' shape; one that runs nothing says so once they are.
              runs === undefined ? null : (
                <PlaceSection label={<SectionHeader title="Releases" />}>
                  <Card className="min-w-0" size="rows">
                    <ReleaseRowsWaiting />
                  </Card>
                </PlaceSection>
              )
            ) : releasesRead === "unanswered" ? null : runs !== undefined ? (
              <PlaceSection label={<SectionHeader title="Releases" />}>
                <Card
                  data-zerops-surface="place-releases-unrecorded"
                  render={<p />}
                  size="md"
                  variant="slot"
                >
                  <EmptyState size="line">
                    {`No releases are recorded for this production; it runs ${runs}.`}
                  </EmptyState>
                </Card>
              </PlaceSection>
            ) : nextShown ? null : (
              <PlaceSection label={<SectionHeader title="Releases" />}>
                <Card
                  data-zerops-surface="place-releases-empty"
                  render={<p />}
                  size="md"
                  variant="slot"
                >
                  <EmptyState size="line">
                    No releases yet. A release puts what is merged on main live here, and each one
                    is listed with the way back to it.
                  </EmptyState>
                </Card>
              </PlaceSection>
            )}

            {!production || releases.length === 0 ? null : (
              <PlaceSection label={<SectionHeader count={releases.length} title="Releases" />}>
                <Card className="@container/releases min-w-0" size="rows">
                  <ReleaseList>
                    <ZeropsReleaseRows
                      {...(carried === undefined
                        ? {}
                        : {
                            carried: {
                              carried,
                              names,
                              onOpenChange: onOpenCarriedChange,
                              onExpandedChange: onReleaseExpanded,
                            },
                          })}
                      groupId={groupId}
                      liveBy={liveBy}
                      onRollBack={onRollBack}
                      pending={pending}
                      notDeployed={releasesNotDeployed}
                      every={releases}
                      releases={listed}
                      releasing={releasing}
                    />
                    {earlier === 0 || allReleases ? null : (
                      <ReleaseListFoot>
                        <Button
                          onClick={() => {
                            setAllReleases(true);
                          }}
                          size="sm"
                          variant="ghost"
                        >
                          {earlierReleasesLabel(earlier)}
                        </Button>
                      </ReleaseListFoot>
                    )}
                  </ReleaseList>
                </Card>
              </PlaceSection>
            )}

            {production ? null : (
              <PlaceSection
                label={
                  <SectionHeader
                    count={
                      recordedHistory === undefined
                        ? repo !== undefined && history.kind === "read"
                          ? `${String(history.total)} ${DEPLOYS_ASIDE}`
                          : DEPLOYS_ASIDE
                        : undefined
                    }
                    title="Deploys"
                  />
                }
              >
                <Card className="min-w-0" size="md">
                  {recordedHistory !== undefined ? (
                    <RecordedStageHistory {...recordedHistory} onOpenChange={onOpenChange} />
                  ) : servicesWaiting ? (
                    <div aria-hidden="true" className="flex flex-col gap-2.5 py-1">
                      <Skeleton className="h-3 w-2/3" surface="card" />
                      <Skeleton className="h-3 w-1/2" surface="card" />
                    </div>
                  ) : repo === undefined ? (
                    <Text render={<p />} variant="description">
                      No repository is declared for this environment&rsquo;s services, so its
                      history cannot be read.
                    </Text>
                  ) : history.kind === "read" && history.commits.length === 0 ? (
                    <Text render={<p />} variant="description">
                      No deploys yet. Each merge to main lands here.
                    </Text>
                  ) : (
                    <ZeropsHistoryView
                      here={stop.name}
                      history={history}
                      names={names}
                      onOpenChange={onOpenChange}
                      request={{ appId: groupId, repo, deployed }}
                      tags={tags}
                    />
                  )}
                </Card>
              </PlaceSection>
            )}
          </div>

          <aside className="flex min-w-0 flex-col gap-12" aria-label={`${head.title} setup`}>
            {/* Live state leads, only while something runs; then what is set up once, the most
                used first: where it answers, what it is given, who reaches it, what it runs on. */}
            <div className="min-w-0">
              <RunningNow lines={runningNow ?? NOTHING_RUNNING} />
              {projectId === undefined ? null : (
                <PlaceSection
                  label={
                    <SectionHeader
                      action={
                        onManageAddresses === undefined ? undefined : (
                          <Button onClick={onManageAddresses} size="sm" variant="link">
                            Manage
                          </Button>
                        )
                      }
                      title="Addresses"
                    />
                  }
                >
                  {addresses ?? (
                    <PlaceAddressCard
                      enablingServiceId={enablingServiceId ?? null}
                      offers={offers}
                      onEnableRoute={onEnableRoute}
                      projectId={projectId}
                      routes={routes}
                    />
                  )}
                  {routeTrouble === null || routeTrouble === undefined ? null : (
                    <Failure cause={routeTrouble} role="alert" size="line" />
                  )}
                </PlaceSection>
              )}
            </div>

            {vault?.view === undefined || projectId === undefined ? null : (
              <PlaceSection
                label={
                  <SectionHeader
                    action={
                      <Button
                        onClick={() => {
                          openVault();
                        }}
                        size="sm"
                        variant="link"
                      >
                        Open
                      </Button>
                    }
                    title="Vault"
                  />
                }
              >
                <PlaceVaultCard onOpen={openVault} overview={vaultOverview(vault.view)} />
              </PlaceSection>
            )}

            {inline || access === undefined || projectId === undefined ? null : (
              <PlaceSection
                label={
                  <SectionHeader
                    action={
                      <Button
                        render={
                          <Link
                            hash={`access-${projectId}`}
                            params={{ groupId }}
                            to="/group/$groupId/flow"
                          />
                        }
                        size="sm"
                        variant="link"
                      >
                        {groupName === undefined
                          ? "Manage on the project’s page"
                          : `Manage on ${possessive(groupName, "page")}`}
                      </Button>
                    }
                    title="Who has access"
                  />
                }
              >
                <PlaceAccessCard
                  summary={access.summary}
                  unread={<AccessUnread view={access.view} />}
                />
              </PlaceSection>
            )}

            <PlaceSection
              label={
                <SectionHeader
                  count={servicesWaiting ? undefined : table.length + missingSlots.length}
                  title="Services"
                />
              }
            >
              {servicesWaiting ? (
                <PlaceServicesWaiting />
              ) : projectId === undefined ? null : (
                <PlaceServiceTable
                  absentVerb={addVerb}
                  answered={answered}
                  byRelease={production}
                  deployAgain={deployAgain}
                  projectId={projectId}
                  rows={table}
                  said={verdict.detail}
                  usageRead={usageRead}
                >
                  {missingSlots.map((hostname) => (
                    <PlaceMissingService
                      answer={answered.get(hostname)}
                      byRelease={production}
                      hostname={hostname}
                      key={hostname}
                      verb={addVerb(hostname)}
                    />
                  ))}
                </PlaceServiceTable>
              )}
              {servicesWaiting || table.length > 0 || missingSlots.length > 0 ? null : (
                // Its code services and the platform's both: a place with a database alone has one.
                <Card
                  data-zerops-surface="place-services-empty"
                  render={<p />}
                  size="md"
                  variant="slot"
                >
                  <EmptyState size="line">
                    Nothing runs here yet. Its services appear as its first deploy lands.
                  </EmptyState>
                </Card>
              )}
              {projectId === undefined || tierStops.length === 0 ? null : (
                <StopTierStops
                  projectId={projectId}
                  rowClassName="grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 py-2"
                  rows={tierStops}
                />
              )}
              {stopsUnverified.length === 0 ? null : (
                // Never drawn as stopped: HQ has not confirmed it, and says so until it does.
                <div className="flex flex-col gap-2" data-zerops-surface="stop-unverified">
                  <Text render={<p />} variant="description">
                    Stop not confirmed:{" "}
                    {[
                      ...new Set(
                        stopsUnverified.flatMap(({ where }) =>
                          where.service === undefined ? [] : [where.service],
                        ),
                      ),
                    ].join(", ") || "a service"}
                  </Text>
                  <HqProblems problems={stopsUnverified} />
                </div>
              )}
              {otherDeploys === undefined ? null : (
                <ZeropsDeployAnswer
                  answer={otherDeploys}
                  showEnvironment={otherDeploys.jobs.some(
                    ({ environment }) => environment !== stop.name,
                  )}
                />
              )}
            </PlaceSection>
          </aside>
        </div>
      </div>
      {/* A verb that refused says so under the card it was pressed in. */}
      {trouble === null ? null : (
        <Failure cause={trouble} className="mt-2" role="alert" size="line" />
      )}
      {vault === undefined || projectId === undefined ? null : (
        <StopVaultDrawer
          body={vault.body}
          name={head.title}
          onOpenChange={vault.onOpenChange}
          open={vault.open}
          part={vaultPart}
          orgId={vault.orgId}
          projectId={projectId}
        />
      )}
    </DetailShell>
  );
}

/**
 * One section of the place's page: its label hugging its card, every section well apart from the
 * next — spacing is grouping.
 */
function PlaceSection({
  label,
  children,
}: {
  readonly label: React.ReactNode;
  readonly children: React.ReactNode;
}) {
  return (
    <section className="flex min-w-0 flex-col gap-2">
      {label}
      {children}
    </section>
  );
}

const NO_CHANGES: ReadonlyArray<FlowPullRequest> = [];

/** A stop's parts before its flow has been read — the page says it is unread in their place. */
const NO_SERVICE_ROWS: ReadonlyArray<StopServiceRow> = [];
/** What a stage lists in a production's place: it has no releases and waits for none. */
const NO_RELEASES: ReadonlyArray<FlowReleaseRow> = [];
/** What a release carried while HQ is asked: nothing is known yet. */
const CARRIED_READING: MovedCommits = { state: "reading" };
const NO_ASKS: ReadonlyMap<string, ReadonlyArray<CompareRead>> = new Map();
const NOTHING_WAITING: StopWaiting = { commits: [], total: 0, atLeast: false };
/** A stage, whose verdict never speaks of what production runs. */
const NO_UNTOLD: ReadonlyArray<string> = [];
