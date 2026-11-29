import { useAtomValue } from "@effect/atom-react";
import {
  draftModeHintWrite,
  shownHqAppChangesAtom,
  shownHqNavigationAtom,
  type HqAppDetailRead,
} from "@t3tools/client-runtime/data";
import {
  actOnBasePress,
  baseNote,
  baseNoteLines,
  baseRepairWords,
  blockingHolds,
  changeReference,
  changeReadoutOfRecord,
  historyAge,
  askMateLabel,
  acceptedVersionOfRun,
  isVersionRun,
  runDialog,
  runVersionOffer,
  runWarnings,
  type AcceptedRunVersion,
  type RunVersionOffer,
  type RunDialog,
  changeReviewActions,
  changeStandingWords,
  previewNotYetWords,
  reviewChangeVersion,
  type ConversationReader,
  type ReviewAction,
} from "@t3tools/client-runtime/zerops";
import {
  changeReviewLook,
  draftDisposition,
  type ChangeReviewLook,
} from "@t3tools/client-runtime/zerops/draftLook";
import {
  previewBuildParts,
  reviewPreviewOf,
  type PreviewBuildPart,
} from "@t3tools/client-runtime/zerops/partLook";
import {
  ConversationId,
  type EnvironmentId,
  type ZeropsUserId,
  type ZeropsVersionRun,
} from "@t3tools/contracts";
import { notMergedReasonWords } from "@t3tools/client-runtime/zerops/standingTable";
import { isManagedDataService } from "@t3tools/client-runtime/zerops/topology";
import {
  repoUrl,
  type ChangeLink,
  type HqChange,
  type ChangeMetadataResponse,
} from "@t3tools/shared/hqChanges";
import { Link, useParams, useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Button, InlineButton } from "~/components/ui/button";
import { Text } from "~/components/ui/text";
import { toastManager } from "~/lib/toasts";
import { randomUUID } from "~/lib/utils";
import { useThreadShells } from "~/state/entities";
import { buildThreadRouteParams, resolveThreadRouteRef } from "~/threadRoutes";
import { useOfficialHq } from "~/zerops/accountHq";
import { useAccountDataOptional, useProjectServices } from "~/zerops/accountData";
import { useAccountOperationsOptional } from "~/zerops/accountOperations";
import { pullRequestName } from "~/zerops/automatedMate.logic";
import { useChangeReviewPress } from "~/zerops/changeActs";
import { changeSeenKey, markChangeSeen } from "~/zerops/changeSeen";
import { useOpenDraft } from "~/zerops/openInMatePanel";
import { useAppsEnvironments } from "~/zerops/projectFlows";
import { reviewTargetKey, useOpenReview, useReviewQueue, type ReviewTarget } from "~/zerops/review";
import { queuedKey, reviewQueueAfterPress, reviewQueueView } from "~/zerops/reviewQueue.logic";
import {
  usePublishedRunVersions,
  useRunVersionCommands,
  useRunVersionReads,
  useRunVersionSource,
} from "~/zerops/useRunVersion";
import { useChangeDiscussion, type ChangeDiscussion } from "~/zerops/useChangeDiscussion";
import { useChangeOffers } from "~/zerops/useChangeOffers";
import { useMateConversationOffers } from "~/zerops/useMateReadOnly";
import { useNowMs } from "~/zerops/useNowMs";
import { useHqPictureSource, type ChangePictureSource } from "~/zerops/useProjectedHqPicture";
import { askMateThread, useAskMate } from "~/zerops/useAskMate";
import { useZeropsChangeCommits } from "~/zerops/useZeropsChangeCommits";
import { useZeropsChangeFileDiffs } from "~/zerops/useZeropsChangeFileDiffs";
import { useZeropsReviewMates } from "~/zerops/useZeropsReviewMates";
import { useZeropsChangeRun } from "~/zerops/useZeropsChangeRun";
import { useHqPersonNames, useHqProjectPerson } from "~/zerops/useZeropsMateOwners";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";

import {
  GitBrowserLink,
  gitCodeLink,
  gitFileLink,
  type GitRepoAt,
} from "../gitBrowser/GitBrowserLink";
import { RunVersionDialog, versionRunLabel } from "../RunVersionDialog";
import { DRAFT_MODE_HASH } from "../projectMerging/projectMerging.logic";
import { useChangeReviewRead, useMatePreviews, useReviewFiles } from "./reviewReads";
import { ReviewDescription } from "./ReviewDescription";
import { ReviewConversation } from "./ReviewConversation";
import { ReviewCommits } from "./ReviewCommits";
import type { ReviewFrame } from "./ZeropsReview.logic";
import { useReviewHold } from "./ZeropsReviewDialog";
import {
  ReviewFailed,
  ReviewFiles,
  ReviewSection,
  useReviewFold,
  ZeropsReviewSurface,
  type ReviewButton,
  type ReviewDiffState,
  type ReviewFaceProps,
  type ReviewFoldState,
  type ReviewQueueLine,
} from "./ZeropsReviewSurface";

type ChangeTarget = Extract<ReviewTarget, { readonly kind: "change" }>;
type WriteAction = Extract<ReviewAction, { readonly write: unknown }>;
const QUEUE_BEAT_MS = 1200;

interface ChangeReviewProps {
  readonly target: ChangeTarget;
  readonly frame?: ReviewFrame;
  readonly trail?: ReactNode;
  readonly titleId: string | undefined;
  readonly onClose: () => void;
  readonly back?: ReviewButton | undefined;
  readonly initialVersion?: number | undefined;
  readonly openFold?: "versions" | undefined;
}

export function ZeropsChangeReview(props: ChangeReviewProps) {
  const account = useAccountDataOptional();
  return (
    <LinkedChangeReview
      key={JSON.stringify([account?.orgId, reviewTargetKey(props.target)])}
      {...props}
    />
  );
}

function LinkedChangeReview({
  target,
  frame = "dialog",
  initialVersion,
  ...props
}: ChangeReviewProps) {
  const router = useRouter();
  const [version, setVersion] = useState(initialVersion);
  const [cursor, setCursor] = useState<string | undefined>();
  const link = { appId: target.groupId, repo: target.repository, number: target.number };
  const { read, readAgain, mateTier, openChanges, changes } = useChangeReviewRead(link, version);
  const operation = useChangeReviewPress(read, readAgain);
  useReviewHold(read.kind === "reading");
  const select = (action: Extract<ReviewAction, { press: "review" }>) => {
    if (operation.changing) return;
    setVersion(action.version);
    setCursor(undefined);
  };
  const onOpenPage =
    frame === "page"
      ? undefined
      : () => {
          props.onClose();
          void router.navigate({
            to: "/change/$groupId/$repository/$number",
            params: {
              groupId: target.groupId,
              repository: target.repository,
              number: String(target.number),
            },
          });
        };

  if (read.kind !== "read")
    return (
      <ChangeReviewView
        {...props}
        frame={frame}
        reading={read.kind === "reading"}
        onReadAgain={read.kind === "reading" ? undefined : readAgain}
        onOpenPage={onOpenPage}
      />
    );

  return (
    <AdmittedChangeReview
      {...props}
      changes={changes}
      cursor={cursor}
      detail={read.detail}
      frame={frame}
      key={version ?? "latest"}
      mateTier={mateTier}
      onCursor={setCursor}
      onOpenPage={onOpenPage}
      onSelect={select}
      openChanges={openChanges}
      operation={operation}
      target={target}
      version={version}
    />
  );
}

