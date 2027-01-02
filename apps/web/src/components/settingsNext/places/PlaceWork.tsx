/**
 * What a Stage or the Production does, on its page: the rows its one list (`PlaceRuns`) holds and
 * what stands beside them. On top, its failure with the presses that fix it (*Ask <Mate> to fix
 * it*, *Renew the key*, *Run again*, its log); what waits for its next release, or for the reader
 * before it reaches the Stage; a Stage behind its source with its *Update*; a press that refused.
 * Then what ran: Production's releases with the way back to each and who made their changes, each
 * opening its own sheet; a Stage's deploys, each change opening its review. Under its services,
 * what of them needs a person.
 *
 * Read from the application's flow (`projectFlows`) and HQ's records, while the page shows. What a
 * row says is `projectFlow.ts`'s (rule R5).
 */
import { GITHUB_DISCONNECTED } from "@t3tools/client-runtime/zerops/standingTable";
import { useAppNeedsYou } from "~/zerops/useNeedsYou";
import { useNowMs } from "~/zerops/useNowMs";
import type { ProjectId } from "@t3tools/contracts";
import { hqNavigation, placeStands } from "@t3tools/client-runtime/data";
import {
  type FlowPullRequest,
  flowStandingLine,
  flowVerbKey,
  flowVerbLabel,
  movedCount,
  type FlowReleaseRow,
  recordedLive,
  mergedChangesHere,
  releaseMoment,
  rollBackTags,
} from "@t3tools/client-runtime/zerops";
import {
  notInZerops,
  releaseNotCreated,
  serviceRows,
  rowsRunningAgain,
  stopFailedDeploys,
  stopRunAgain,
  failedDeployWayOut,
  placeWayOut,
  wayOutInputOf,
  type WayOutPress,
  stopKeyGap,
  stopTierStops,
  stopVerdict,
  stopView,
  type StopFailedDeploy,
  type StopServiceRow,
  type StopTierStop,
  type StopVerdictTone,
} from "@t3tools/client-runtime/zerops/flow";
import { environmentTitle } from "@t3tools/client-runtime/zerops/work/placeLine";
import type { RunningLine } from "@t3tools/client-runtime/zerops/activity/runningNow";
import {
  deployAnswerSaid,
  environmentFindings,
  problemSaid,
  problemsFix,
} from "@t3tools/client-runtime/zerops/hq";
import type { DeployLogTarget } from "@t3tools/client-runtime/zerops/hq";
import { agoWords } from "@t3tools/shared/timeWords";
import { Atom } from "effect/reactivity";
import { Fragment, useMemo, useState, type ReactElement, type ReactNode } from "react";

import { oneOrMany } from "@t3tools/shared/listWords";

import { GitHubIcon } from "~/components/Icons";
import { Button } from "~/components/ui/button";
import { LogoTile } from "~/components/ui/logo-tile";
import { Failure } from "~/components/ui/failure";
import { Spinner } from "~/components/ui/spinner";
import { StopReadAgain } from "~/components/zerops/StopReadAgain";
import { ZeropsDeployAnswer } from "~/components/zerops/ZeropsDeployAnswer";
import { DeployLogDetails } from "~/components/zerops/ZeropsDeployLog";
import { HqProblems } from "~/components/zerops/review/HqProblems";
import { PlaceChangesWait } from "~/components/zerops/place/PlaceNext";
import { PlaceOpens } from "~/components/zerops/place/PlaceSites";
import { makersOf } from "~/components/zerops/place/releaseSummary.logic";
import { useReleaseMoment } from "~/hooks/useHourClock";
import { useNextReleaseSummary } from "~/components/zerops/place/useNextReleaseSummary";
import { placeServiceTable, serviceNotAdded } from "~/components/zerops/place/place.logic";
import {
  changesOfRelease,
  changesWaitingForRelease,
  changesWaitingForStage,
  createsFirstLine,
  laterChangesLine,
  placeFixProblem,
  placeHeaderLine,
  stageNextTitle,
} from "~/components/zerops/place/placePage.logic";
import { failureSpeaks, readyOfFlow, RunningNow } from "~/components/zerops/system";
import { useApplicationPlaces } from "~/components/zerops/system/useApplicationPlaces";
import {
  placeUnderWay,
  type PlaceLine as PlaceLineData,
} from "~/components/zerops/projects/projectCard.logic";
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
import { useProjectFlows, useStopDeploymentsShown } from "~/zerops/projectFlows";
import { keyRenewPress } from "~/zerops/renewDeployKey.logic";
import { useOpenReview } from "~/zerops/review";
import { useEnvironmentDeployHeld, useEnvironmentDeployOffer } from "~/zerops/useChangeOffers";
import { useDeployKeyRenewal } from "~/zerops/useEnvironmentOperation";
import { useHqAppFailure } from "~/zerops/useHqAppDetail";
import { usePlaceAddresses } from "~/zerops/usePlaceAddresses";
import { useOlderReleasesList } from "~/zerops/useOlderReleases";
import { useMakerFaces, useReleaseAsker } from "~/zerops/releaseMakers";
import { useZeropsReviewMates } from "~/zerops/useZeropsReviewMates";
import { stageDeploysOf, stageRowOf } from "~/zerops/stage.logic";
import { useStageRecord } from "~/zerops/useStageSettings";
import { useStageUpdate } from "~/zerops/useStageUpdate";
import { ReleaseAhead } from "~/zerops/useReleaseServicePlan";

