/**
 * What a Stage or the Production does, on its settings page: the verbs and the history the place
 * page carries beside its own facts. Its menu; its failure with the verb that fixes it (*Ask <Mate>
 * to fix it*, *Renew the key*, *Run again*); what runs on it now; what waits for its next release or
 * merges to the Stage; Production's releases with the way back to each and what each carried, a
 * Stage's deploys; the services that need a person and the ports nobody reaches from outside.
 *
 * Read from the application's flow (`projectFlows`) and HQ's records, while the page shows;
 * commit comparisons only once a release is unfolded. What a row says is `projectFlow.ts`'s and
 * `groupHistory.ts`'s (rule R5).
 */
import { useNowMs } from "~/zerops/useNowMs";
import type { ProjectId } from "@t3tools/contracts";
import { hqNavigation } from "@t3tools/client-runtime/data";
import {
  flowStandingLine,
  type FlowPullRequest,
  flowVerbKey,
  flowVerbLabel,
  carriedReads,
  compareReadKey,
  movedCommits,
  movedCount,
  releaseTagsByCommit,
  type MovedCommits,
  type CanonicalEnvironmentRow as EnvironmentRow,
  type CompareRead,
  type FlowReleaseRow,
  type GroupEnvironmentRowInput,
  mergedChangesHere,
  sameCommit,
} from "@t3tools/client-runtime/zerops";
import { changeTitle } from "@t3tools/client-runtime/zerops/projectFlow";
import { UNTOLD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import {
  DEPLOYS_ASIDE,
  earlierReleasesLabel,
  notInZerops,
  releaseNotCreated,
  releasesNotDeployed,
  serviceRows,
  rowsRunningAgain,
  stopFailedDeploys,
  stopRunAgain,
  failedDeployWayOut,
  wayOutInputOf,
  type WayOutPress,
  stopKeyGap,
  stopTierStops,
  stopVerdict,
  stopView,
  type StopFailedDeploy,
  type StopServiceRow,
} from "@t3tools/client-runtime/zerops/flow";
import {
  PRODUCTION_RELEASING,
  environmentTitle,
} from "@t3tools/client-runtime/zerops/work/placeLine";
import type { RunningLine } from "@t3tools/client-runtime/zerops/activity/runningNow";
import { deployAnswerSaid, unverifiedStops } from "@t3tools/client-runtime/zerops/hq";
import { changeWorkTitle } from "@t3tools/client-runtime/zerops/work/workTitle";
import { agoWords } from "@t3tools/shared/timeWords";
import { Atom } from "effect/reactivity";
import { useCallback, useMemo, useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import { Section } from "~/components/ui/section";
import { Text } from "~/components/ui/text";
import { StopReadAgain } from "~/components/zerops/StopReadAgain";
import { StopTierStops } from "~/components/zerops/StopTierStops";
import { RecordedStageHistory } from "~/components/zerops/RecordedStageHistory";
import { ZeropsDeployAnswer } from "~/components/zerops/ZeropsDeployAnswer";
import {
  ZeropsRepositoryHistory,
  type HistoryChange,
  type HistoryNames,
} from "~/components/zerops/ZeropsHistoryView";
import {
  ReleaseList,
  ReleaseListFoot,
  ZeropsReleaseRows,
} from "~/components/zerops/ZeropsReleaseRows";
import { DeployLogDetails } from "~/components/zerops/ZeropsDeployLog";
import { MateFace } from "~/components/zerops/primitives";
import { HqProblems } from "~/components/zerops/review/HqProblems";
import { PlaceNextCard, PlaceNextRelease } from "~/components/zerops/place/PlaceNext";
import { placeServiceTable } from "~/components/zerops/place/place.logic";
import {
  changesFrom,
  changesOfRelease,
  changesWaitingForRelease,
  changesWaitingForStage,
  createsFirstLine,
  laterChangesLine,
  placeFixProblem,
  placeHeaderLine,
  stageNextTitle,
} from "~/components/zerops/place/placePage.logic";
import {
  ChangeList,
  ChangeRow,
  changeRowLine,
  readyOfFlow,
  RunningNow,
} from "~/components/zerops/system";
import { useApplicationPlaces } from "~/components/zerops/system/useApplicationPlaces";
import {
  ProjectReadFailures,
  UNREAD_DEPLOYMENT,
  useStageFirstDeploys,
  useWithheldStops,
} from "~/components/zerops/projectStopReads";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useStopServices } from "~/zerops/accountForge";
import { useRunningNow } from "~/zerops/activity/useRunningNow";
import { useFixMates } from "~/zerops/fixMates";
import { useAskMateToFix } from "~/zerops/fixRequest";
import { useFlowVerbs } from "~/zerops/flowVerbs";
import { findInventoryProjectRef, useInventoryRead } from "~/zerops/inventoryContext";
import { useMateNames, useProjectFlows, useStopDeploymentsShown } from "~/zerops/projectFlows";
import { keyRenewPress } from "~/zerops/renewDeployKey.logic";
import { useOpenReview } from "~/zerops/review";
import { useReleaseComparisons, type ComparedCommits } from "~/zerops/useReleaseComparisons";
import {
  useEnvironmentDeployHeld,
  useEnvironmentDeployOffer,
  useKeepDeployKeyOffer,
} from "~/zerops/useChangeOffers";
import { useEnableRoute } from "~/zerops/useEnableRoute";
import { useDeployKeyRenewal } from "~/zerops/useEnvironmentOperation";
import { useHqAppFailure } from "~/zerops/useHqAppDetail";
import { usePlaceAddresses } from "~/zerops/usePlaceAddresses";
import { useZeropsReviewMates } from "~/zerops/useZeropsReviewMates";
import { usePersonNames } from "~/zerops/useZeropsMateOwners";

import {
  PlaceRouteOffers,
  PlaceServiceWork,
  routeOffer,
  type PlaceRouteLine,
} from "./PlaceServiceWork";

/** What the place page draws of what its place does, each in its own place on the page. */
export interface PlaceWorkParts {
  /** Its failure with the verb that fixes it; none where nothing failed or is under way. */
  readonly verdict: ReactNode;
  /** What needs the person, at the page's top: what runs now and what goes next. */
  readonly next: ReactNode;
  /** How the place got here: its releases or its deploys. */
  readonly history: ReactNode;
  /**
   * An address's service that answers only inside: the address row's line and *Open to the
   * internet* (`routeOffer`); none where its service has no such port.
   */
  readonly routeOf: (serviceId: string) => PlaceRouteLine | undefined;
  /** Under its addresses: the ports of services no address stands for, nobody reaches them. */
  readonly routes: (addressed: ReadonlySet<string>) => ReactNode;
  /** Under its services: what of them needs a person. */
  readonly services: ReactNode;
}

const NO_ROUTE_NAVIGATION = Atom.make(undefined);
const NO_CHANGES: ReadonlyArray<FlowPullRequest> = [];
/** A stop's parts before its flow has been read. */
const NO_SERVICE_ROWS: ReadonlyArray<StopServiceRow> = [];
/** What a stage lists in a production's place: it has no releases. */
const NO_RELEASES: ReadonlyArray<FlowReleaseRow> = [];
/** What a release carried while HQ is asked: nothing is known yet. */
const CARRIED_READING: MovedCommits = { state: "reading" };
const NO_ASKS: ReadonlyMap<string, ReadonlyArray<CompareRead>> = new Map();
/** A stage, whose verdict never speaks of what production runs. */
const NO_UNTOLD: ReadonlyArray<string> = [];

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

const NOTHING_MISSING: ReadonlyArray<string> = [];
const NO_FAILED_DEPLOYS: ReadonlyArray<StopFailedDeploy> = [];

/** A way-out press on the page: its lead in the page's press, the rest quiet. */
const pressVariant = (press: WayOutPress | undefined) =>
  press?.look === "quiet" ? "ghost" : "secondary";

const NOTHING_RUNNING: ReadonlyArray<RunningLine> = [];

/** The key's gap with whether the viewer may renew it from the page; none stays none. */
const withRenewal = (gap: ReturnType<typeof stopKeyGap>, mayRenew: boolean) =>
  gap === undefined ? undefined : { ...gap, mayRenew };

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
            openReview({ kind: "change", groupId, number: change.number }, { from });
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
      openReview({ kind: "change", groupId, number: change.number }, { from });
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
      releases.map((release) => {
        const ranges = release.history?.ranges;
        if (ranges === undefined) return [release.tag, legacy.get(release.tag) ?? []];

        // HQ records a range per service. Services built from the same commits share one read.
        const comparisons = new Map<string, CompareRead>();
        for (const { repo, base, head } of ranges) {
          const read: CompareRead = {
            repository: repo,
            query: base === null ? { head } : { base, head },
            services: [...repositoryOf]
              .filter(([, repository]) => repository === repo)
              .map(([service]) => service),
          };
          comparisons.set(compareReadKey(read), read);
        }
        return [release.tag, [...comparisons.values()]];
      }),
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

/** A Zerops place's work, handed to what draws its page (`children`). */
export function PlaceWork({
  groupId,
  projectId,
  when,
  children,
}: {
  readonly groupId: string;
  /** The place's key: its Zerops project. */
  readonly projectId: string;
  /** Moments on the reader's clock: the page's one form for when. */
  readonly when: (at: string | undefined) => string | undefined;
  readonly children: (work: PlaceWorkParts | undefined) => ReactNode;
}) {
  return children(usePlaceWork({ groupId, projectId: projectId as ProjectId, when }));
}

/**
 * The place's work, read while its page shows; none while its flow is unread or the grant withholds
 * the place, when the page draws its own facts alone.
 */
function usePlaceWork({
  groupId,
  projectId,
  when,
}: {
  readonly groupId: string;
  readonly projectId: ProjectId;
  readonly when: (at: string | undefined) => string | undefined;
}): PlaceWorkParts | undefined {
  // Reading HQ's failure holds the application's detail (its recipe, its releases).
  const recipeFailure = useHqAppFailure(groupId);
  const orgId = useAccountOrgId();
  // HQ's findings on the application: navigation re-reads them on the commit that writes or
  // clears one, and says [] once none is left.
  const appProblems = useProjection(hqNavigation, orgId, NO_ROUTE_NAVIGATION)?.structure?.apps.find(
    (app) => app.id === groupId,
  )?.problems;
  const { flows } = useProjectFlows(useMemo(() => [groupId], [groupId]));
  const flow = flows.get(groupId);
  const deployments = useStopDeploymentsShown();
  const verbs = useFlowVerbs();
  const stop = flow?.environments.find(
    (entry) => entry.target.kind === "zerops" && entry.target.projectId === projectId,
  );
  const declared = flow?.environmentInputs.find(
    (entry) => entry.target.kind === "zerops" && entry.target.projectId === projectId,
  );
  // A place whose project the grant withholds draws nothing of it (DESIGN §3.4), nor marks what
  // it runs in another place's history, and reads nothing its repository and commit address.
  const { withheldNotice, shown } = useWithheldStops(flow?.environments);
  const withheld = withheldNotice(projectId);
  const repo = withheld === null ? stop?.versionRepository : undefined;
  const deployed = useMemo(() => deployedShas(shown), [shown]);
  const stage = stop?.tier === "stage";
  const production = stop?.tier === "production";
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
  const openReview = useOpenReview();
  const names = useHistoryNames();
  // The place's line as the overview and the menu say it, and the application's next release.
  const application = useApplicationPlaces(groupId);
  const release = application.release;
  // Lines carry the HQ environment: never its Zerops project.
  const appPlace =
    stop === undefined
      ? undefined
      : application.places.find((entry) => entry.projectId === stop.id);
  // Who the next changes are from: each Mate's name and face, as the left menu draws them.
  const mates = useZeropsReviewMates(groupId);
  const personName = usePersonNames(orgId ?? undefined);
  // Who a failure here is offered to: the person's own Mate in the project, used last first.
  const [fixer] = useFixMates({ projectId, groupId });
  const askMateToFix = useAskMateToFix();
  const addressRead = usePlaceAddresses(projectId);
  const { addresses, open: routes } = addressRead;
  const offers = useMemo(() => addresses.filter(({ state }) => state === "off"), [addresses]);
  const route = useEnableRoute();
  const inventory = useInventoryRead();
  const platform = useStopServices(
    withheld === null && inventory !== null ? findInventoryProjectRef(inventory, projectId) : null,
  );
  const runningNow = useRunningNow(withheld === null ? projectId : undefined);
  // Only a countdown reads the clock, and nothing here counts down: the time the page was first
  // drawn is enough, as it is for the left menu's rows.
  const nowMs = useNowMs(false);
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
  // A withheld place lists no service, so no build of one is read either.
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
          age: (at) => agoWords(at, nowMs, { style: "compact" }) ?? "",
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
  // What HQ answered the last verb pressed here: why it refused, or the deploys it asked for, said
  // until the next.
  const [outcome, setOutcome] = useState<Awaited<ReturnType<typeof verbs.redeploy>>>();
  const runAgainRefused = outcome === undefined || outcome.ok ? null : outcome.reason;
  const deployAnswer = outcome?.ok === true ? outcome.deploys : undefined;
  const said = (asked: ReturnType<typeof verbs.redeploy>) => {
    setOutcome(undefined);
    void asked.then(setOutcome);
  };

  if (flow === undefined || stop === undefined || withheld !== null) return undefined;

  const deployment = deployments.get(projectId) ?? UNREAD_DEPLOYMENT;
  const view = stopView({ deployment, row: stop, nowMs });
  const releases = production ? flow.releases : NO_RELEASES;
  const live = flow.releases.find((entry) => entry.standing === "live");
  const releasingTag = flow.release.inFlight ?? (release.releasing ? release.tag : undefined);
  const releasing = production ? releasingTag : undefined;
  const releasedAge =
    live?.taggedAt === undefined
      ? ""
      : (agoWords(live.taggedAt, nowMs, { style: "compact" }) ?? "");
  // One failed part is asked again from the verdict; several, each from its own row. None of a
  // release whose services were not created: HQ would deploy the part without them.
  const askedAgain = notCreated === undefined ? failedDeploys : NO_FAILED_DEPLOYS;
  const again = stopRunAgain(failedDeploys, notCreated !== undefined);
  const redeploy = again?.redeploy;
  // How many changes production lacks, at least that many where HQ stopped counting.
  const notLive =
    flow.release.summary === undefined
      ? movedCount(flow.release.contents)
      : { count: flow.release.summary.total, atLeast: flow.release.summary.atLeast };
  const untold = production ? flow.release.untold : NO_UNTOLD;
  const keyGap =
    declared === undefined
      ? undefined
      : withRenewal(
          stopKeyGap({ ...declared, mayKeep: mayKeepKey(projectId), project: stop.name }),
          renewKey.onRenew !== undefined,
        );
  const verdict = stopVerdict({
    tier: stop.tier,
    view,
    releasing: releasingTag,
    failed: failedDeploys.map((entry) => ({ ...entry, mayRunAgain })),
    waiting: notLive.count,
    waitingAtLeast: notLive.atLeast,
    changeCount: flow.release.summary?.changeCount,
    waitingUnread: flow.release.summaryRead === "pending",
    untold,
    release,
    releasedAge: releasedAge.length === 0 ? undefined : releasedAge,
    since:
      view.activatedAt === null
        ? undefined
        : agoWords(view.activatedAt, nowMs, { style: "compact" }),
    atMainHead: stage && sameCommit(view.version?.sha, mainHead),
    keyGap,
    firstDeploy,
    notCreated,
  });
  // The changes that go next. While a release is on its way, the ones it carries; what merged
  // after it waits for the next and is only counted.
  const waitingChanges = !flow.changesKnown
    ? NO_CHANGES
    : production
      ? // Until HQ answers the releases, every merged change would read as waiting.
        flow.releasesRead === "answered"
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
  const nextChanges = onItsWay?.carried ?? waitingChanges;
  const waitingCommits = production
    ? (onItsWay?.unlisted ?? flow.release.summary?.subjects)?.map((subject) => ({ subject }))
    : undefined;
  const pending = verbs.pending;
  const deployAgain = mayRunAgain
    ? {
        running: (service: string) =>
          pending.has(flowVerbKey({ kind: "redeploy", groupId, projectId, service })),
        onDeployAgain: (again: Parameters<typeof verbs.redeploy>[2]) =>
          said(verbs.redeploy(flow, projectId, again)),
      }
    : undefined;
  const runAgain =
    redeploy === undefined || (!mayRunAgain && runAgainHeld === undefined)
      ? undefined
      : {
          running: pending.has(
            flowVerbKey({ kind: "redeploy", groupId, projectId, service: redeploy.service }),
          ),
          refused: runAgainRefused,
          held: runAgainHeld,
          onRunAgain: () => said(verbs.redeploy(flow, projectId, redeploy)),
        };
  // The failure's presses, as a release's failed step offers them, from the same facts
  // (`wayOutInputOf`, `failedDeployWayOut`).
  const wayOut = failedDeployWayOut(
    wayOutInputOf({
      production,
      inFlight: flow.release.inFlight,
      releasing: verbs.pending.has(flowVerbKey({ kind: "release", groupId })),
      deploying: view.tone === "pending",
      notCreated: notCreated !== undefined,
      key: {
        keyHeld: declared?.keyHeld ?? true,
        keyInvalid: declared?.keyInvalid ?? false,
        mayKeep: mayKeepKey(projectId),
      },
      mayRenewKey: renewKey.onRenew !== undefined,
      problems: appProblems,
      job: redeploy?.after,
      again,
      mayRunAgain,
      runAgainHeld,
      fixer: fixer !== undefined,
      // Each failed part's log is on its own row.
      log: false,
    }),
  );
  const wayOutPress = (act: WayOutPress["act"]) =>
    wayOut.presses.find((press) => press.act === act);
  // The code services as HQ deploys them, once the recipe and the whole platform listing are read.
  const codeServices =
    declared === undefined ||
    !flow.recipeRead ||
    platform.state !== "known" ||
    platform.coverage !== "complete"
      ? undefined
      : rowsRunningAgain(services, askedAgain);
  const servicesWaiting =
    codeServices === undefined &&
    (platform.state === "unread" || platform.state === "reading" || flow.releasesRead === "unread");
  const tierStops =
    declared === undefined ? [] : stopTierStops({ tierStops: declared.tierStops, platform });
  const stopsUnverified = unverifiedStops(appProblems, projectId);

  const placeName = environmentTitle(stop.tier, stop.name);
  const headerLine =
    appPlace ??
    placeHeaderLine({
      tier: stop.tier,
      name: stop.name,
      projectId,
      view,
      releasing,
      failed: failedDeploys.length > 0,
    });
  const onRollBack = (tag: string, from: HTMLElement) => {
    openReview({ kind: "rollback", groupId, tag }, { from });
  };
  const verb = verdict.verb;
  // Where the key's renewal stands, while the verdict is still its key.
  const renewing = verb?.kind === "renew-key" ? renewKey.run : undefined;
  // A place the platform says is down, where no deploy failed: said as a failure.
  const down = headerLine.dot === "down" && verdict.tone !== "failed";
  // A release that created nothing it needed: the failure says it once, and its way out is the
  // next release's card in its ordinary form.
  const reviewNext = !down && verdict.reviewNext === true;
  const nextRelease = reviewNext ? { ...release, failed: undefined } : release;
  const releasingNow = production && (releasing !== undefined || release.releasing);
  const laterLine = releasingNow ? laterChangesLine(onItsWay?.later ?? 0) : undefined;
  const runs = view.version?.label;
  const panel = down
    ? {
        tone: "failed" as const,
        text: `${placeName} is down.`,
        detail: headerLine.words.slice(1).join(" · ") || undefined,
      }
    : // Renewed, until HQ says the key works: never the old sentence again.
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

  const actions = (
    <>
      {fixer === undefined ||
      panel.tone !== "failed" ||
      // A place that is down asks the Mate; a failed deploy, as its way out says.
      !(down || wayOutPress("ask-to-fix") !== undefined) ? null : (
        <Button
          onClick={() => {
            askMateToFix(
              fixer.mateProjectId,
              placeFixProblem({
                tier: stop.tier,
                title: placeName,
                text: panel.text,
                detail: panel.detail,
                down,
                serving: production ? live?.tag : undefined,
              }),
            );
          }}
          size="sm"
          variant={pressVariant(down ? undefined : wayOutPress("ask-to-fix"))}
        >
          {`Ask ${fixer.name} to fix it`}
        </Button>
      )}
      {!down &&
      wayOutPress("renew-key") !== undefined &&
      renewKey.onRenew !== undefined &&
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
      {!down && wayOutPress("run-again") !== undefined && runAgain !== undefined ? (
        <Button
          data-zerops-primary-action="Run again"
          disabled={runAgain.running}
          onClick={runAgain.onRunAgain}
          size="sm"
          variant={pressVariant(wayOutPress("run-again"))}
        >
          {flowVerbLabel("redeploy", runAgain.running)}
        </Button>
      ) : (
        <StopReadAgain projectId={projectId} />
      )}
    </>
  );
  const notes = [
    down || verdict.why === undefined ? undefined : verdict.why,
    down ? undefined : wayOut.heldBy,
  ].filter((note) => note !== undefined);
  const refusals = [
    runAgain?.refused ?? undefined,
    down || renewing?.kind !== "failed" ? undefined : renewing.words,
  ].filter((refusal) => refusal !== undefined);
  const failedLog = codeServices?.find(
    (row) => row.failed !== undefined && row.deployLog !== undefined,
  );
  const verdictNode = !verdictShown ? null : (
    <div className="grid min-w-0 gap-1.5" data-place-verdict={panel.tone ?? "calm"}>
      {panel.tone === "failed" ? (
        <Failure
          action={actions}
          cause={panel.text}
          details={
            failedLog?.deployLog === undefined ? undefined : (
              // A deploy that failed: its own log under Details, the one place to read why.
              <DeployLogDetails
                key={failedLog.deployLog.jobId}
                projectId={projectId}
                service={failedLog.hostname}
                target={failedLog.deployLog}
              />
            )
          }
          size="inline"
        >
          {[panel.detail, ...notes].filter((part) => part !== undefined).join(" ") || undefined}
        </Failure>
      ) : (
        <Row
          control={actions}
          controlStays
          line={
            [panel.detail, ...notes].filter((part) => part !== undefined).join(" ") || undefined
          }
          lineWraps
          size="sm"
          title={panel.text}
        />
      )}
      {refusals.map((refusal) => (
        <Failure cause={refusal} key={refusal} role="alert" size="line" />
      ))}
    </div>
  );

  const changeRows = nextChanges.map((pull) => {
    const open = !pull.merged;
    // A merged change waiting for a release is calm: its row says no word. An open one says
    // where it stands.
    const words = open ? (flowStandingLine(pull)?.words ?? "Open") : undefined;
    const mateName = mates.get(pull.mateProjectId)?.name;
    const mate = mates.get(pull.mateProjectId);
    return (
      <ChangeRow
        at={open ? pull.updatedAt : pull.mergedAt}
        face={
          mate === undefined ? undefined : (
            <MateFace shape={mate.shape} size={20} state="idle" tint={mate.tint} />
          )
        }
        key={String(pull.number)}
        line={words === undefined ? undefined : changeRowLine(mateName, words)}
        onOpen={(from) => {
          openReview({ kind: "change", groupId, number: pull.number }, { from });
        }}
        open={open}
        pull={pull}
        title={changeWorkTitle(pull)}
      />
    );
  });
  // Where HQ listed only the subjects (commits outside a Mate's change), they stand as rows.
  const subjectRows =
    changeRows.length === 0
      ? waitingCommits?.map((commit, index) => (
          <ChangeRow key={index} title={changeTitle(commit.subject)} />
        ))
      : undefined;
  const nextRows =
    changeRows.length === 0 && !subjectRows?.length && untold.length === 0 ? undefined : (
      <>
        <ChangeList label={production ? "Changes in the next release" : "Changes to approve"} page>
          {changeRows}
          {subjectRows}
        </ChangeList>
        {untold.length === 0 ? null : (
          <Text className="pt-1 pb-2" render={<p />} variant="description">
            {UNTOLD_WORDS.release(untold, "the next")}.
          </Text>
        )}
      </>
    );
  const nextShown = production
    ? release.offered || release.releasing || nextRows !== undefined
    : nextChanges.length > 0;
  const from = changesFrom(nextChanges.map((pull) => mates.get(pull.mateProjectId)?.name));

  const next = !nextShown ? null : production ? (
    <Section title={releasingNow ? `${PRODUCTION_RELEASING} now` : "Next release"}>
      <PlaceNextRelease
        creates={releasingNow ? undefined : createsFirstLine(missing)}
        from={from}
        ready={readyOfFlow(flow)}
        release={nextRelease}
      >
        {nextRows}
      </PlaceNextRelease>
      {laterLine === undefined ? null : (
        <Text render={<p />} variant="description">
          {laterLine}
        </Text>
      )}
    </Section>
  ) : (
    // The card's own title names the place: no section head says it again.
    <PlaceNextCard state="stage" title={stageNextTitle(nextChanges, placeName)}>
      {nextRows}
    </PlaceNextCard>
  );

  const releaseSection = !production ? null : releases.length > 0 ? (
    <PlaceReleaseHistory
      {...(carried === undefined
        ? {}
        : {
            carried: {
              carried,
              names,
              onOpenChange: openCarried,
              onExpandedChange: onReleaseExpanded,
            },
          })}
      groupId={groupId}
      liveBy={live?.by === undefined ? undefined : personName(live.by)}
      notDeployed={
        declared === undefined
          ? undefined
          : releasesNotDeployed({
              releases: flow.releases,
              failures: declared.releaseFailures,
              services: declared.services,
              stalled: flow.release.stalled,
            })
      }
      onRollBack={onRollBack}
      pending={pending}
      releases={releases}
      releasing={releasing}
      when={when}
    />
  ) : flow.releasesRead === "unread" ? (
    // Not answered yet: a place that runs something has some, so the slot holds their shape.
    runs === undefined ? null : (
      <Section title="Releases">
        <Card size="rows">
          <Loading count={2} label="Reading releases" shape="rows" />
        </Card>
      </Section>
    )
  ) : flow.releasesRead === "refused" ? null : (
    <Section title="Releases">
      <Card size="rows">
        <Row
          line={
            runs === undefined
              ? "A release puts what is merged on main live here, and each one is listed with the way back to it"
              : undefined
          }
          lineWraps
          size="sm"
          title={
            runs === undefined
              ? "No release yet"
              : `No releases are recorded for this production; it runs ${runs}`
          }
        />
      </Card>
    </Section>
  );

  const deploysSection = production ? null : (
    <Section line={DEPLOYS_ASIDE} title="Deploys">
      <Card size="md">
        {stage && repo !== undefined ? (
          <RecordedStageHistory
            changes={
              flow.changesKnown && declared !== undefined
                ? mergedChangesHere(flow.merged, declared.services)
                : undefined
            }
            key={repo}
            onOpenChange={openChange}
            publication={flow.repos?.find((entry) => entry.name === repo)}
            repo={{ appId: groupId, repo }}
          >
            <ZeropsRepositoryHistory
              here={stop.name}
              names={names}
              onOpenChange={openChange}
              repos={flow.repos}
              request={{ appId: groupId, repo, deployed }}
              tags={tags}
            />
          </RecordedStageHistory>
        ) : servicesWaiting ? (
          <Loading count={2} label="Reading its deploys" shape="rows" />
        ) : (
          <Text render={<p />} variant="description">
            No repository is declared for this environment&rsquo;s services, so its history cannot
            be read.
          </Text>
        )}
      </Card>
    </Section>
  );

  const answer = deployAnswer === undefined ? undefined : deployAnswerSaid(deployAnswer);
  const answered = new Map(
    answer?.environments
      .find(({ environment }) => environment === stop.name)
      ?.jobs.map((job) => [job.service, job] as const),
  );
  const listed = codeServices ?? NO_SERVICE_ROWS;
  // Jobs of services not listed yet (a recipe import among them), and HQ's note, stay here.
  const otherDeploys =
    deployAnswer === undefined
      ? undefined
      : {
          ...deployAnswer,
          jobs: deployAnswer.jobs.filter(
            ({ environment, service }) =>
              environment !== stop.name ||
              (!listed.some((row) => row.hostname === service) && !missing.includes(service ?? "")),
          ),
        };
  const { rows: table, slots } = placeServiceTable({
    code: listed,
    platform: undefined,
    notInZerops: missing,
  });
  // A production gets a service only by a release: HQ refuses the verb there.
  const addVerb = (hostname: string) => {
    if (!mayRunAgain || production) return null;
    const adding = pending.has(
      flowVerbKey({ kind: "add-service", groupId, projectId, service: hostname }),
    );
    return (
      <Button
        disabled={adding}
        onClick={() => said(verbs.addService(flow, projectId, hostname))}
        size="sm"
        variant="secondary"
      >
        {adding
          ? flowVerbLabel("add-service", true)
          : `${flowVerbLabel("add-service", false)} ${hostname}`}
      </Button>
    );
  };
  const serviceExtras =
    tierStops.length === 0 &&
    stopsUnverified.length === 0 &&
    otherDeploys === undefined ? undefined : (
      <>
        {tierStops.length === 0 ? null : (
          <StopTierStops
            projectId={projectId}
            rowClassName="grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 py-2"
            rows={tierStops}
          />
        )}
        {stopsUnverified.length === 0 ? null : (
          // Never drawn as stopped: HQ has not confirmed it, and says so until it does.
          <div className="grid gap-2" data-place-stop-unverified="">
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
            showEnvironment={otherDeploys.jobs.some(({ environment }) => environment !== stop.name)}
          />
        )}
      </>
    );

  const routeOffers = listed.flatMap((row) => row.offers);
  const onEnableRoute = (serviceId: string) => {
    void route.enable(projectId, serviceId);
  };
  return {
    verdict: verdictNode,
    next: (
      <>
        <RunningNow lines={runningNow ?? NOTHING_RUNNING} />
        {next}
        {verbs.trouble === null ? null : (
          // A verb that refused says so at the top, where the place's next step stands.
          <Failure cause={verbs.trouble} role="alert" size="line" />
        )}
      </>
    ),
    history: (
      <>
        <ProjectReadFailures recipe={recipeFailure} comparison={flow.release.comparisonFailure} />
        {releaseSection}
        {deploysSection}
      </>
    ),
    routeOf: (serviceId) =>
      routeOffer({
        offer: routeOffers.find((offer) => offer.serviceId === serviceId),
        enablingServiceId: route.enablingServiceId,
        onEnableRoute,
      }),
    routes: (addressed) => (
      <PlaceRouteOffers
        enablingServiceId={route.enablingServiceId}
        offers={routeOffers.filter(({ serviceId }) => !addressed.has(serviceId))}
        onEnableRoute={onEnableRoute}
        projectId={projectId}
      />
    ),
    services: (
      <PlaceServiceWork
        absentVerb={addVerb}
        answered={answered}
        byRelease={production}
        deployAgain={deployAgain}
        projectId={projectId}
        rows={table}
        said={verdict.detail}
        slots={slots}
      >
        {serviceExtras}
      </PlaceServiceWork>
    ),
  };
}

/**
 * Production's releases, newest first, each with the way back to it and, unfolded, the commits it
 * carried; past the first ones, the rest behind *N earlier releases*.
 */
export function PlaceReleaseHistory({
  releases,
  ...rows
}: Omit<React.ComponentProps<typeof ZeropsReleaseRows>, "every"> & {
  readonly releases: ReadonlyArray<FlowReleaseRow>;
}) {
  const [all, setAll] = useState(false);
  // One more than the list holds is listed too: a verb to show one row is no shorter than the row.
  const earlier = releases.length > RELEASES_SHOWN + 1 ? releases.length - RELEASES_SHOWN : 0;
  const listed = all || earlier === 0 ? releases : releases.slice(0, RELEASES_SHOWN);
  return (
    <Section count={releases.length} title="Releases">
      <Card className="@container/releases min-w-0" size="rows">
        <ReleaseList>
          <ZeropsReleaseRows {...rows} every={releases} releases={listed} />
          {earlier === 0 || all ? null : (
            <ReleaseListFoot>
              <Button onClick={() => setAll(true)} size="sm" variant="ghost">
                {earlierReleasesLabel(earlier)}
              </Button>
            </ReleaseListFoot>
          )}
        </ReleaseList>
      </Card>
    </Section>
  );
}