function AdmittedChangeReview({
  changes,
  cursor,
  detail,
  frame,
  mateTier,
  onCursor,
  onOpenPage,
  onSelect,
  openChanges,
  operation,
  target,
  version,
  ...props
}: ChangeReviewProps & {
  readonly changes: HqAppDetailRead["changes"];
  readonly openChanges: HqAppDetailRead["openChanges"];
  readonly detail: ChangeMetadataResponse;
  readonly frame: ReviewFrame;
  readonly mateTier: string | undefined;
  readonly version: number | undefined;
  readonly cursor: string | undefined;
  readonly onCursor: (cursor: string | undefined) => void;
  readonly onSelect: (action: Extract<ReviewAction, { press: "review" }>) => void;
  readonly onOpenPage: (() => void) | undefined;
  readonly operation: ReturnType<typeof useChangeReviewPress>;
}) {
  const { change, review } = detail;
  const look = changeReviewLook(change, version);
  const link = { appId: change.appId, repo: change.repo, number: change.number };
  const router = useRouter();
  const openReview = useOpenReview();
  const askMate = useAskMate({ onNavigate: props.onClose });
  const listed = useAtomValue(shownHqAppChangesAtom, (apps) => apps[change.appId]);
  const hqAddress = useOfficialHq()?.address;
  const session = useZeropsSessionOptional();
  const orgId = useAccountDataOptional()?.orgId;
  const operations = useAccountOperationsOptional();
  const hint = useAtomValue(
    shownHqNavigationAtom,
    (read) => read.structure?.apps.find((app) => app.id === change.appId)?.draftMode?.hint === true,
  );
  const hqLive = useAtomValue(shownHqNavigationAtom, (read) => read.link.kind === "live");
  const person = useHqProjectPerson(change.mateProjectId);
  const runSource = useRunVersionSource(change.mateProjectId);
  const conversation = useMateConversationOffers(runSource.environmentId ?? null, person?.entry);
  const watching = conversation.read && !conversation.write;
  const showHint = !watching && hint && look.draft && change.standing?.draft?.kind === "ready";
  useEffect(() => {
    if (!hqLive || !showHint || orgId == null || operations === null) return;
    const seen = draftModeHintWrite({ orgId, appId: change.appId }, showHint);
    if (seen === undefined) return;
    // The account coordinator folds every showing of this application hint into one send.
    void operations.submit(seen.intent, seen.requestId).catch(() => undefined);
  }, [change.appId, hqLive, operations, orgId, showHint]);
  const viewerId = session?.user?.id;
  const nameOf = useHqPersonNames(session?.activeOrganization?.id);
  const mates = useZeropsReviewMates(change.appId);
  const mate = mates.get(change.mateProjectId);
  const mateOwner = person?.owner;
  const mateName = mate?.name ?? "Mate";
  const versionRuns = useReviewVersionRuns({
    change,
    source: runSource,
    viewerId: watching ? undefined : viewerId,
    ownerId: mateOwner?.userId,
    mateName,
    address: hqAddress,
  });
  const previews = useAtomValue(
    shownHqNavigationAtom,
    (read) =>
      read.structure?.apps
        .find((app) => app.id === change.appId)
        ?.projects.find((project) => project.projectId === change.mateProjectId)?.mate?.preview,
  );
  const targets = useMatePreviews(
    change.appId,
    change.mateProjectId,
    mateTier,
    change.repo,
    hqAddress === undefined ? undefined : repoUrl(hqAddress, change.appId, change.repo),
    version === undefined ? draftDisposition(change) : "accepted",
    change.mateGone === true,
    change.branch,
  );
  const openDraft = useOpenDraft();
  const preview = reviewPreviewOf(link, previews);
  const previewLinks = targets.app.filter((part) =>
    preview.some((item) => item.service === part.service && item.version === look.version?.number),
  );
  const previewVersions = preview.map(({ version }) => version);
  const environments = useAppsEnvironments([change.appId])[change.appId];
  const delivery = {
    stageBuilding:
      change.mergedSha !== null &&
      environments?.environments?.some(
        (environment) =>
          environment.tier === "stage" &&
          environment.jobs.some(
            (job) =>
              job.state === "building" &&
              (job.sha === change.mergedSha || job.ref === change.mergedSha),
          ),
      ) === true,
    production:
      environments?.outside !== undefined
        ? ("outside" as const)
        : environments?.environments?.some(({ tier }) => tier === "production")
          ? ("release" as const)
          : undefined,
  };

  const commitsFold = useReviewFold();
  const conversationFold = useReviewFold();
  // HQ chooses the working discussion until the reader explicitly selects a version.
  const comments = useChangeDiscussion(
    !conversationFold.open ? null : { ...link, ...(version === undefined ? {} : { version }) },
  );
  const offers = useChangeOffers()(change.appId);
  const lastCommentAt = change.lastComment?.at;
  useEffect(() => {
    if (lastCommentAt !== undefined) {
      markChangeSeen(changeSeenKey(change.appId, change.repo, change.number), lastCommentAt);
    }
  }, [change.appId, change.number, change.repo, lastCommentAt]);

  const ref = look.version?.headRef ?? look.head ?? undefined;
  const files = useReviewFiles(detail, look);
  const readout = files.readout;
  const diffs = useZeropsChangeFileDiffs({
    ...link,
    base: readout.diffBase,
    head: look.head ?? undefined,
  });
  const commits = useZeropsChangeCommits(
    commitsFold.open && review.commits === null
      ? { link, head: look.head ?? undefined, version: look.version?.number, main: undefined }
      : null,
  );
  const shownCommits =
    review.commits === null
      ? commits.readout.kind === "read"
        ? { kind: "read" as const, value: commits.readout.value.commits }
        : commits.readout
      : { kind: "read" as const, value: readout.commits };
  const at: GitRepoAt = { appId: change.appId, repo: change.repo };
  const code = ref === undefined ? undefined : { ...at, sha: ref };
  const pictures = useHqPictureSource();
  const run = useZeropsChangeRun(
    look.draft
      ? {
          appId: change.appId,
          mateProjectId: change.mateProjectId,
          number: change.number,
          repository: change.repo,
        }
      : null,
  );
  const runRef = run.threadRef;
  const reviewQueue = useReviewQueue();
  const queue = frame === "dialog" ? reviewQueue : null;
  const reviewingTogether = queue !== null;
  const open = useMemo(
    () =>
      !reviewingTogether || openChanges === undefined
        ? undefined
        : new Set(openChanges.map(({ repo, number }) => queuedKey({ repository: repo, number }))),
    [openChanges, reviewingTogether],
  );
  const acknowledged = operation.acknowledged?.write;
  const confirmed =
    acknowledged?.kind === "merge-reviewed-change" &&
    change.standing?.change?.kind === "merged" &&
    ("expectedVersion" in acknowledged
      ? change.acceptedVersion?.number === acknowledged.expectedVersion
      : change.landedHead === acknowledged.expectedHead)
      ? "merged"
      : acknowledged?.kind === "ask-version-merge" &&
          change.acceptedVersion?.number === acknowledged.expectedVersion &&
          change.asked?.userId === acknowledged.userId
        ? "asked"
        : undefined;
  const recorded = queue?.queue.done.has(queuedKey(target)) === true;
  const markDone = queue?.pressed;
  useEffect(() => {
    if (!recorded && confirmed !== undefined) markDone?.(target, confirmed);
  }, [confirmed, markDone, recorded, target]);

  const next = queue === null ? undefined : reviewQueueAfterPress(queue.queue, open);
  const go = queue?.go;
  useEffect(() => {
    if (go === undefined || next === undefined || operation.changing) return;
    // Keep the confirmed answer visible for the queue's usual beat before changing sheets.
    const timer = setTimeout(() => go(next), QUEUE_BEAT_MS);
    return () => clearTimeout(timer);
  }, [go, next, operation.changing]);
  const queueView = queue === null ? undefined : reviewQueueView(queue.queue, open);
  const queueLine =
    queue === null || queueView === undefined
      ? undefined
      : {
          words: queueView.words,
          arrived: queue.queue.arrived,
          onPrevious:
            queueView.previous === undefined ? undefined : queue.go.bind(null, queueView.previous),
          onNext: queueView.next === undefined ? undefined : queue.go.bind(null, queueView.next),
        };

  const reviewView = (
    <ChangeReviewView
      {...props}
      commentable={!watching && offers?.comment === true}
      commentUnavailable={!hqLive}
      comments={comments}
      commits={shownCommits}
      commitsFold={commitsFold}
      conversationFold={conversationFold}
      detail={detail}
      delivery={delivery}
      diffs={diffs}
      files={files}
      face={mate}
      frame={frame}
      hqAddress={hqAddress}
      mateName={mateName}
      mateOwnerId={mateOwner?.userId}
      modeHintLink={
        showHint ? (
          <InlineButton
            onClick={props.onClose}
            render={
              <Link
                hash={DRAFT_MODE_HASH}
                hashScrollIntoView={false}
                params={{ groupId: change.appId }}
                to="/group/$groupId/flow"
              />
            }
          >
            Choose how
          </InlineButton>
        ) : undefined
      }
      nameOf={nameOf}
      mateNameOf={(id) => mates.get(id)?.name}
      relatedChange={(number) => {
        const matches = (row: RelatedChange & { readonly repo: string; readonly number: number }) =>
          row.repo === change.repo && row.number === number;
        return changes?.find(matches) ?? listed?.find(matches);
      }}
      onAskMate={
        !watching && person?.mine === true && change.mateGone !== true
          ? (mateProjectId, prompt, subject) =>
              askMate(mateProjectId, prompt, {
                branch: change.branch,
                repositoryUrl:
                  hqAddress === undefined
                    ? undefined
                    : repoUrl(hqAddress, subject.appId, subject.repo),
                about: {
                  kind: "change",
                  repo: subject.repo,
                  number: subject.number,
                  ...(look.head === null ? {} : { head: look.head }),
                },
                send: true,
              })
          : undefined
      }
      onViewBase={(base, from) => {
        if (frame === "dialog") {
          openReview(
            { kind: "change", groupId: base.appId, repository: base.repo, number: base.number },
            { from },
          );
          return;
        }
        void router.navigate({
          to: "/change/$groupId/$repository/$number",
          params: { groupId: base.appId, repository: base.repo, number: String(base.number) },
        });
      }}
      onOpenDraft={
        targets.draft.kind === "openable" && targets.draft.state === "running" && look.draft
          ? () => {
              props.onClose();
              openDraft(change.mateProjectId, target);
            }
          : undefined
      }
      onOpenPage={onOpenPage}
      onOpenRun={
        runRef === undefined
          ? undefined
          : () => {
              props.onClose();
              void router.navigate({
                to: "/$environmentId/$threadId",
                params: buildThreadRouteParams(runRef),
              });
            }
      }
      onPress={watching ? undefined : operation.press}
      onReadAgain={operation.reread}
      onRetry={watching ? undefined : operation.retry}
      onRetryCommits={commits.retry}
      onSelect={onSelect}
      operation={operation}
      baseRepairsBlocked={!hqLive}
      pictures={pictures}
      previewLinks={previewLinks}
      previewVersions={previewVersions}
      queue={queueLine}
      selectedVersion={version}
      versionRuns={versionRuns.controls}
      taskHref={
        change.task === undefined
          ? undefined
          : router.buildLocation({
              to: "/group/$groupId/board",
              params: { groupId: change.appId },
              search: { task: change.task.id },
            }).href
      }
      onOlderVersions={
        change.versionsNext === undefined ? undefined : () => onCursor(change.versionsNext)
      }
      versionsPager={
        cursor === undefined ? undefined : (
          <ReviewVersionPages
            cursor={cursor}
            link={link}
            onCursor={onCursor}
            onSelect={onSelect}
            selectedVersion={version}
            previewVersions={previewVersions}
            versionRuns={versionRuns.controls}
          />
        )
      }
      viewerId={viewerId}
      watching={watching}
      code={code}
    />
  );
  return (
    <>
      {reviewView}
      {versionRuns.dialog}
    </>
  );
}