import { PageRow } from "../pageRows";
import { RepositoryPageLink } from "../SettingsSubPage";
import { PlaceServiceWork } from "./PlaceServiceWork";
import {
  ChangeRunRow,
  EveryCommitRow,
  FailedWords,
  NextReleaseRow,
  ReleaseRunRow,
  RunMark,
  StageDeployRunRow,
  type PlaceRunsRead,
} from "./PlaceRuns";

/** What the place page draws of what its place does, each in its own place on the page. */
export interface PlaceWorkParts {
  /**
   * Its list's first rows: its failure with the presses that fix it, what goes next, a Stage behind
   * its source, a press that refused. None where all is well or it is under way.
   */
  readonly top: ReadonlyArray<ReactElement>;
  /** What ran, newest first; none while it is being made or removed. */
  readonly runs: PlaceRunsRead | undefined;
  /** Its app, opened from the page's top (`PlaceOpens`); none while it is being made or removed. */
  readonly opens?: ReactNode;
  /** Over its list: what runs now and what could not be read. */
  readonly notes: ReactNode;
  /** Under its services: what of them needs a person. */
  readonly services: ReactNode;
  /**
   * The services HQ stopped because its setup no longer has them (`stopTierStops`): each is said on
   * its own row of the place's services, with its *Delete* (`withTierStops`).
   */
  readonly tierStops: ReadonlyArray<StopTierStop>;
  /**
   * Its line while it is being created or removed (`placeUnderWay`), as its row and the menu say
   * it: its list's one row, and nothing of what Zerops runs or a running place says.
   */
  readonly run?: PlaceLineData | undefined;
}

const NO_ROUTE_NAVIGATION = Atom.make(undefined);
const NO_CHANGES: ReadonlyArray<FlowPullRequest> = [];
/** A stop's parts before its flow has been read. */
const NO_SERVICE_ROWS: ReadonlyArray<StopServiceRow> = [];
/** What a stage lists in a production's place: it has no releases. */
const NO_RELEASES: ReadonlyArray<FlowReleaseRow> = [];
/** A stage, whose verdict never speaks of what production runs. */
const NO_UNTOLD: ReadonlyArray<string> = [];

const NOTHING_MISSING: ReadonlyArray<string> = [];
const NO_FAILED_DEPLOYS: ReadonlyArray<StopFailedDeploy> = [];

/** A way-out press on the page, the place's own: its lead the page's dark press, the rest quiet. */
const pressVariant = (press: WayOutPress | undefined) =>
  press?.look === "quiet" ? "ghost" : press?.look === "primary" ? "primary" : "secondary";

/** Parts of one note as sentences, each but the last ended; `undefined` where none. */
const sentences = (parts: ReadonlyArray<string>): string | undefined =>
  parts.length === 0
    ? undefined
    : parts
        .map((part, at) => (at === parts.length - 1 || /[.!?…]$/u.test(part) ? part : `${part}.`))
        .join(" ");

const NOTHING_RUNNING: ReadonlyArray<RunningLine> = [];

/** The key's gap with whether the viewer may renew it from the page; none stays none. */
const withRenewal = (gap: ReturnType<typeof stopKeyGap>, mayRenew: boolean) =>
  gap === undefined ? undefined : { ...gap, mayRenew };

/** A verdict's mark at its row's start. */
const VERDICT_MARK: Readonly<Record<StopVerdictTone, ReactNode>> = {
  failed: <RunMark tone="danger" />,
  attention: <RunMark tone="warning" />,
  ok: <RunMark tone="success" />,
  off: <RunMark tone="hollow" />,
  busy: (
    <span className="flex size-8 items-center justify-center">
      <Spinner size="xs" />
    </span>
  ),
};

/**
 * The place's verdict as its list's first row: its mark, its sentence, why under it (in red where it
 * failed), the presses that fix it, the failed deploy's log unfolding under it from *Log*, and what a
 * press refused.
 */
export function PlaceVerdictRow({
  tone,
  text,
  line,
  presses,
  log,
  refusals,
}: {
  readonly tone: StopVerdictTone | undefined;
  readonly text: string;
  readonly line: string | undefined;
  readonly presses: ReactNode;
  readonly log:
    | { readonly projectId: string; readonly service: string; readonly target: DeployLogTarget }
    | undefined;
  readonly refusals: ReadonlyArray<string>;
}) {
  const [logOpen, setLogOpen] = useState(false);
  const failed = tone === "failed";
  const below =
    (logOpen && log !== undefined) || refusals.length > 0 ? (
      <div className="grid min-w-0 gap-2">
        {logOpen && log !== undefined ? (
          <DeployLogDetails
            key={log.target.jobId}
            projectId={log.projectId}
            service={log.service}
            target={log.target}
          />
        ) : null}
        {refusals.map((refusal) => (
          <Failure cause={refusal} key={refusal} role="alert" size="line" />
        ))}
      </div>
    ) : undefined;
  return (
    <PageRow
      below={below}
      fix={
        <span className="flex flex-wrap items-center gap-1.5">
          {log === undefined ? null : (
            <Button
              aria-expanded={logOpen}
              onClick={() => setLogOpen(!logOpen)}
              size="sm"
              variant="ghost"
            >
              Log
            </Button>
          )}
          {presses}
        </span>
      }
      lead={VERDICT_MARK[tone ?? "off"]}
      line={line === undefined ? undefined : failed ? <FailedWords>{line}</FailedWords> : line}
      title={text}
    />
  );
}

/** A Zerops place's work, handed to what draws its page (`children`). */
export function PlaceWork({
  groupId,
  projectId,
  children,
}: {
  readonly groupId: string;
  /** The place's key: its Zerops project. */
  readonly projectId: string;
  readonly children: (work: PlaceWorkParts | undefined) => ReactNode;
}) {
  return children(usePlaceWork({ groupId, projectId: projectId as ProjectId }));
}

/**
 * The place's work, read while its page shows; none while its flow is unread or the grant withholds
 * the place, when the page draws its own facts alone.
 */