const NO_RUNS: ReadonlyArray<ZeropsVersionRun> = [];
type VersionSummary = ChangeReviewLook["versions"][number];

interface ReviewVersionRuns {
  readonly offer: (number: number) => RunVersionOffer | null;
  readonly start: (version: VersionSummary) => void;
  readonly stop: (runId: string) => void;
}

function useReviewVersionRuns({
  change,
  source,
  viewerId,
  ownerId,
  mateName,
  address,
}: {
  readonly change: HqChange;
  readonly source: ReturnType<typeof useRunVersionSource>;
  readonly viewerId: ZeropsUserId | undefined;
  readonly ownerId: string | undefined;
  readonly mateName: string;
  readonly address: string | undefined;
}) {
  const { environmentId, supported, runs } = source;
  const commands = useRunVersionCommands();
  const ofThisMate = viewerId !== undefined && viewerId === ownerId;
  const route = useParams({ strict: false, select: resolveThreadRouteRef });
  const shells = useThreadShells();
  const repo = address === undefined ? undefined : repoUrl(address, change.appId, change.repo);
  const thread = useMemo(
    () =>
      environmentId === undefined || !ofThisMate
        ? undefined
        : askMateThread(
            shells.filter(
              (shell) => shell.environmentId === environmentId && shell.archivedAt === null,
            ),
            route?.environmentId === environmentId ? route.threadId : undefined,
            change.branch,
            repo,
          ),
    [change.branch, environmentId, ofThisMate, repo, route?.environmentId, route?.threadId, shells],
  );
  const active = runs ?? NO_RUNS;
  const [selected, setSelected] = useState<VersionSummary>();
  const link = { appId: change.appId, repo: change.repo, number: change.number };
  const accepted = change.acceptedVersion;
  const requests = active
    .filter(
      (run) =>
        run.change === change.number && run.version !== accepted?.number && run.state !== "stopped",
    )
    .map((run) => ({ link, version: run.version }));
  const needsSelected = selected !== undefined && selected.number !== accepted?.number;
  if (needsSelected) requests.push({ link, version: selected.number });
  const reads = useRunVersionReads(requests);
  const isEligible = supported && runs !== undefined;
  const canStart =
    ofThisMate && commands !== undefined && repo !== undefined && thread !== undefined;
  const controls: ReviewVersionRuns = {
    offer: (number) => {
      const published = active.find(
        (run) =>
          run.change === change.number &&
          run.version === number &&
          (run.state === "starting" || run.state === "running") &&
          (accepted?.number === number
            ? isVersionRun(run, {
                change: change.number,
                version: number,
                builtTree: accepted.builtTree,
              })
            : reads.forVersion({ link, version: number })?.kind === "read" &&
              acceptedVersionOfRun(run, change.mateProjectId, reads.versions) !== undefined),
      );
      if (
        published === undefined &&
        active.some(
          (run) =>
            run.change === change.number &&
            run.version === number &&
            (run.state === "starting" || run.state === "running"),
        ) &&
        accepted?.number !== number
      ) {
        const read = reads.forVersion({ link, version: number });
        if (read === undefined || read.kind === "reading") return null;
      }
      return runVersionOffer({
        owner: published === undefined ? canStart : ofThisMate && commands !== undefined,
        accepted: true,
        builtTree: accepted?.number === number ? accepted.builtTree : undefined,
        supported: isEligible,
        run: published,
      });
    },
    start: setSelected,
    stop: (runId) => {
      if (environmentId === undefined || commands === undefined || !ofThisMate) return;
      void commands.stop(environmentId, runId).then((answer) => {
        const message =
          answer.kind !== "answer"
            ? answer.reason
            : answer.value !== null && "refused" in answer.value
              ? answer.value.refused.message
              : undefined;
        if (message !== undefined)
          toastManager.add({
            title: "Could not stop the version",
            description: message,
            type: "error",
          });
      });
    },
  };

  const read = !needsSelected ? undefined : reads.forVersion({ link, version: selected.number });
  const version =
    selected === undefined
      ? undefined
      : accepted?.number === selected.number
        ? accepted
        : read?.kind === "read" && read.detail.change.acceptedVersion?.number === selected.number
          ? read.detail.change.acceptedVersion
          : undefined;
  const problem =
    version?.builtTree === null
      ? "This version has no recorded build."
      : read === undefined || read.kind === "reading"
        ? undefined
        : read.kind === "unavailable" || read.kind === "refused"
          ? read.reason
          : version === undefined
            ? "HQ could not read this accepted version."
            : undefined;

  return {
    controls,
    dialog:
      selected === undefined ||
      commands === undefined ||
      repo === undefined ||
      thread === undefined ||
      environmentId === undefined ||
      viewerId === undefined ||
      !ofThisMate ? null : (
        <LiveVersionRun
          key={`${environmentId}/${change.repo}/${change.number}/${selected.number}`}
          change={change}
          commands={commands}
          environmentId={environmentId}
          mateName={mateName}
          onClose={() => setSelected(undefined)}
          origin={ConversationId.make(thread.id)}
          owner={viewerId}
          problem={problem}
          repo={repo}
          runs={runs}
          summary={selected}
          version={version}
        />
      ),
  };
}

function LiveVersionRun({
  change,
  commands,
  environmentId,
  mateName,
  onClose,
  origin,
  owner,
  problem,
  repo,
  runs,
  summary,
  version,
}: {
  readonly change: HqChange;
  readonly commands: NonNullable<ReturnType<typeof useRunVersionCommands>>;
  readonly environmentId: EnvironmentId;
  readonly mateName: string;
  readonly onClose: () => void;
  readonly origin: ConversationId;
  readonly owner: ZeropsUserId;
  readonly problem: string | undefined;
  readonly repo: string;
  readonly runs: ReadonlyArray<ZeropsVersionRun> | undefined;
  readonly summary: VersionSummary;
  readonly version: AcceptedRunVersion | undefined;
}) {
  const [state, dispatch] = useReducer(runDialog, { kind: "confirm" } satisfies RunDialog);
  const submitted = useRef<RunDialog>(undefined);
  const [stopFailure, setStopFailure] = useState<string>();
  const { services } = useProjectServices(change.mateProjectId);
  const builtRef = version?.builtRef;
  const builtTree = version?.builtTree ?? undefined;
  const checking = state.kind === "confirm" && state.check === undefined;
  useEffect(() => {
    if (!checking) return;
    if (problem !== undefined) {
      dispatch({ kind: "unavailable", reason: problem });
      return;
    }
    if (builtRef === undefined || builtTree === undefined) return;
    let reading = true;
    void commands.check(environmentId, { repo, builtRef, builtTree }).then((answer) => {
      if (!reading) return;
      if (answer.kind !== "answer") dispatch({ kind: "unavailable", reason: answer.reason });
      else if ("refused" in answer.value)
        dispatch({ kind: "refused", refusal: answer.value.refused });
      else dispatch({ kind: "check", check: answer.value });
    });
    return () => {
      reading = false;
    };
  }, [builtRef, builtTree, checking, commands, environmentId, problem, repo]);
  const following = state.kind === "starting" || state.kind === "running";
  const followId = following ? state.runId : undefined;
  useEffect(() => {
    if (following && runs !== undefined) dispatch({ kind: "snapshot", runs });
  }, [followId, following, runs]);
  useEffect(() => {
    if (state.kind === "closed") onClose();
  }, [onClose, state.kind]);

  const liveRuns = runs ?? NO_RUNS;
  const published = usePublishedRunVersions(change.appId, liveRuns);
  const holderNames = Object.fromEntries(
    liveRuns.flatMap((run) => {
      const accepted = acceptedVersionOfRun(run, change.mateProjectId, [change, ...published]);
      return accepted === undefined ? [] : [[run.id, versionRunLabel(accepted)]];
    }),
  );
  if (state.kind === "closed") return null;
  const mine = liveRuns.find(
    (run) => run.person === owner && (run.state === "starting" || run.state === "running"),
  );
  const replace = state.kind === "confirm" ? (state.replace ?? mine?.id) : undefined;
  const replacement =
    replace === undefined
      ? undefined
      : (holderNames[replace] ??
        (mine?.id === replace
          ? `version ${mine.version} of change ${mine.change}`
          : `run ${replace}`));

  return (
    <RunVersionDialog
      state={state}
      version={version ?? summary}
      mateName={mateName}
      ownerId={owner}
      runs={liveRuns}
      warnings={
        version === undefined
          ? [{ kind: "today" }]
          : runWarnings({
              version,
              versions: change.versions ?? [],
              check: state.kind === "confirm" ? state.check : undefined,
              keepsData: services?.some(isManagedDataService) === true,
            })
      }
      holderNames={holderNames}
      replacement={replacement}
      stopFailure={stopFailure}
      onClose={() => dispatch({ kind: "close" })}
      onAgain={() => dispatch({ kind: "again" })}
      onStop={(runId) => {
        setStopFailure(undefined);
        void commands.stop(environmentId, runId).then((answer) => {
          if (answer.kind !== "answer") setStopFailure(answer.reason);
          else if (answer.value !== null && "refused" in answer.value)
            setStopFailure(answer.value.refused.message);
          else dispatch({ kind: "stopped", runId });
        });
      }}
      onRun={() => {
        if (
          state.kind !== "confirm" ||
          state.check === undefined ||
          version === undefined ||
          builtTree === undefined ||
          submitted.current === state
        )
          return;
        submitted.current = state;
        const request = randomUUID();
        const press = {
          request,
          change: change.number,
          version: version.number,
          builtTree,
          person: owner,
          origin,
          before: liveRuns.map(({ id }) => id),
        };
        dispatch({ kind: "run", press });
        void commands
          .start(environmentId, owner, {
            repo,
            change: change.number,
            version: version.number,
            builtRef: version.builtRef,
            builtTree,
            conversationId: origin,
            request,
            ...(replace === undefined ? {} : { replace }),
          })
          .then((answer) => {
            if (answer.kind === "answer") {
              if ("refused" in answer.value)
                dispatch({ kind: "refused", request, refusal: answer.value.refused });
              else dispatch({ kind: "receipt", request, runId: answer.value.id });
            } else if (answer.kind === "unavailable")
              dispatch({ kind: "unavailable", request, reason: answer.reason });
            else dispatch({ kind: "uncertain", request, reason: answer.reason });
          });
      }}
    />
  );
}

function VersionRunPresses({
  version,
  offer,
  controls,
}: {
  readonly version: VersionSummary;
  readonly offer: RunVersionOffer;
  readonly controls: ReviewVersionRuns;
}) {
  if (offer.kind === "start")
    return (
      <Button variant="secondary" size="sm" onClick={() => controls.start(version)}>
        Run this version
      </Button>
    );
  return (
    <>
      {offer.addresses.map((address) => (
        <Button
          key={address}
          render={<a href={address} rel="noreferrer" target="_blank" />}
          size="sm"
          variant="secondary"
        >
          Open
        </Button>
      ))}
      {offer.stop === null ? null : (
        <Button size="sm" variant="destructive" onClick={controls.stop.bind(null, offer.stop)}>
          Stop it
        </Button>
      )}
    </>
  );
}

function GitTask({ title, href }: { readonly title: string; readonly href: string }) {
  return (
    <Button render={<a href={href} />} size="sm" variant="link">
      {title}
    </Button>
  );
}

function ReviewVersionPages({
  link,
  cursor,
  onCursor,
  onSelect,
  selectedVersion,
  previewVersions,
  versionRuns,
}: {
  readonly link: { readonly appId: string; readonly repo: string; readonly number: number };
  readonly cursor: string | undefined;
  readonly onCursor: (cursor: string | undefined) => void;
  readonly onSelect: NonNullable<ChangeReviewViewProps["onSelect"]>;
  readonly selectedVersion: number | undefined;
  readonly previewVersions: ReadonlyArray<number>;
  readonly versionRuns?: ReviewVersionRuns | undefined;
}) {
  const { read, readAgain } = useChangeReviewRead(link, selectedVersion, cursor);
  const now = useNowMs();
  return (
    <>
      {cursor === undefined ? null : (
        <Button size="sm" variant="ghost" onClick={() => onCursor(undefined)}>
          Newest versions
        </Button>
      )}
      {read.kind === "read" ? (
        <>
          <VersionList
            versions={read.detail.change.versions ?? []}
            selectedVersion={selectedVersion}
            onSelect={onSelect}
            previewVersions={previewVersions}
            now={now}
            versionRuns={versionRuns}
          />
          {read.detail.change.versionsNext === undefined ? null : (
            <Button
              size="sm"
              variant="link"
              onClick={() => onCursor(read.detail.change.versionsNext)}
            >
              Older versions
            </Button>
          )}
        </>
      ) : read.kind === "reading" ? (
        "Reading versions…"
      ) : (
        <ReviewFailed
          what="The versions couldn't be read."
          reason="HQ could not read these versions."
          onRetry={readAgain}
        />
      )}
    </>
  );
}

type Commits = Parameters<typeof ReviewCommits>[0]["commits"];
type RelatedChange = {
  readonly title: string;
  readonly authorUserId?: string | null | undefined;
};