function usePlaceWork({
  groupId,
  projectId,
}: {
  readonly groupId: string;
  readonly projectId: ProjectId;
}): PlaceWorkParts | undefined {
  // Reading HQ's failure holds the application's detail (its recipe, its releases).
  const recipeFailure = useHqAppFailure(groupId);
  const orgId = useAccountOrgId();
  // HQ's findings on the application: navigation re-reads them on the commit that writes or
  // clears one, and says [] once none is left.
  const appProblems = useProjection(hqNavigation, orgId, NO_ROUTE_NAVIGATION)?.structure?.apps.find(
    (app) => app.id === groupId,
  )?.problems;
  const olderReleases = useOlderReleasesList(groupId);
  const { flows } = useProjectFlows(
    useMemo(() => [groupId], [groupId]),
    { older: olderReleases.ask },
  );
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
  const { withheldNotice } = useWithheldStops(flow?.environments);
  const withheld = withheldNotice(projectId);
  const repo = withheld === null ? stop?.versionRepository : undefined;
  const stage = stop?.tier === "stage";
  const stageRecord = useStageRecord(groupId, stage ? projectId : undefined);
  const production = stop?.tier === "production";
  const mainHead =
    repo === undefined
      ? undefined
      : (flow?.repos?.find(({ name }) => name === repo)?.mainHead ?? undefined);
  const openReview = useOpenReview();
  // When each release went out, as every release says it.
  const moment = useReleaseMoment();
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
  const makerFaces = useMakerFaces(groupId);
  // The next release as every place sums it up: how many changes, who made them, where it runs.
  const summed = useNextReleaseSummary(groupId);
  // Who asked for a roll back, as the organization's members are named.
  const personName = useReleaseAsker();
  // A branch Stage's Deploys are what it runs of its branch, never main's merged changes.
  const stageDeploys = stageDeploysOf(
    stageRecord,
    personName,
    flow?.stageEnvironments.find(({ id }) => id === stop?.id)?.jobs,
  );
  // Who a failure here is offered to: the person's own Mate in the project, used last first.
  const [fixer] = useFixMates({ projectId, groupId });
  const askMateToFix = useAskMateToFix();
  const addressRead = usePlaceAddresses(projectId);
  const { addresses, open: routes } = addressRead;
  const offers = useMemo(() => addresses.filter(({ state }) => state === "off"), [addresses]);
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
    flow === undefined || stop === undefined || withheld !== null
      ? NO_FAILED_DEPLOYS
      : stopFailedDeploys({ tier: stop.tier, rows: services, releases: flow.releases });
  // *Run again* asks HQ, by its rule for who develops the application.
  const mayRunAgain = useEnvironmentDeployOffer()(projectId);
  // A production's, where the project limits who merges: held, saying who releases.
  const runAgainHeld = useEnvironmentDeployHeld()(projectId);
  // The place's deploy key, renewed from its own sentence: the release sheet's verb, here.
  const renewKey = useDeployKeyRenewal(
    declared === undefined ? undefined : { appId: groupId, projectId, name: declared.environment },
  );
  // What HQ answered the last verb pressed here: why it refused, or the deploys it asked for, said
  // until the next.
  const notCreatedOf = (service: string) =>
    declared?.stageNotCreated?.find((entry) => entry.service === service);
  const [pressed, setPressed] = useState<{
    readonly service: string;
    /** The creation that had failed before the press: a newer one speaks instead of its answer. */
    readonly after: string | undefined;
    /** Where the setup files stood at the press: once they moved, its refusal no longer holds. */
    readonly recipe: string | undefined;
    readonly outcome: Awaited<ReturnType<typeof verbs.redeploy>>;
  }>();
  const outcome = pressed?.outcome;
  const superseded =
    pressed !== undefined &&
    (notCreatedOf(pressed.service)?.jobId !== pressed.after ||
      declared?.recipeHead !== pressed.recipe);
  const refusedOf = (service: string) =>
    pressed?.service !== service || pressed.outcome.ok || superseded ? undefined : pressed.outcome;
  const deployAnswer = outcome?.ok === true ? outcome.deploys : undefined;
  const said = (service: string, asked: ReturnType<typeof verbs.redeploy>) => {
    const after = notCreatedOf(service)?.jobId;
    const recipe = declared?.recipeHead;
    setPressed(undefined);
    // One press may ask for several parts: one refused is said, whatever the others answered.
    void asked.then((answer) =>
      setPressed((held) =>
        held !== undefined && !held.outcome.ok ? held : { service, after, recipe, outcome: answer },
      ),
    );
  };

  const { changes: asked } = useAppNeedsYou(groupId);
  const stageUpdates = useStageUpdate(
    groupId,
    useMemo(() => (stageRecord === undefined ? [] : [stageRecord.environment]), [stageRecord]),
  );

  if (flow === undefined || stop === undefined || withheld !== null) return undefined;

  const deployment = deployments.get(projectId) ?? UNREAD_DEPLOYMENT;
  const view = stopView({ deployment, row: stop, nowMs });
  const releases = production ? flow.releases : NO_RELEASES;
  const live = flow.releases.find(recordedLive);
  const releasingTag = flow.release.inFlight ?? (release.releasing ? release.tag : undefined);
  const releasing = production ? releasingTag : undefined;
  const releasedAge =
    live === undefined ? "" : (agoWords(releaseMoment(live), nowMs, { style: "compact" }) ?? "");
  // What failed is asked again from the verdict, all of it at one press; several, each from its own
  // row too. None of a release whose services were not created: HQ would deploy the part without them.
  const askedAgain = notCreated === undefined ? failedDeploys : NO_FAILED_DEPLOYS;
  const again = stopRunAgain(failedDeploys, notCreated !== undefined);
  const redeploys = again?.redeploys;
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
          stopKeyGap({ ...declared, project: stop.name }),
          renewKey.onRenew !== undefined,
        );
  const chip =
    application.lines.places[stop.id]?.chip ??
    ({
      label: production ? "prod" : "stage",
      state: "unverified",
    } as const);
  const verdict = stopVerdict({
    place: placeStands(chip, environmentTitle(stop.tier, stop.name)),
    tier: stop.tier,
    view,
    releaseFailure: production ? flow.releaseFailure : undefined,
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
    keyGap,
    firstDeploy,
    notCreated,
  });
  // Running now — and nothing a running Stage says (the changes waiting on it, its deploys).
  // Its row's run line, when it is under way: the page then says that line alone, as its row does.
  const run = appPlace !== undefined && placeUnderWay(appPlace) ? appPlace : undefined;
  // Still being made: one plain state from the press until it runs, its setting up and how far in.
  const making = verdict.settingUp === true || run !== undefined;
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
        ? changesWaitingForStage(flow.pullRequests, asked)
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
  // None deploys while the key needs renewal, which the verdict asks for alone.
  const deployAgain =
    mayRunAgain && keyGap === undefined
      ? {
          running: (service: string) =>
            pending.has(flowVerbKey({ kind: "redeploy", groupId, projectId, service })),
          onDeployAgain: (again: Parameters<typeof verbs.redeploy>[2]) =>
            said(again.service, verbs.redeploy(flow, projectId, again)),
        }
      : undefined;
  const runAgain =
    redeploys === undefined || (!mayRunAgain && runAgainHeld === undefined)
      ? undefined
      : {
          running: redeploys.some(({ service }) =>
            pending.has(flowVerbKey({ kind: "redeploy", groupId, projectId, service })),
          ),
          refused:
            redeploys
              .map(({ service }) => refusedOf(service)?.reason)
              .find((reason) => reason !== undefined) ?? null,
          held: runAgainHeld,
          onRunAgain: () => {
            for (const redeploy of redeploys)
              said(redeploy.service, verbs.redeploy(flow, projectId, redeploy));
          },
        };
  // The failure's presses, as a release's failed step offers them, from the same facts
  // (`wayOutInputOf`, `failedDeployWayOut`).
  const failureWayOut = failedDeployWayOut(
    wayOutInputOf({
      production,
      inFlight: flow.release.inFlight,
      releasing: verbs.pending.has(flowVerbKey({ kind: "release", groupId })),
      deploying: view.tone === "pending",
      notCreated: notCreated !== undefined,
      key: {
        keyHeld: declared?.keyHeld ?? true,
        keyInvalid: declared?.keyInvalid ?? false,
      },
      mayRenewKey: renewKey.onRenew !== undefined,
      problems: appProblems,
      job: failedDeploys[0]?.job,
      again,
      mayRunAgain,
      runAgainHeld,
      fixer: fixer !== undefined,
      // Each failed part's log is on its own row.
      log: false,
    }),
  );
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
  const findings = environmentFindings(appProblems, projectId);
  // The findings whose fix is the Mate's, as its press sends them.
  const mateFix = problemsFix(findings.filter((finding) => problemSaid(finding).asksMate));

  const placeName = environmentTitle(stop.tier, stop.name);
  const headerLine =
    appPlace ??
    placeHeaderLine({
      tier: stop.tier,
      name: stop.name,
      projectId,
      chip,
    });
  const onRollBack = (tag: string, from: HTMLElement) => {
    openReview({ kind: "rollback", groupId, tag }, { from });
  };
  const verb = verdict.verb;
  // Where the key's renewal stands, while the verdict is still its key.
  const renewing = verb?.kind === "renew-key" ? renewKey.run : undefined;
  // A place the platform says is down: said as a failure, with the deploy that failed beside it.
  const down = headerLine.dot === "down";
  // A release that created nothing it needed: the failure says it once, and its way out is the
  // next release's card in its ordinary form.
  const reviewNext = verdict.reviewNext === true;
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
    verdict.deploy !== undefined ||
    verdict.key !== undefined ||
    reviewNext ||
    making ||
    verdict.tone === "failed" ||
    (view.version === undefined &&
      (verdict.detail !== undefined || verdict.tone === "busy") &&
      verb?.kind !== "release" &&
      !(production && releasing !== undefined));

  const askToFix = (text: string, detail: string | undefined, isDown = false) => {
    if (fixer === undefined) return;
    askMateToFix(
      fixer.mateProjectId,
      placeFixProblem({
        tier: stop.tier,
        title: placeName,
        text,
        detail,
        down: isDown,
        serving: production ? live?.tag : undefined,
      }),
    );
  };
  const wayOut = placeWayOut(failureWayOut, { down, fixer: fixer !== undefined });
  const wayOutPress = (act: WayOutPress["act"]) =>
    wayOut.presses.find((press) => press.act === act);
  const actions = (
    <>
      {fixer === undefined ||
      (panel.tone !== "failed" && verdict.deploy === undefined) ||
      wayOutPress("ask-to-fix") === undefined ? null : (
        <Button
          onClick={() => {
            askToFix(
              panel.text,
              sentences(
                [panel.detail, verdict.deploy, verdict.why].filter((part) => part !== undefined),
              ),
              down,
            );
          }}
          size="sm"
          variant={pressVariant(wayOutPress("ask-to-fix"))}
        >
          {`Ask ${fixer.name} to fix it`}
        </Button>
      )}
      {wayOutPress("renew-key") !== undefined &&
      renewKey.onRenew !== undefined &&
      renewing?.kind !== "renewed" ? (
        <Button
          data-zerops-primary-action={keyRenewPress(renewing)}
          disabled={renewing?.kind === "working"}
          onClick={renewKey.onRenew}
          size="sm"
          variant={pressVariant(wayOutPress("renew-key"))}
        >
          {renewing?.kind === "working" ? "Renewing…" : keyRenewPress(renewing)}
        </Button>
      ) : null}
      {wayOutPress("run-again") !== undefined && runAgain !== undefined ? (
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
    verdict.deploy,
    verdict.why,
    wayOut.heldBy,
    renewing?.kind === "renewed" ? undefined : verdict.key,
  ].filter((note) => note !== undefined);
  const refusals = [
    runAgain?.refused ?? undefined,
    renewing?.kind !== "failed" ? undefined : renewing.words,
  ].filter((refusal) => refusal !== undefined);
  const failedLog = codeServices?.find(
    (row) =>
      row.failed !== undefined &&
      row.deployLog !== undefined &&
      (!production || failedDeploys.some((entry) => entry.redeploy?.after === row.failed?.job.id)),
  );
  const verdictRow = !verdictShown ? null : (
    <PlaceVerdictRow
      key="verdict"
      line={sentences([panel.detail, ...notes].filter((part) => part !== undefined))}
      log={
        (panel.tone !== "failed" && verdict.deploy === undefined) ||
        failedLog?.deployLog === undefined
          ? undefined
          : { projectId, service: failedLog.hostname, target: failedLog.deployLog }
      }
      presses={actions}
      refusals={refusals}
      text={panel.text}
      tone={panel.tone}
    />
  );

  // A Stage's changes GitHub holds (`step.github`) wait for it, not for the reader: one row per
  // repository says so, its press reconnecting it; the rest stand as changes to review.
  const githubHolds = (pull: (typeof nextChanges)[number]) =>
    !production && flowStandingLine(pull)?.step.github !== undefined;
  const reviewed = nextChanges.filter((pull) => !githubHolds(pull));
  const heldRepos = new Map<string, number>();
  for (const pull of nextChanges) {
    const repo = githubHolds(pull) ? pull.repos[0]?.repo : undefined;
    if (repo !== undefined) heldRepos.set(repo, (heldRepos.get(repo) ?? 0) + 1);
  }
  // Several repositories GitHub holds are each named; one is the page's own.
  const named = heldRepos.size > 1;
  const githubRows = [...heldRepos].map(([repo, count]) => (
    <PageRow
      fix={
        <Button
          render={<RepositoryPageLink groupId={groupId} query={{ view: "changes" }} repo={repo} />}
          size="sm"
        >
          Open
        </Button>
      }
      key={`github:${repo}`}
      lead={
        <LogoTile>
          <GitHubIcon />
        </LogoTile>
      }
      line={oneOrMany(count, "1 change waits for it", `${String(count)} changes wait for it`)}
      title={named ? `${GITHUB_DISCONNECTED} from ${repo}` : GITHUB_DISCONNECTED}
    />
  ));
  const changeRows = reviewed.map((pull) => (
    <ChangeRunRow
      change={pull}
      face={mates.get(pull.mateProjectId)}
      key={String(pull.number)}
      onOpen={(from) => {
        openReview({ kind: "change", groupId, number: pull.number }, { from });
      }}
      when={moment}
    />
  ));
  const nextShown = production
    ? release.offered ||
      release.releasing ||
      failureSpeaks(release) ||
      nextChanges.length > 0 ||
      (waitingCommits?.length ?? 0) > 0
    : reviewed.length > 0;
  // Production's next release; a Stage's changes that wait for the reader, each its own row once
  // the first unfolds. Production lists none: its sheet is their one list.
  const nextRow = !nextShown ? null : production ? (
    <NextReleaseRow
      count={summed.summary.kind === "waits" ? summed.summary.count : undefined}
      creates={releasingNow ? undefined : createsFirstLine(missing)}
      faces={summed.faces}
      key="next"
      later={laterLine}
      ready={readyOfFlow(flow)}
      release={nextRelease}
    />
  ) : (
    <PlaceChangesWait
      faces={[
        ...new Map(
          reviewed.flatMap((pull) => {
            const mate = mates.get(pull.mateProjectId);
            return mate === undefined ? [] : [[mate.mateProjectId, mate] as const];
          }),
        ).values(),
      ]}
      key="next"
      onReview={(from) => {
        const first = reviewed[0];
        if (first !== undefined)
          openReview({ kind: "change", groupId, number: first.number }, { from });
      }}
      title={stageNextTitle(reviewed, asked)}
    >
      {changeRows}
    </PlaceChangesWait>
  );

  // A Stage whose source moved past what it runs, with its Update where HQ offers it, and what holds
  // it or what its last one said.
  const follow = stageRowOf(stageRecord);
  const updated =
    stageRecord === undefined ? undefined : stageUpdates.stages[stageRecord.environment];
  const updateSaid =
    follow?.held ?? (updated === undefined || updated.kind === "updating" ? undefined : updated);
  const heldChange =
    updateSaid !== undefined && "change" in updateSaid ? updateSaid.change : undefined;
  const behindRow =
    follow === undefined ||
    stageRecord === undefined ||
    (!follow.behind && updateSaid === undefined) ? null : (
      <PageRow
        fix={
          follow.update || heldChange !== undefined ? (
            <span className="flex flex-wrap items-center gap-1.5">
              {heldChange === undefined ? null : (
                <Button
                  onClick={(event) => {
                    openReview(
                      { kind: "change", groupId, number: heldChange },
                      { from: event.currentTarget },
                    );
                  }}
                  size="sm"
                  variant="secondary"
                >
                  {`Review change #${String(heldChange)}`}
                </Button>
              )}
              {follow.update ? (
                <Button
                  disabled={updated?.kind === "updating"}
                  onClick={() => {
                    stageUpdates.update(stageRecord.environment);
                  }}
                  size="sm"
                >
                  {updated?.kind === "updating" ? "Updating…" : "Update"}
                </Button>
              ) : null}
            </span>
          ) : undefined
        }
        key="behind"
        lead={<RunMark tone={follow.behind ? "warning" : undefined} />}
        line={updateSaid?.words}
        title={
          follow.behind
            ? `Behind ${stageRecord.source.kind === "main" ? "the merged code" : follow.source}`
            : // Its last Update, until HQ says it runs its source's head.
              `Update ${placeName}`
        }
      />
    );

  // The releases Production may go back to, each with its way back on its row.
  const backTo = new Set(rollBackTags(releases));
  const releaseRuns: PlaceRunsRead | undefined = !production
    ? undefined
    : releases.length > 0
      ? {
          kind: "rows",
          rows: releases.map((entry) => {
            // Who made each change it recorded: its Mate, from the merged changes the flow holds.
            const recorded = entry.history?.changes ?? [];
            return (
              <ReleaseRunRow
                groupId={groupId}
                key={entry.tag}
                nameOf={personName}
                onOpen={(tag, from) => {
                  openReview({ kind: "release", groupId, tag }, { from });
                }}
                onRollBack={onRollBack}
                pending={pending}
                release={entry}
                backTo={backTo.has(entry.tag)}
                summary={{
                  count: entry.history === undefined ? undefined : recorded.length,
                  faces: makerFaces(
                    makersOf(
                      recorded.map(({ number }) => ({
                        mateProjectId: flow.merged.find((change) => change.number === number)
                          ?.mateProjectId,
                      })),
                    ),
                  ),
                }}
                when={moment}
              />
            );
          }),
          older: olderReleases.older,
        }
      : flow.releasesRead === "unread"
        ? // Not answered yet: a place that runs something has some, so the list holds their room.
          runs === undefined
          ? undefined
          : { kind: "reading" }
        : flow.releasesRead === "refused"
          ? undefined
          : {
              kind: "rows",
              rows: [],
              empty: (
                <PageRow
                  key="none"
                  lead={<RunMark tone={runs === undefined ? undefined : "success"} />}
                  line={
                    runs === undefined
                      ? "A release puts what is merged live here, with the way back to each one"
                      : undefined
                  }
                  title={runs === undefined ? "No release yet" : `It runs ${runs}`}
                />
              ),
            };

  const recorded =
    flow.changesKnown && declared !== undefined
      ? mergedChangesHere(flow.merged, declared.services)
      : undefined;
  const deployRuns: PlaceRunsRead | undefined = production
    ? undefined
    : stageDeploys !== undefined
      ? {
          kind: "rows",
          rows: stageDeploys.map((row) => <StageDeployRunRow key={row.key} row={row} />),
          empty: <PageRow key="none" lead={<RunMark />} title="Nothing deployed here yet" />,
        }
      : stage && repo !== undefined
        ? recorded === undefined
          ? { kind: "reading" }
          : {
              kind: "rows",
              rows: recorded.map((change) => (
                <ChangeRunRow
                  change={change}
                  face={mates.get(change.mateProjectId)}
                  key={String(change.number)}
                  onOpen={(from) => {
                    openReview({ kind: "change", groupId, number: change.number }, { from });
                  }}
                  when={moment}
                />
              )),
              empty: <PageRow key="none" lead={<RunMark />} title="Nothing deployed here yet" />,
              tail: <EveryCommitRow appId={groupId} key="commits" repo={repo} />,
            }
        : servicesWaiting
          ? { kind: "reading" }
          : {
              kind: "rows",
              rows: [],
              empty: (
                <PageRow
                  key="none"
                  lead={<RunMark />}
                  line="No repository is declared for its services, so what it deployed cannot be read"
                  title="Nothing to list"
                />
              ),
            };

  const answer = deployAnswer === undefined ? undefined : deployAnswerSaid(deployAnswer);
  const answered = new Map(
    answer?.environments
      .find(({ environment }) => environment === stop.name)
      ?.jobs.filter(
        ({ service }) =>
          service === null ||
          notCreatedOf(service) === undefined ||
          !(superseded && service === pressed?.service),
      )
      .map((job) => [job.service, job] as const),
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
        onClick={() => said(hostname, verbs.addService(flow, projectId, hostname))}
        size="sm"
        variant="secondary"
      >
        {adding
          ? flowVerbLabel("add-service", true)
          : `${flowVerbLabel("add-service", false)} ${hostname}`}
      </Button>
    );
  };
  const toldOf = (hostname: string) => {
    const refused = refusedOf(hostname);
    if (production || !missing.includes(hostname))
      // The failure above says its own part's refusal.
      return refused === undefined ||
        (runAgain !== undefined && redeploys?.length === 1 && redeploys[0]?.service === hostname)
        ? undefined
        : { line: refused.reason };
    const notAdded = serviceNotAdded({
      notCreated: notCreatedOf(hostname),
      refused,
      mayAdd: mayRunAgain,
      fixer: fixer !== undefined,
    });
    if (notAdded === undefined) return undefined;
    const { line, presses } = notAdded;
    return {
      line,
      control:
        presses.length === 0 ? null : (
          <span className="flex flex-wrap justify-end gap-2">
            {presses.map((press) =>
              press === "add" ? (
                <Fragment key={press}>{addVerb(hostname)}</Fragment>
              ) : fixer === undefined ? null : (
                <Button
                  key={press}
                  onClick={() => {
                    askToFix(`${hostname} is in the setup files, not in Zerops`, line);
                  }}
                  size="sm"
                  variant="secondary"
                >
                  {`Ask ${fixer.name} to fix it`}
                </Button>
              ),
            )}
          </span>
        ),
    };
  };
  const serviceExtras =
    findings.length === 0 && otherDeploys === undefined ? undefined : (
      <>
        {findings.length === 0 ? null : (
          // Each finding's own first line names the service and what it lacks.
          <div className="grid gap-2" data-place-findings="">
            <HqProblems asked={fixer !== undefined} problems={findings} />
            {fixer === undefined || mateFix === undefined ? null : (
              <Button
                className="justify-self-start"
                onClick={() => {
                  askMateToFix(fixer.mateProjectId, mateFix.problem);
                }}
                size="sm"
                variant="secondary"
              >
                {`Ask ${fixer.name} to fix it`}
              </Button>
            )}
          </div>
        )}
        {otherDeploys === undefined ? null : <ZeropsDeployAnswer answer={otherDeploys} />}
      </>
    );

  const refused = verbs.trouble;
  return {
    top:
      run !== undefined
        ? []
        : [
            ...(verdictRow === null ? [] : [verdictRow]),
            ...(making ? [] : githubRows),
            ...(making || nextRow === null ? [] : [nextRow]),
            ...(making || behindRow === null ? [] : [behindRow]),
            ...(refused === null
              ? []
              : [
                  // A verb that refused says so at the top, where the place's next step stands.
                  <PageRow
                    key="refused"
                    lead={<RunMark tone="danger" />}
                    title={<FailedWords>{refused}</FailedWords>}
                  />,
                ]),
          ],
    runs: production ? releaseRuns : making ? undefined : deployRuns,
    opens: making ? undefined : <PlaceOpens environmentId={stop.id} groupId={groupId} />,
    notes: (
      <>
        {run === undefined ? <RunningNow lines={runningNow ?? NOTHING_RUNNING} /> : null}
        {production && release.offered ? <ReleaseAhead groupId={groupId} /> : null}
        <ProjectReadFailures recipe={recipeFailure} comparison={flow.release.comparisonFailure} />
      </>
    ),
    run,
    tierStops,
    services: (
      <PlaceServiceWork
        absentVerb={addVerb}
        answered={answered}
        byRelease={production}
        deployAgain={deployAgain}
        projectId={projectId}
        rows={table}
        said={verdict.why ?? verdict.detail}
        slots={slots}
        toldOf={toldOf}
      >
        {serviceExtras}
      </PlaceServiceWork>
    ),
  };
}