export interface ChangeReviewViewProps {
  readonly detail?: ChangeMetadataResponse | undefined;
  readonly watching?: boolean;
  readonly frame?: ReviewFrame | undefined;
  readonly trail?: ReactNode;
  readonly reading?: boolean | undefined;
  readonly titleId?: string | undefined;
  readonly selectedVersion?: number | undefined;
  readonly mateName?: string | undefined;
  readonly mateOwnerId?: string | undefined;
  readonly modeHintLink?: ReactNode;
  readonly viewerId?: string | undefined;
  readonly nameOf?: ((userId: string) => string | undefined) | undefined;
  readonly mateNameOf?: ConversationReader["mateNameOf"] | undefined;
  readonly relatedChange?: ((number: number) => RelatedChange | undefined) | undefined;
  readonly face?: ReviewFaceProps | undefined;
  readonly hqAddress?: string | undefined;
  readonly now?: number | undefined;
  readonly code?: (GitRepoAt & { readonly sha: string }) | undefined;
  readonly confirmsDrop?: boolean | undefined;
  readonly operation?:
    | {
        readonly blocked: boolean;
        readonly changing?: boolean;
        readonly moved: boolean;
        readonly movedPress?: WriteAction["press"] | undefined;
        readonly reason: string | undefined;
      }
    | undefined;
  readonly commits?: Commits | undefined;
  readonly files?: ReturnType<typeof useReviewFiles> | undefined;
  readonly diffs?:
    | { readonly diffOf: (path: string) => ReviewDiffState; readonly ask?: (path: string) => void }
    | undefined;
  readonly commitsFold?: ReviewFoldState | undefined;
  readonly conversationFold?: ReviewFoldState | undefined;
  readonly comments?: ChangeDiscussion | undefined;
  readonly commentable?: boolean | undefined;
  readonly commentUnavailable?: boolean | undefined;
  readonly pictures?: ChangePictureSource | undefined;
  readonly previewLinks?:
    | ReadonlyArray<{ readonly service: string; readonly url: string }>
    | undefined;
  readonly previewVersions?: ReadonlyArray<number> | undefined;
  readonly versionsPager?: ReactNode;
  readonly versionRuns?: ReviewVersionRuns | undefined;
  readonly delivery?:
    | {
        readonly stageBuilding: boolean;
        readonly production: "outside" | "release" | undefined;
      }
    | undefined;
  readonly taskHref?: string | undefined;
  readonly openFold?: "conversation" | "versions" | undefined;
  readonly openFiles?: ReadonlyArray<string> | undefined;
  readonly queue?: ReviewQueueLine | undefined;
  readonly onOpenDraft?: (() => void) | undefined;
  readonly onOlderVersions?: (() => void) | undefined;
  readonly onOpenRun?: (() => void) | undefined;
  readonly onOpenPage?: (() => void) | undefined;
  readonly onAskMate?:
    | ((mateProjectId: string, prompt: string, link: ChangeLink) => void)
    | undefined;
  readonly baseRepairsBlocked?: boolean | undefined;
  readonly onViewBase?: ((link: ChangeLink, from: HTMLElement) => void) | undefined;
  readonly onPress?: ((action: WriteAction) => void) | undefined;
  readonly onSelect?: ((action: Extract<ReviewAction, { press: "review" }>) => void) | undefined;
  readonly onReadAgain?: (() => void) | undefined;
  readonly onRetry?: (() => void) | undefined;
  readonly onRetryCommits?: (() => void) | undefined;
  readonly onClose: () => void;
  readonly back?: ReviewButton | undefined;
}

const NAME_UNKNOWN = () => undefined;
const DIFF_READING = () => ({ kind: "reading" }) as const;
const NO_COMMITS = { kind: "reading" } as const;

export function ChangeReviewView({
  detail,
  frame = "dialog",
  mateName = "Mate",
  nameOf = NAME_UNKNOWN,
  ...props
}: ChangeReviewViewProps) {
  const clock = useNowMs(props.now === undefined && detail !== undefined);
  const now = props.now ?? clock;
  const [confirmation, setConfirmation] = useState<WriteAction | null>(null);
  const [initialConfirm, setInitialConfirm] = useState(props.confirmsDrop === true);
  const description = useReviewFold(true);
  const files = useReviewFold((props.openFiles?.length ?? 0) > 0);
  const checks = useReviewFold();
  const versions = useReviewFold(props.openFold === "versions");
  const commits = useReviewFold();
  const conversation = useReviewFold(props.openFold === "conversation");
  if (detail === undefined) {
    const title = props.reading === true ? "Reading change…" : "Change unavailable";
    return (
      <ZeropsReviewSurface
        kind="change"
        kindLabel="Change"
        frame={frame}
        trail={props.trail}
        title={title}
        titleId={props.titleId}
        verdict={{ state: "checking", tone: "quiet", title, why: "", fix: undefined }}
        verdictInLine={false}
        whySaid={false}
        consequence=""
        onClose={props.onClose}
        answers={
          props.onReadAgain === undefined ? undefined : (
            <Button onClick={props.onReadAgain}>Read again</Button>
          )
        }
      />
    );
  }

  const { change } = detail;
  const look = changeReviewLook(change, props.selectedVersion, props.onAskMate !== undefined);
  const titleOf = (number: number) => props.relatedChange?.(number)?.title;
  const notes = baseNoteLines(baseNote(change), titleOf, look.title);
  const runVersion = look.version;
  const runOffer =
    runVersion === undefined ? null : (props.versionRuns?.offer(runVersion.number) ?? null);
  const actions = changeReviewActions(change, look, props.mateOwnerId);
  const parts = previewBuildParts(change.previewBuild);
  const writes = props.watching
    ? []
    : actions.flatMap((action) => (action.press === "review" ? [] : [action]));
  const basePresses = look.row?.basePresses?.filter(
    (press) => !props.watching || press.kind === "view-base",
  );
  const firstAccept = writes.find(
    ({ press }) => press === "accept" || press === "accept-merge",
  )?.press;
  const acceptLabel =
    firstAccept === "accept-merge"
      ? "Accept only"
      : look.row?.phraseKey === "failed" && !writes.some(({ press }) => press === "accept-merge")
        ? "Accept again"
        : "Accept";
  const readerWords = changeStandingWords(change, look.row, {
    userId: props.viewerId,
    person: nameOf,
  });
  const { draftFor } = readerWords;
  const copy = sheetStandingWords(change, look, {
    readerWords,
    mateName,
    now,
    nameOf,
    mateOwnerId: props.mateOwnerId,
    conflictCount: detail.review.conflictPaths.length,
    parts,
    relatedChange: props.relatedChange,
    delivery: props.delivery,
  });
  const moved = props.operation?.moved === true;
  const movedPress = props.operation?.movedPress;
  const offeredDrop = writes.find((action) => action.press === "drop");
  const drop =
    offeredDrop === undefined
      ? undefined
      : (confirmation ?? (initialConfirm ? offeredDrop : undefined));
  const droppingDraft =
    drop?.write.kind === "close-reviewed-change" && "expectedText" in drop.write;
  const readout = props.files?.readout ?? changeReadoutOfRecord(change, detail.review);
  const repoAt = props.code;
  const pr = change.pullRequest;
  const github =
    pr === undefined ? undefined : (
      <InlineButton render={<a href={pr.url} rel="noreferrer" target="_blank" />}>
        {pullRequestName(pr)} on GitHub
      </InlineButton>
    );
  const label = look.draft ? (readerWords.draftLabel ?? "Draft") : "Change";
  const fileCount = !readout.filesKnown
    ? undefined
    : `${readout.files.length}${readout.filesCut ? "+" : ""} ${readout.files.length === 1 ? "file" : "files"}`;
  const previewLinks = props.previewLinks ?? [];
  const refused = props.operation?.reason;
  const writeDisabled = props.operation?.blocked === true;
  const selected = props.selectedVersion;
  const latest =
    props.onSelect === undefined
      ? undefined
      : () => props.onSelect?.(reviewChangeVersion(undefined));
  return (
    <ZeropsReviewSurface
      back={props.back}
      consequence=""
      elsewhere={github}
      face={props.face}
      frame={frame}
      kind="change"
      kindLabel={label}
      meta={fileCount === undefined ? mateName : `${mateName} · ${fileCount}`}
      notice={
        notes.length === 0 && props.modeHintLink === undefined ? undefined : (
          <>
            {notes.map((line, index) => (
              <Text key={index} render={<p />} variant="meta">
                {line}
              </Text>
            ))}
            {props.modeHintLink === undefined ? null : (
              <Text className="mt-2" render={<p />} variant="remark">
                You can let {mateName}'s drafts move by themselves. {props.modeHintLink}
              </Text>
            )}
          </>
        )
      }
      onClose={props.onClose}
      onOpenPage={props.onOpenPage}
      queue={props.queue}
      title={look.title}
      titleId={props.titleId}
      trail={props.trail}
      verdict={{
        state: look.row?.phraseKey ?? "unknown",
        tone: moved ? "attention" : (copy.tone ?? "quiet"),
        title: moved
          ? `${mateName} changed this since you opened it`
          : draftFor === undefined || !look.draft
            ? copy.title
            : `Draft · only ${draftFor} is asked`,
        why: moved
          ? movedPress === undefined || movedPress === "accept" || movedPress === "accept-merge"
            ? "Nothing was accepted."
            : "The request did not change it."
          : copy.body,
        fix: undefined,
      }}
      whySaid={moved || copy.body.length > 0}
      headerActions={
        props.onOpenDraft === undefined &&
        previewLinks.length === 0 &&
        repoAt === undefined &&
        runOffer === null ? undefined : (
          <>
            {props.onOpenDraft === undefined ? null : (
              <Button onClick={props.onOpenDraft} size="sm" variant="secondary">
                Open draft
              </Button>
            )}
            {previewLinks.map((part) => (
              <Button
                key={part.service}
                render={<a href={part.url} rel="noreferrer" target="_blank" />}
                size="sm"
                variant="secondary"
              >
                Open Preview{previewLinks.length === 1 ? "" : ` · ${part.service}`}
              </Button>
            ))}
            {runVersion === undefined ||
            runOffer === null ||
            props.versionRuns === undefined ? null : (
              <VersionRunPresses
                version={runVersion}
                offer={runOffer}
                controls={props.versionRuns}
              />
            )}
            {repoAt === undefined ? null : (
              <GitBrowserLink to={gitCodeLink(repoAt, repoAt.sha)}>Code</GitBrowserLink>
            )}
          </>
        )
      }
      answers={
        writes.length === 0 &&
        (!props.watching || !basePresses?.length) &&
        refused === undefined &&
        !moved ? undefined : moved ? (
          <Button onClick={props.onReadAgain}>Show the new version</Button>
        ) : drop != null ? (
          <Alert surface="tint" variant="warning">
            <AlertTitle>Drop “{look.title}”?</AlertTitle>
            <AlertDescription>
              {droppingDraft ? "The draft ends." : "The change ends for everyone."} Its branch stays
              in {mateName}'s code.
              {pr?.state === "open" ? <> {github} closes.</> : null}
            </AlertDescription>
            <AlertAction>
              <Button
                variant="destructive"
                disabled={writeDisabled}
                onClick={() => {
                  setConfirmation(null);
                  setInitialConfirm(false);
                  props.onPress?.(drop);
                }}
              >
                Drop it
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setConfirmation(null);
                  setInitialConfirm(false);
                }}
              >
                Cancel
              </Button>
            </AlertAction>
          </Alert>
        ) : (
          <>
            {basePresses?.map((press, index) => {
              const viewing = press.kind === "view-base";
              const related =
                press.number === undefined ? "its base" : changeReference(press.number, titleOf);
              const label = viewing
                ? `View ${related}`
                : baseRepairWords(press.kind, mateName, `"${look.title}"`, related).label;
              return (
                <Button
                  disabled={
                    viewing
                      ? props.onViewBase === undefined
                      : writeDisabled || props.baseRepairsBlocked
                  }
                  key={press.kind}
                  variant={index === 0 ? "primary" : "secondary"}
                  onClick={(event) => {
                    const from = event.currentTarget;
                    actOnBasePress(change, press, {
                      mate: mateName,
                      title: `"${look.title}"`,
                      titleOf,
                      askMate: (mateProjectId, prompt, subject) =>
                        props.onAskMate?.(mateProjectId, prompt, subject),
                      view: (base) => props.onViewBase?.(base, from),
                    });
                  }}
                >
                  {label}
                </Button>
              );
            })}
            {writes.map((action) => (
              <Button
                disabled={writeDisabled}
                key={
                  action.write.kind === "ask-version-merge"
                    ? `ask:${action.write.userId}`
                    : action.press
                }
                onClick={() =>
                  action.press === "drop" ? setConfirmation(action) : props.onPress?.(action)
                }
                variant={
                  action.press === firstAccept ||
                  action.press === "merge" ||
                  action.press === "not-now" ||
                  action.press === "try-again"
                    ? "primary"
                    : "secondary"
                }
              >
                {actionWords(action, change, nameOf, mateName, acceptLabel)}
              </Button>
            ))}
            {refused === undefined ? null : (
              <ReviewFailed
                what="HQ could not complete the request."
                reason={refused}
                onRetry={props.onRetry ?? props.onReadAgain}
              />
            )}
          </>
        )
      }
    >
      {change.task === undefined || props.taskHref === undefined ? null : (
        <GitTask href={props.taskHref} title={change.task.title} />
      )}
      {selected === undefined ? null : (
        <ReviewSection
          title={`Version ${selected}`}
          action={
            latest === undefined ? undefined : (
              <Button
                disabled={props.operation?.changing === true}
                size="sm"
                onClick={latest}
                variant="link"
              >
                Show latest
              </Button>
            )
          }
        >
          {null}
        </ReviewSection>
      )}
      <ReviewDescription
        code={repoAt}
        description={look.body}
        fold={description}
        hqAddress={props.hqAddress}
        onOpenRun={props.onOpenRun}
        pictures={props.pictures}
        reading={false}
      />
      <ReviewSection
        title="Files"
        count={readout.filesKnown ? String(readout.files.length) : undefined}
        fold={files}
      >
        <ReviewFiles
          failed={props.files?.reason}
          diffOf={props.diffs?.diffOf ?? DIFF_READING}
          fileAt={
            repoAt === undefined ? undefined : (path) => gitFileLink(repoAt, repoAt.sha, path)
          }
          files={props.files?.loading === true ? undefined : readout.files}
          initiallyOpen={props.openFiles}
          notRecorded={
            readout.filesKnown || props.files?.loading === true
              ? undefined
              : { onShow: props.files?.show }
          }
          onOpen={props.diffs?.ask}
          onRetry={props.files?.retry}
        />
      </ReviewSection>
      <ReviewSection title="Checks" fold={checks}>
        <BuildChecks parts={parts} />
      </ReviewSection>
      <ReviewCommits
        at={repoAt}
        commits={props.commits ?? NO_COMMITS}
        fold={props.commitsFold ?? commits}
        now={now}
        onRetry={props.onRetryCommits}
        cut={detail.review.commitsTruncated}
      />
      {props.comments === undefined ? null : (
        <ReviewConversation
          change={change}
          commentable={props.commentable === true}
          comments={props.comments}
          count={change.comments}
          draftKey={JSON.stringify([change.appId, change.repo, change.number, selected])}
          fold={props.conversationFold ?? conversation}
          frame={frame}
          now={now}
          reader={{
            userId: props.viewerId,
            nameOf,
            mateNameOf:
              props.mateNameOf ?? ((id) => (id === change.mateProjectId ? mateName : undefined)),
          }}
          unavailable={props.commentUnavailable === true}
        />
      )}
      <ReviewSection title="Versions" count={String(look.versions.length)} fold={versions}>
        {props.versionsPager ?? (
          <>
            <VersionList
              now={now}
              onSelect={props.onSelect}
              previewVersions={props.previewVersions ?? []}
              selectedVersion={selected ?? look.version?.number}
              versions={look.versions}
              versionRuns={props.versionRuns}
            />
            {props.onOlderVersions === undefined ? null : (
              <Button onClick={props.onOlderVersions} size="sm" variant="link">
                Older versions
              </Button>
            )}
          </>
        )}
      </ReviewSection>
    </ZeropsReviewSurface>
  );
}

function VersionList({
  now,
  onSelect,
  previewVersions,
  selectedVersion,
  versions,
  versionRuns,
}: {
  readonly now: number;
  readonly onSelect: ChangeReviewViewProps["onSelect"];
  readonly previewVersions: ReadonlyArray<number>;
  readonly selectedVersion: number | undefined;
  readonly versions: ChangeReviewLook["versions"];
  readonly versionRuns?: ReviewVersionRuns | undefined;
}) {
  return versions.length === 0 ? (
    <p>No versions yet.</p>
  ) : (
    <ol>
      {versions.map((version) => {
        const offer = versionRuns?.offer(version.number) ?? null;
        return (
          <li className="flex flex-wrap items-center gap-1" key={version.number}>
            <Button
              aria-current={selectedVersion === version.number ? "true" : undefined}
              onClick={() => onSelect?.(reviewChangeVersion(version.number))}
              size="sm"
              variant="ghost"
            >
              Version {version.number} · accepted {versionTime(version.acceptedAt, now)}
              {previewVersions.includes(version.number) ? " · on the Preview" : ""}
              {offer?.kind === "active" && offer.running ? " · running" : ""}
            </Button>
            {offer === null || versionRuns === undefined ? null : (
              <VersionRunPresses version={version} offer={offer} controls={versionRuns} />
            )}
          </li>
        );
      })}
    </ol>
  );
}

const CLOCK = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
function versionTime(at: string, now: number): string {
  const time = new Date(at);
  const today = new Date(now);
  if (time.toDateString() === today.toDateString()) return `today ${CLOCK.format(time)}`;
  today.setDate(today.getDate() - 1);
  return time.toDateString() === today.toDateString()
    ? `yesterday ${CLOCK.format(time)}`
    : DATE.format(time);
}

function actionWords(
  action: WriteAction,
  change: HqChange,
  nameOf: NonNullable<ChangeReviewViewProps["nameOf"]>,
  mateName: string,
  acceptLabel: string,
): string {
  switch (action.press) {
    case "accept":
      return acceptLabel;
    case "accept-merge":
      return "Accept and merge";
    case "not-now":
      return "Not now";
    case "try-again":
      return "Let it try again";
    case "stop":
      return "Stop";
    case "rebuild":
      return "Rebuild Preview";
    case "merge":
      return "Merge";
    case "ask": {
      const name =
        action.write.kind === "ask-version-merge" ? nameOf(action.write.userId) : undefined;
      if (change.asked !== undefined)
        return name === undefined ? "Ask another person" : `Ask ${name} instead`;
      return name === undefined ? "Ask to merge" : `Ask ${name} to merge`;
    }
    case "take-back":
      return "Take it back";
    case "ask-mate":
      return askMateLabel(mateName);
    case "drop":
      return "Drop it";
    case "hand-author": {
      const name =
        action.write.kind === "hand-draft-author" ? nameOf(action.write.userId) : undefined;
      return name === undefined ? "Hand to the Mate's owner" : `Hand to ${name}`;
    }
  }
}

interface StandingWords {
  readonly title: string;
  readonly body: string;
  readonly tone?: "asks" | "attention" | "failed" | "busy" | "done" | "quiet";
}

type BuildPhase = PreviewBuildPart["steps"][number]["phase"];
const BUILD_PHASE_WORDS: Readonly<Record<BuildPhase, string>> = {
  build: "Build",
  deploy: "Deploy",
  health: "Health check",
};

function failedParts(parts: ReadonlyArray<PreviewBuildPart>): string {
  return parts
    .flatMap(({ name, result }) => {
      if (result?.outcome !== "failed" && result?.outcome !== "unavailable") return [];
      const phase =
        result.phase === undefined ? "" : `${BUILD_PHASE_WORDS[result.phase].toLowerCase()} `;
      const state = result.outcome === "failed" ? "failed" : "did not answer";
      const reason = result.reason === undefined ? "" : `: ${result.reason.replace(/\.$/u, "")}`;
      return [`${name} · ${phase}${state}${reason}.`];
    })
    .join(" ");
}

function buildSteps(parts: ReadonlyArray<PreviewBuildPart>): string {
  return parts
    .flatMap(({ name, steps }) =>
      steps.length === 0
        ? []
        : [`${name}: ${steps.map(({ phase }) => BUILD_PHASE_WORDS[phase]).join(" → ")}.`],
    )
    .join(" ");
}

function BuildChecks({ parts }: { readonly parts: ReadonlyArray<PreviewBuildPart> }) {
  if (parts.length === 0) return "No checks recorded.";
  return (
    <dl className="space-y-3">
      {parts.map(({ name, steps, result }) => (
        <div key={name}>
          <dt className="font-medium">{name}</dt>
          <dd className="text-muted-foreground">
            {steps
              .map(({ phase, state }) => `${BUILD_PHASE_WORDS[phase]} · ${BUILD_STEP_WORDS[state]}`)
              .join(" / ")}
            {result === undefined ? null : (
              <div>
                {result.outcome === "ok"
                  ? "Passed"
                  : result.outcome === "not_run"
                    ? "Did not run"
                    : failedParts([{ name, result, steps }])}
              </div>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

const BUILD_STEP_WORDS = {
  started: "in progress",
  passed: "passed",
  failed: "failed",
  queued: "not reached",
} as const;

function reviewAge(at: string | undefined, now: number): string | undefined {
  const age = historyAge(at, now);
  if (age === undefined || age === "now") return age;
  return age.endsWith("m") ? `${age.slice(0, -1)} min ago` : `${age} ago`;
}

function sheetStandingWords(
  change: HqChange,
  look: ChangeReviewLook,
  {
    conflictCount,
    delivery,
    mateName,
    mateOwnerId,
    nameOf,
    now,
    parts,
    readerWords,
    relatedChange,
  }: {
    readonly conflictCount: number;
    readonly delivery: ChangeReviewViewProps["delivery"];
    readonly mateName: string;
    readonly mateOwnerId: string | undefined;
    readonly nameOf: NonNullable<ChangeReviewViewProps["nameOf"]>;
    readonly now: number;
    readonly parts: ReadonlyArray<PreviewBuildPart>;
    readonly readerWords: ReturnType<typeof changeStandingWords>;
    readonly relatedChange: ChangeReviewViewProps["relatedChange"];
  },
): StandingWords {
  const { authorName, authorInSentence, authorSubject, accept, ready, stopped } = readerWords;
  const key = look.row?.phraseKey;
  const titleOf = (number: number) => relatedChange?.(number)?.title;
  const base =
    change.base === undefined ? "its base" : changeReference(change.base.number, titleOf);
  const acceptedAt = change.acceptedVersion?.acceptedAt;
  const acceptedTime = acceptedAt === undefined ? undefined : CLOCK.format(new Date(acceptedAt));
  const stepLine = buildSteps(parts);
  const note = look.row?.noteKey;
  const thenMerges = note === "then-merges" ? "Then it merges." : "";
  const rule = note === "accepted-by-rule" ? `${look.row?.noteWords ?? "Accepted by rule"}.` : "";
  const accepting = (body: string): StandingWords => ({
    title: "On its way to the Preview",
    body: [body, thenMerges].filter(Boolean).join(" "),
    tone: "busy",
  });
  const failure = failedParts(parts);
  const failureLine = failure !== "" ? `${failure} ` : "";
  const readyTitle = look.row?.tone === "asks" ? "Draft · only you are asked" : "Draft";
  if ((key === "ready" || key === "working") && change.standing?.change?.kind === "newer-work") {
    return {
      title: `New work since ${authorInSentence} accepted it`,
      body: `The change still has the version ${authorInSentence} accepted${acceptedTime === undefined ? "" : ` at ${acceptedTime}`}. ${key === "ready" ? `${accept} offers this version instead.` : `${mateName} has not described the new work yet.`}`,
    };
  }
  switch (key) {
    case "working":
      return { title: "Draft", body: `${mateName} has not described this work yet.` };
    case "ready":
    case "ready-after-failure":
    case "ready-could-not-build":
      return {
        title: readyTitle,
        body: `${ready} If it passes there, it becomes a change${change.mergeRoute?.via === "github" ? " and Mate opens its PR on GitHub" : ""}.`,
      };
    case "ready-first-version":
    case "ready-built-while-working":
      return {
        title: `${key === "ready-first-version" ? "First version" : readyTitle} · already on the Preview`,
        body: `${mateName} built it there while working. Open the Preview, then accept it. Accept only checks that it still answers.`,
      };
    case "accepting-already-built":
      return accepting("Already built · checking that it answers");
    case "accepting-building":
      return accepting(stepLine);
    case "accepting-waiting-offline":
      return accepting(`${mateName} is offline.`);
    case "accepting-waiting-stage":
      return accepting(`${mateName} waits for a stage.`);
    case "accepting-unavailable":
      return accepting(
        change.standing?.draft?.kind === "accepting" &&
          change.standing.draft.reason === "unavailable"
          ? `A stage did not answer. ${mateName} tries again at ${CLOCK.format(new Date(change.standing.draft.retryAt))}.`
          : "A stage did not answer.",
      );
    case "failed":
      return {
        title: "Did not pass on the Preview",
        body: `${failureLine}This version did not become a change.${acceptedAt === undefined ? "" : ` The change still has the version ${authorInSentence} accepted before.`}`,
        tone: "failed",
      };
    case "rule-stopped": {
      const explanation = "It did not pass on the Preview again.";
      const next = look.row?.presses.includes("accept")
        ? ` Tell ${mateName} what to change, or accept it yourself.`
        : "";
      return {
        title: "Automatic accept stopped",
        body: `${explanation}${next}`,
        tone: "failed",
      };
    }
    case "blocked-not-your-mate": {
      const who = mateOwnerId === undefined ? undefined : nameOf(mateOwnerId);
      return {
        title:
          who === undefined
            ? `${mateName} works with somebody else now`
            : `${mateName} works with ${who} now`,
        body: `Only the person ${mateName} works with can accept its drafts.`,
      };
    }
    case "blocked-base-not-accepted":
      return {
        title: `Built on ${base}, which is not accepted yet`,
        body: `Accept ${base} first.`,
      };
    case "blocked-base-dropped":
    case "base-dropped":
      return {
        title: `Built on ${base}, which was dropped`,
        body: "This change still contains the base's work.",
      };
    case "blocked-holds-other-work": {
      const numbers = blockingHolds(change.holds);
      const names = numbers.map((number) => {
        const label = changeReference(number, titleOf);
        const author = relatedChange?.(number)?.authorUserId;
        const owner = author == null ? undefined : nameOf(author);
        return owner === undefined ? label : `${owner}'s ${label}`;
      });
      return {
        title: `Contains ${numbers.length === 1 ? changeReference(numbers[0]!, titleOf) : "other work"}`,
        body: `${names.length > 0 ? `It contains ${names.join(", ")}. ` : ""}${mateName} can declare a base or remove the held work.`,
      };
    }
    case "base-first":
      return {
        title: `Merge ${base} first`,
        body: `"${look.title}" is built on ${base}. It can merge once ${base} is merged.`,
      };
    case "merge-waits-base":
      return {
        title: "Merges when ready",
        body: `Waiting for ${base} to merge.`,
      };
    case "ready-stopped":
      return {
        title: "Stopped",
        body: `${stopped} It changed nothing others see. A build that already started may still finish, so the Preview may show part of it.`,
      };
    case "sending-pending":
    case "sending-behind":
    case "sending-diverged":
      return {
        title: "Change · GitHub does not have this version yet",
        body:
          key === "sending-diverged"
            ? "GitHub's branch has work Mate did not put there."
            : key === "sending-behind" && change.pullRequest !== undefined
              ? "The PR on GitHub still has the earlier version."
              : "Mate is putting it on GitHub.",
      };
    case "mergeable": {
      if (!look.row?.presses.includes("merge")) {
        const candidates = (change.mergeCandidates ?? []).flatMap((id) => {
          const name = nameOf(id);
          return name === undefined ? [] : [name];
        });
        const asked = change.asked === undefined ? undefined : nameOf(change.asked.userId);
        const ago = reviewAge(change.asked?.at, now);
        const who =
          candidates.length === 0
            ? ""
            : `${new Intl.ListFormat("en", { type: "disjunction" }).format(candidates)} can merge it.`;
        return {
          title: "Change · waiting for a merge",
          body: [
            rule,
            who,
            asked === undefined
              ? ""
              : `${authorSubject} asked ${asked}${ago === undefined ? "" : ` ${ago}`}.`,
          ]
            .filter(Boolean)
            .join(" "),
        };
      }
      const changeSide = change.standing?.change;
      const notes = changeSide?.kind === "mergeable" ? changeSide.notes : undefined;
      const at = reviewAge(acceptedAt, now);
      const accepted =
        rule !== ""
          ? `${rule} `
          : at === undefined
            ? ""
            : `${authorSubject} accepted this version ${at}. `;
      const main = notes?.includes("main moved") ? " Main has changed since this was built." : "";
      const tested =
        change.previewBuild?.state === "passed" &&
        parts.some(({ result }) => result?.outcome === "ok")
          ? `It passed on ${mateName}'s Preview. `
          : "";
      const checks = !notes?.includes("checks state")
        ? ""
        : change.pullRequest?.checks === "pending"
          ? " GitHub's checks are running."
          : change.pullRequest?.checks === "failing"
            ? " GitHub's checks failed."
            : "";
      return {
        title: "Ready to merge",
        body:
          look.version === undefined
            ? "Adds this change to main."
            : `${accepted}${tested}Adds this change to main.${main}${checks}`,
      };
    }
    case "github-wait-checks":
      return {
        title:
          change.pullRequest?.checks === "failing"
            ? "GitHub's checks failed"
            : "GitHub's checks are running",
        body: "It can merge once GitHub allows it.",
      };
    case "github-wait-review":
      return {
        title: "A review is required on GitHub",
        body: "It can merge once GitHub allows it.",
      };
    case "merge-waits-checks":
    case "merge-waits-review": {
      const github = change.pullRequest;
      const reason = key === "merge-waits-checks" ? "checks running" : "waiting for a review";
      return {
        title: "Merges when ready",
        body:
          github === undefined
            ? key === "merge-waits-checks"
              ? "Waiting for GitHub's checks."
              : "Waiting for a review on GitHub."
            : `PR #${String(github.number)} on GitHub · ${reason}.`,
      };
    }
    case "not-merged":
    case "not-merged-conflict":
    case "not-merged-refused":
    case "not-merged-check-failed":
    case "not-merged-no-right":
    case "not-merged-turned-off":
    case "not-merged-not-now":
      return {
        title: "Was not merged",
        body: notMergedReasonWords(key) ?? "",
        tone: "failed",
      };
    case "conflict": {
      const standing = change.standing?.change;
      const told = standing?.kind === "conflict" && standing.mateAsked === true;
      return {
        title: "Conflicts with main",
        body:
          (conflictCount === 0
            ? ""
            : `${conflictCount} ${conflictCount === 1 ? "file" : "files"}. `) +
          (told ? `${mateName} was told. ` : "") +
          "Merging main creates a new version to accept.",
        tone: "attention",
      };
    }
    case "preview-not-yet": {
      const { title, detail } = previewNotYetWords(mateName, accept);
      return { title, body: detail, tone: look.row?.tone === "asks" ? "asks" : "quiet" };
    }
    case "rebuild-failed":
      return {
        title: "Did not pass on the current main",
        body: `${failureLine}It cannot merge until a version passes.`,
        tone: "failed",
      };
    case "newer-work":
      return {
        title: authorName === undefined ? "There is newer work" : `${authorName} has newer work`,
        body: `You see the version ${authorName ?? "the author"} accepted${acceptedTime === undefined ? "" : ` at ${acceptedTime}`}. It can merge after ${authorName ?? "the author"} accepts the new one.`,
      };
    case "merging-claimed":
    case "merging-unknown":
      return {
        title: "Merging",
        body:
          key === "merging-unknown" && change.mergeRoute?.via === "github"
            ? "Waiting for GitHub's answer."
            : "",
        tone: "busy",
      };
    case "merged-as-part-of": {
      const carrier =
        change.landedWith === undefined
          ? "another change"
          : changeReference(change.landedWith, titleOf);
      return { title: `Merged as part of ${carrier}`, body: "", tone: "done" };
    }
    case "merged-in-mate":
    case "merged-on-github": {
      const at = reviewAge(change.mergedAt ?? undefined, now);
      const stage = delivery?.stageBuilding === true ? "Stage is building." : "";
      const production =
        delivery?.production === "outside"
          ? "Production is outside Mate."
          : delivery?.production === "release"
            ? "It reaches Production with a release."
            : "";
      return {
        title:
          note === "merged-by-rule"
            ? "Merged by rule"
            : key === "merged-on-github"
              ? "Merged on GitHub"
              : at === undefined
                ? "Merged"
                : `Merged ${at}`,
        body: [stage, production].filter(Boolean).join(" "),
        tone: "done",
      };
    }
    case "dropped-in-mate":
    case "dropped-on-github":
      return {
        title: key === "dropped-on-github" ? "Closed on GitHub" : "Dropped",
        body: `${change.closedByMate ? `${mateName} dropped it. ` : ""}Its branch stays in ${mateName}'s code.`,
        tone: "done",
      };
    case null:
      if (change.previewBuild?.origin === "rebuild")
        return { title: "On its way to the Preview", body: stepLine, tone: "busy" };
      return { title: readerWords.draftLabel ?? "Change", body: "" };
    default:
      return { title: readerWords.draftLabel ?? "Change", body: "" };
  }
}
