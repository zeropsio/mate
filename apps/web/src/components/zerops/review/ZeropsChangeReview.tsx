import type { AppWorkRow } from "@t3tools/client-runtime/data";
import { RECONNECT_GITHUB } from "@t3tools/client-runtime/zerops/standingTable";
import { GlobeIcon } from "lucide-react";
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
  baseNoteSummary,
  mergeNotes,
  changeLiveRelease,
  changeReadoutOfRecord,
  displayChangeTitle,
  draftChatWorking,
  acceptedVersionOfRun,
  isVersionRun,
  runDialog,
  runVersionOffer,
  runWarnings,
  versionRunLabel,
  type AcceptedRunVersion,
  type AppAddress,
  type RunVersionOffer,
  type RunDialog,
  reviewChangeVersion,
  reviewSite,
  type ConversationReader,
  type ReviewAction,
} from "@t3tools/client-runtime/zerops";
import { changeReviewLook, type ChangeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import {
  processSteps,
  type ProcessCheckPart,
  type ProcessCrew,
  type ProcessPerson,
  type ProcessPress,
  type ProcessReader,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import {
  carryingRelease,
  changeAccepted,
  draftAccepts,
  changeWorkPeople,
  openedPullRequest,
  workStage,
  changeWorkProcess,
  previewCheck,
  previewRuns,
  previewCheckSteps,
  workHold,
  workStanding,
  type WorkChangeFacts,
} from "@t3tools/client-runtime/zerops/work/workCard";
import { workLine, workLineTone } from "@t3tools/client-runtime/zerops/work/workLadder";
import { changeWorkStep } from "@t3tools/client-runtime/zerops/work/workStep";
import { DROP_WORK, workDropConfirmation } from "@t3tools/client-runtime/zerops/work/workDrop";
import { previewBuildParts, reviewPreviewOf } from "@t3tools/client-runtime/zerops/partLook";
import {
  ConversationId,
  type EnvironmentId,
  type ZeropsUserId,
  type ZeropsVersionRun,
} from "@t3tools/contracts";
import { isManagedDataService } from "@t3tools/client-runtime/zerops/topology";
import {
  repoUrl,
  type ChangeLink,
  type HqChange,
  type HqPreview,
  type ChangeMetadataResponse,
} from "@t3tools/shared/hqChanges";
import { Link, useNavigate, useParams, useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { formatDayAwareTimestamp } from "~/timestampFormat";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Button, InlineButton } from "~/components/ui/button";
import { Text } from "~/components/ui/text";
import { PressWithSentence } from "../PressWithSentence";
import { toastManager } from "~/lib/toasts";
import { randomUUID } from "~/lib/utils";
import { useThreadShells } from "~/state/entities";
import { buildThreadRouteParams, resolveThreadRouteRef } from "~/threadRoutes";
import { useOfficialHq } from "~/zerops/accountHq";
import { useAccountDataOptional, useProjectServices } from "~/zerops/accountData";
import { useAccountOperationsOptional } from "~/zerops/accountOperations";
import { useChangeReviewPress } from "~/zerops/changeActs";
import { changeSeenKey, markChangeSeen } from "~/zerops/changeSeen";
import { mateChatsWorkingAtom } from "~/zerops/mateActivityAtoms";
import { useOpenAddressForMates, useOpenDraft } from "~/zerops/openInMatePanel";
import { useAppsEnvironments, useMatePreview } from "~/zerops/projectFlows";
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
import { useMatesLeases } from "~/zerops/useMatesLeases";
import { useNowMs } from "~/zerops/useNowMs";
import { useHqPictureSource, type HqPictureSource } from "~/zerops/useProjectedHqPicture";
import { useWorkChange } from "~/zerops/useAppWork";
import { useReleaseFacts } from "~/zerops/useReleaseFacts";
import { askMateThread, useAskMate } from "~/zerops/useAskMate";
import { useZeropsChangeCommits } from "~/zerops/useZeropsChangeCommits";
import { useZeropsChangeFileDiffs } from "~/zerops/useZeropsChangeFileDiffs";
import { useHqAppMateWork } from "~/zerops/useZeropsMateNextStep";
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
import { RunVersionDialog, RunVersionOpen } from "../RunVersionDialog";
import { ProcessSteps, type ProcessSubRow } from "../primitives";
import { RunningClock } from "../system/RunningLine";
import { ProcessBlock } from "../process/ProcessBlock";
import { WorkSheet } from "./WorkSheet";
import { mirrorDivergedSince } from "../gitMirror.logic";
import { draftOpening } from "~/zerops/draftOpening";
import { panelDraws } from "../watcherPanel.logic";
import { useApplicationAddresses } from "../system/useApplicationAddresses";
import { useApplicationPlaces } from "../system/useApplicationPlaces";
import { useChangeReviewRead, useReviewFiles } from "./reviewReads";
import { ReviewDescription } from "./ReviewDescription";
import { ReviewConversation } from "./ReviewConversation";
import { ReviewCommits } from "./ReviewCommits";
import {
  changeSheetVerdict,
  reviewGithubCheck,
  reviewGithubRecovery,
  reviewProduction,
  reviewRunTarget,
  sheetFilesOpen,
  sheetFoldsOpen,
  standingSpeaks,
  stepAheadOfRead,
  stepPressWrite,
  versionTime,
  type ChangeReviewDelivery,
  type RelatedChange,
} from "./ZeropsChangeReview.logic";
import type { ReviewFrame } from "./ZeropsReview.logic";
import { useReviewWide, WorkSheetChecksPassed } from "./WorkSheet";
import { WorkSheetFacts } from "./WorkSheetFacts";
import { sheetFacts } from "../board/taskLife.logic";
import { useReviewHold } from "./ZeropsReviewDialog";
import {
  ReviewFailed,
  ReviewFiles,
  ReviewSection,
  useReviewFold,
  type ReviewButton,
  type ReviewDiffState,
  type ReviewFaceProps,
  type ReviewFoldState,
  type ReviewQueueLine,
} from "./ZeropsReviewSurface";

type ChangeTarget = Extract<ReviewTarget, { readonly kind: "change" }>;
type WriteAction = Extract<ReviewAction, { readonly write: unknown }>;
const QUEUE_BEAT_MS = 1200;

/** What a change's sheet holds of the task it opens as: its facts under the stops, its folds. */
export interface ChangeSheetTask {
  readonly facts: ReactNode;
  readonly folds: ReactNode;
}

interface ChangeReviewProps {
  readonly target: ChangeTarget;
  readonly frame?: ReviewFrame;
  readonly trail?: ReactNode;
  readonly titleId: string | undefined;
  /** Its head's Close, and what leaves it as a press opens elsewhere; absent where its holder closes it. */
  readonly onClose?: (() => void) | undefined;
  readonly back?: ReviewButton | undefined;
  readonly initialVersion?: number | undefined;
  readonly openFold?: "versions" | "what-changed" | undefined;
  /** Its task's facts in its head and folds after its own, where its sheet is opened as the task's. */
  readonly task?: ChangeSheetTask | undefined;
  /** It opens on its Drop's confirmation. */
  readonly confirmsDrop?: true | undefined;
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
  const [version, setVersion] = useState(initialVersion);
  const [cursor, setCursor] = useState<string | undefined>();
  const link = { appId: target.groupId, repo: target.repository, number: target.number };
  const { read, readAgain, openChanges, changes, repos } = useChangeReviewRead(link, version);
  const work = useWorkChange(target.groupId, link);
  const operation = useChangeReviewPress(read);
  const reread = operation.reread;
  useReviewHold(read.kind === "reading");
  const select = (action: Extract<ReviewAction, { press: "review" }>) => {
    if (operation.changing) return;
    setVersion(action.version);
    setCursor(undefined);
  };
  if (read.kind !== "read")
    return (
      <ChangeReviewView
        {...props}
        frame={frame}
        reading={read.kind === "reading"}
        onReadAgain={read.kind === "reading" ? undefined : readAgain}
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
      onCursor={setCursor}
      onReadAgain={
        reread === undefined
          ? undefined
          : () => {
              reread();
              readAgain();
            }
      }
      onBehind={readAgain}
      onSelect={select}
      openChanges={openChanges}
      operation={operation}
      work={work}
      mirrorPaused={
        mirrorDivergedSince(repos?.find(({ name }) => name === read.detail.change.repo)) !==
        undefined
      }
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
  onCursor,
  onReadAgain,
  onSelect,
  openChanges,
  operation,
  work,
  mirrorPaused,
  target,
  version,
  ...props
}: ChangeReviewProps & {
  readonly changes: HqAppDetailRead["changes"];
  readonly openChanges: HqAppDetailRead["openChanges"];
  readonly detail: ChangeMetadataResponse;
  readonly frame: ReviewFrame;
  readonly version: number | undefined;
  readonly cursor: string | undefined;
  readonly onCursor: (cursor: string | undefined) => void;
  readonly onSelect: (action: Extract<ReviewAction, { press: "review" }>) => void;
  readonly onReadAgain: (() => void) | undefined;
  readonly onBehind: () => void;
  readonly operation: ReturnType<typeof useChangeReviewPress>;
  readonly work: AppWorkRow | undefined;
  readonly mirrorPaused: boolean;
}) {
  const { review } = detail;
  const change = work === undefined ? detail.change : { ...detail.change, work };
  const look = changeReviewLook(change, version);
  // Its release lines read as its card in the conversation reads them.
  const releases = useReleaseFacts(change.appId);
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
    const seen = draftModeHintWrite({ orgId, appId: change.appId });
    // The account coordinator folds every showing of this application hint into one send.
    void operations.submit(seen.intent, seen.requestId).catch(() => undefined);
  }, [change.appId, hqLive, operations, orgId, showHint]);
  const viewerId = session?.user?.id;
  const nameOf = useHqPersonNames(session?.activeOrganization?.id);
  const mates = useZeropsReviewMates(change.appId);
  const mate = mates.get(change.mateProjectId);
  const mateOwner = person?.owner;
  const mateName = mate?.name ?? "Mate";
  const workLines = useHqAppMateWork(change.appId)[change.mateProjectId]?.work.lines;
  const chatsWorking = useAtomValue(mateChatsWorkingAtom(change.mateProjectId));
  const chatWorking = draftChatWorking(workLines, change.repo, change.number, (id) =>
    chatsWorking.has(id),
  );
  const versionRuns = useReviewVersionRuns({
    change,
    changes,
    source: runSource,
    viewerId: conversation.read ? viewerId : undefined,
    ownerId: mateOwner?.userId,
    mateName,
    nameOf,
    address: hqAddress,
    onOpenPanel: props.onClose,
  });
  const previews = useMatePreview(change.appId, change.mateProjectId);
  const openDraft = useOpenDraft(change.appId, change.mateProjectId);
  const openAddress = useOpenAddressForMates();
  const application = useApplicationPlaces(change.appId);
  const { addresses } = useApplicationAddresses(change.appId, application);
  const preview = reviewPreviewOf(link, previews);
  const previewVersions = preview.map(({ version }) => version);
  const environments = useAppsEnvironments([change.appId])[change.appId];
  const delivery = {
    ladder: application.flow?.ladder,
    environments: environments?.environments,
    production: reviewProduction(change.work),
  };

  const commitsFold = useReviewFold();
  const conversationFold = useReviewFold();
  // HQ chooses the working discussion until the reader explicitly selects a version.
  const comments = useChangeDiscussion({ ...link, ...(version === undefined ? {} : { version }) });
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
  const run = useZeropsChangeRun(look.draft ? change : null);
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
      builtMs={target.builtMs}
      comments={comments}
      commits={shownCommits}
      commitsFold={commitsFold}
      conversationFold={conversationFold}
      detail={{ ...detail, change }}
      workRow={work}
      release={carryingRelease(change.work, releases.release, releases.releaseMeter)}
      live={changeLiveRelease(change.work, releases.releasesEnded)}
      delivery={delivery}
      diffs={diffs}
      files={files}
      face={mate}
      frame={frame}
      hqAddress={hqAddress}
      mateName={mateName}
      mayMerge={offers?.merge}
      mirrorPaused={mirrorPaused}
      chatWorking={chatWorking}
      modeHintLink={
        showHint ? (
          <InlineButton
            onClick={props.onClose}
            render={<Link params={{ groupId: change.appId }} to="/group/$groupId/settings" />}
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
        const related = changes?.find(matches) ?? listed?.find(matches);
        return related === undefined
          ? undefined
          : { ...related, title: displayChangeTitle(related) };
      }}
      onAskMate={
        conversation.write &&
        person?.mine === true &&
        change.mateGone !== true &&
        operations !== null &&
        orgId != null
          ? (mateProjectId, prompt, subject, branch = change.branch) =>
              operations.sendBaseRepair(orgId, () =>
                askMate(mateProjectId, prompt, {
                  branch,
                  repositoryUrl:
                    hqAddress === undefined
                      ? undefined
                      : repoUrl(hqAddress, subject.appId, subject.repo),
                  about:
                    branch === "main"
                      ? undefined
                      : {
                          kind: "change",
                          repo: subject.repo,
                          number: subject.number,
                          ...(look.head === null ? {} : { head: look.head }),
                        },
                  send: true,
                }),
              )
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
      onOpenDraft={(site) => {
        const draftSite = { service: site.tab, url: site.url };
        const opening = draftOpening((surface) => panelDraws(surface, watching), target, draftSite);
        if (opening === undefined) return;
        props.onClose?.();
        openDraft(opening, draftSite);
      }}
      onOpenPreview={(address) => {
        props.onClose?.();
        openAddress(change.appId, [change.mateProjectId], address.key, address.url);
      }}
      onOpenRun={
        runRef === undefined
          ? undefined
          : () => {
              props.onClose?.();
              void router.navigate({
                to: "/$environmentId/$threadId",
                params: buildThreadRouteParams(runRef),
              });
            }
      }
      onPress={operation.press}
      onReadAgain={onReadAgain}
      onRetry={operation.retry}
      onRetryCommits={commits.retry}
      onSelect={onSelect}
      operation={operation}
      pictures={pictures}
      previews={previews}
      previewVersions={previewVersions}
      addresses={addresses}
      queue={queueLine}
      selectedVersion={version}
      versionRuns={versionRuns.controls}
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
  readonly groupId: string;
  readonly projectId: string;
  readonly offer: (number: number) => RunVersionOffer | null;
  readonly start: (version: VersionSummary) => void;
  readonly stop: (runId: string) => void;
  readonly onOpenPanel?: (() => void) | undefined;
}

function useReviewVersionRuns({
  change,
  changes,
  source,
  viewerId,
  ownerId,
  mateName,
  nameOf,
  address,
  onOpenPanel,
}: {
  readonly change: HqChange;
  readonly changes: HqAppDetailRead["changes"];
  readonly source: ReturnType<typeof useRunVersionSource>;
  readonly viewerId: ZeropsUserId | undefined;
  readonly ownerId: string | undefined;
  readonly mateName: string;
  readonly nameOf: (id: string) => string | undefined;
  readonly address: string | undefined;
  readonly onOpenPanel: (() => void) | undefined;
}) {
  const { environmentId, supported, runs } = source;
  const commands = useRunVersionCommands();
  const ownMate = viewerId !== undefined && viewerId === ownerId;
  const route = useParams({ strict: false, select: resolveThreadRouteRef });
  const shells = useThreadShells();
  const checkoutUrl =
    address === undefined ? undefined : repoUrl(address, change.appId, change.repo);
  const thread = useMemo(
    () =>
      environmentId === undefined || !ownMate
        ? undefined
        : askMateThread(
            shells.filter(
              (shell) => shell.environmentId === environmentId && shell.archivedAt === null,
            ),
            route?.environmentId === environmentId ? route.threadId : undefined,
            change.branch,
            checkoutUrl,
          ),
    [
      change.branch,
      checkoutUrl,
      environmentId,
      ownMate,
      route?.environmentId,
      route?.threadId,
      shells,
    ],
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
  const controls: ReviewVersionRuns = {
    groupId: change.appId,
    projectId: change.mateProjectId,
    onOpenPanel,
    offer: (number) => {
      const read = reads.forVersion({ link, version: number });
      const version =
        accepted?.number === number
          ? accepted
          : read?.kind === "read"
            ? read.detail.change.acceptedVersion
            : undefined;
      const matching = active.filter(
        (run) =>
          version !== undefined &&
          (run.state === "starting" || run.state === "running") &&
          isVersionRun(run, {
            change: change.number,
            version: number,
            builtTree: version.builtTree,
          }),
      );
      const published = matching.find((run) => run.person === viewerId) ?? matching[0];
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
        if (read === undefined || read.kind === "reading") return null;
      }
      return runVersionOffer({
        viewerId: commands === undefined ? undefined : viewerId,
        accepted: true,
        builtTree: version?.builtTree,
        supported: isEligible,
        run: published,
        version,
      });
    },
    start: setSelected,
    stop: (runId) => {
      if (environmentId === undefined || commands === undefined) return;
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
      environmentId === undefined ||
      viewerId === undefined ? null : (
        <LiveVersionRun
          key={`${environmentId}/${change.repo}/${change.number}/${selected.number}`}
          change={change}
          changes={changes}
          commands={commands}
          environmentId={environmentId}
          mateName={mateName}
          nameOf={nameOf}
          onClose={() => setSelected(undefined)}
          origin={thread === undefined ? undefined : ConversationId.make(thread.id)}
          viewerId={viewerId}
          problem={problem}
          runs={runs}
          summary={selected}
          version={version}
        />
      ),
  };
}

function LiveVersionRun({
  change,
  changes,
  commands,
  environmentId,
  mateName,
  nameOf,
  onClose,
  origin,
  viewerId,
  problem,
  runs,
  summary,
  version,
}: {
  readonly change: HqChange;
  readonly changes: HqAppDetailRead["changes"];
  readonly commands: NonNullable<ReturnType<typeof useRunVersionCommands>>;
  readonly environmentId: EnvironmentId;
  readonly mateName: string;
  readonly nameOf: (id: string) => string | undefined;
  readonly onClose: () => void;
  readonly origin: ConversationId | undefined;
  readonly viewerId: ZeropsUserId;
  readonly problem: string | undefined;
  readonly runs: ReadonlyArray<ZeropsVersionRun> | undefined;
  readonly summary: VersionSummary;
  readonly version: AcceptedRunVersion | undefined;
}) {
  const [state, dispatch] = useReducer(runDialog, { kind: "confirm" } satisfies RunDialog);
  const submitted = useRef<RunDialog>(undefined);
  const [stopFailure, setStopFailure] = useState<string>();
  const { services } = useProjectServices(change.mateProjectId);
  const target = reviewRunTarget(change, version);
  const { repo, builtRef, builtTree } = target ?? {};
  const checking = state.kind === "confirm" && state.check === undefined;
  useEffect(() => {
    if (!checking) return;
    if (problem !== undefined) {
      dispatch({ kind: "unavailable", reason: problem });
      return;
    }
    if (repo === undefined || builtRef === undefined || builtTree === undefined) return;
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
  const runVersions = new Map(
    liveRuns.flatMap((run) => {
      const accepted = acceptedVersionOfRun(run, change.mateProjectId, [change, ...published]);
      return accepted === undefined ? [] : [[run.id, accepted] as const];
    }),
  );
  const projectId = change.mateProjectId;
  const full = state.kind === "full";
  const leases = useMatesLeases(full ? [{ projectId }] : [])[projectId]?.leases;
  if (state.kind === "closed") return null;
  const mine = liveRuns.find(
    (run) => run.person === viewerId && (run.state === "starting" || run.state === "running"),
  );
  const replace = state.kind === "confirm" ? (state.replace ?? mine?.id) : undefined;
  const replacing = replace === undefined ? undefined : runVersions.get(replace);
  const replacement =
    replace === undefined
      ? undefined
      : replacing === undefined
        ? "the version you're running"
        : versionRunLabel({ ...replacing, title: `“${replacing.title}”` });

  return (
    <RunVersionDialog
      state={state}
      version={version ?? summary}
      groupId={change.appId}
      projectId={projectId}
      mateName={mateName}
      viewerId={viewerId}
      runs={liveRuns}
      warnings={
        version === undefined
          ? [{ kind: "today" }]
          : runWarnings({
              version,
              latest: change.acceptedVersion?.number,
              check: state.kind === "confirm" ? state.check : undefined,
              keepsData: services?.some(isManagedDataService) === true,
            })
      }
      holderReads={
        full
          ? {
              runTitles: Object.fromEntries([...runVersions].map(([id, { title }]) => [id, title])),
              drafts: changes?.filter((draft) => draft.mateProjectId === projectId),
              leases,
              nameOf,
            }
          : undefined
      }
      replacement={replacement}
      stopFailure={stopFailure}
      onClose={() => dispatch({ kind: "close" })}
      onAgain={() => dispatch({ kind: "again" })}
      onStop={(runId) => {
        setStopFailure(undefined);
        void commands.stop(environmentId, runId).then((answer) => {
          if (answer.kind !== "answer") setStopFailure(answer.reason);
          else if (answer.value === null) setStopFailure("This Mate could not find that version.");
          else if ("refused" in answer.value) setStopFailure(answer.value.refused.message);
          else if (answer.value.state === "stopped")
            dispatch({ kind: "stopped", runId: answer.value.id });
          else setStopFailure("This Mate could not confirm that the version stopped.");
        });
      }}
      onRun={() => {
        if (
          state.kind !== "confirm" ||
          state.check === undefined ||
          target === undefined ||
          submitted.current === state
        )
          return;
        submitted.current = state;
        const request = randomUUID();
        // A run outside the viewer's own chat has an independent origin.
        const runOrigin = origin ?? ConversationId.make(request);
        const press = {
          request,
          change: target.change,
          version: target.version,
          builtTree: target.builtTree,
          person: viewerId,
          origin: runOrigin,
          before: liveRuns.map(({ id }) => id),
        };
        dispatch({ kind: "run", press });
        void commands
          .start(environmentId, viewerId, {
            ...target,
            conversationId: runOrigin,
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
  describes = false,
}: {
  readonly version: VersionSummary;
  readonly offer: RunVersionOffer;
  readonly controls: ReviewVersionRuns;
  readonly describes?: boolean | undefined;
}) {
  if (offer.kind === "start")
    return (
      <Button variant="secondary" size="sm" onClick={() => controls.start(version)}>
        Run this version
      </Button>
    );
  return (
    <>
      {describes ? (
        <Text className="order-first basis-full" render={<p />} variant="remark">
          {offer.line.join(" · ")}
        </Text>
      ) : null}
      {offer.addresses.map((address) => (
        <RunVersionOpen
          key={address.key}
          address={address}
          groupId={controls.groupId}
          projectId={controls.projectId}
          onOpenPanel={controls.onOpenPanel}
          size="sm"
        />
      ))}
      {offer.stop === null ? null : (
        <Button size="sm" variant="destructive" onClick={controls.stop.bind(null, offer.stop)}>
          Stop it
        </Button>
      )}
    </>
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
export interface ChangeReviewViewProps {
  readonly addresses?: ReadonlyArray<AppAddress> | undefined;
  readonly workRow?: AppWorkRow | undefined;
  readonly detail?: ChangeMetadataResponse | undefined;
  readonly watching?: boolean;
  readonly frame?: ReviewFrame | undefined;
  readonly trail?: ReactNode;
  readonly reading?: boolean | undefined;
  readonly titleId?: string | undefined;
  readonly selectedVersion?: number | undefined;
  readonly mateName?: string | undefined;
  readonly mayMerge?: boolean | undefined;
  /** The chat that holds the Draft works now; absent where nothing proves it. */
  readonly chatWorking?: true | undefined;
  readonly modeHintLink?: ReactNode;
  readonly viewerId?: string | undefined;
  readonly nameOf?: ((userId: string) => string | undefined) | undefined;
  readonly mateNameOf?: ConversationReader["mateNameOf"] | undefined;
  readonly relatedChange?: ((number: number) => RelatedChange | undefined) | undefined;
  readonly face?: ReviewFaceProps | undefined;
  /** Its crew's faces, beside its Mate's in the head. */
  readonly crew?: ProcessCrew | undefined;
  /** The release that carries it once merged, and the one production runs it in once live. */
  readonly release?: WorkChangeFacts["release"];
  readonly live?: WorkChangeFacts["live"];
  /** How long its Mate's run worked to build it, where the conversation that opened it knows. */
  readonly builtMs?: number | undefined;
  /** Its task's facts in its head and folds after its own (Pieces, Brief, History). */
  readonly task?: ChangeSheetTask | undefined;
  /** "Ask ‹Mate› to change it", "Ask ‹Mate› to open a Draft": the caller's. */
  readonly onAskChange?: ((press: ProcessPress) => void) | undefined;
  readonly hqAddress?: string | undefined;
  readonly now?: number | undefined;
  readonly code?: (GitRepoAt & { readonly sha: string }) | undefined;
  readonly confirmsDrop?: boolean | undefined;
  readonly operation?:
    | {
        readonly blocked: boolean;
        readonly changing?: boolean;
        /** The press on its way to HQ. */
        readonly request?: { readonly action: Pick<WriteAction, "press"> } | undefined;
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
  readonly mirrorPaused?: boolean | undefined;
  readonly pictures?: HqPictureSource | undefined;
  readonly previewVersions?: ReadonlyArray<number> | undefined;
  readonly previews?: ReadonlyArray<HqPreview> | undefined;
  readonly versionsPager?: ReactNode;
  readonly versionRuns?: ReviewVersionRuns | undefined;
  readonly delivery?: ChangeReviewDelivery | undefined;
  readonly openFold?: "conversation" | "versions" | "what-changed" | undefined;
  readonly openFiles?: ReadonlyArray<string> | undefined;
  readonly queue?: ReviewQueueLine | undefined;
  readonly onOpenDraft?: ((site: AppAddress) => void) | undefined;
  readonly onOpenPreview?: ((site: AppAddress) => void) | undefined;
  readonly onOlderVersions?: (() => void) | undefined;
  readonly onOpenRun?: (() => void) | undefined;
  /** Returns the refusal if the base repair cannot be handed to the Mate. */
  readonly onAskMate?:
    | ((
        mateProjectId: string,
        prompt: string,
        link: ChangeLink,
        branch?: string,
      ) => string | undefined)
    | undefined;
  readonly onViewBase?: ((link: ChangeLink, from: HTMLElement) => void) | undefined;
  readonly onPress?: ((action: WriteAction) => void) | undefined;
  readonly onSelect?: ((action: Extract<ReviewAction, { press: "review" }>) => void) | undefined;
  readonly onReadAgain?: (() => void) | undefined;
  /** Reads the change again: its Work gave the reader a step its read cannot press yet. */
  readonly onBehind?: (() => void) | undefined;
  readonly onRetry?: (() => void) | undefined;
  readonly onRetryCommits?: (() => void) | undefined;
  /** Its head's Close, and what leaves it as a press opens elsewhere; absent where its holder closes it. */
  readonly onClose?: (() => void) | undefined;
  readonly back?: ReviewButton | undefined;
}

const NAME_UNKNOWN = () => undefined;
const DIFF_READING = () => ({ kind: "reading" }) as const;
const NO_COMMITS = { kind: "reading" } as const;
type OfferedWrite = ReturnType<typeof changeSheetVerdict>["writes"][number];

export function ChangeReviewView({
  detail,
  frame = "dialog",
  mateName = "Mate",
  nameOf = NAME_UNKNOWN,
  ...props
}: ChangeReviewViewProps) {
  const sheetWide = useReviewWide();
  const wide = sheetWide?.wide === true && frame !== "page";
  const clock = useNowMs(props.now === undefined && detail !== undefined);
  const now = props.now ?? clock;
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const navigate = useNavigate();
  const [confirmation, setConfirmation] = useState<OfferedWrite | null>(null);
  const [initialConfirm, setInitialConfirm] = useState(props.confirmsDrop === true);
  const [baseRefusal, setBaseRefusal] = useState<string>();
  // What changed stands open beside the conversation, where the Draft is tried; wide, the files
  // beside it say it, and it folds away.
  const foldsOpen = sheetFoldsOpen({
    draft: detail?.change.standing?.draft != null,
    walking: props.queue?.onPrevious !== undefined || props.queue?.onNext !== undefined,
  });
  const descriptionBeside = useReviewFold(foldsOpen.whatChanged);
  const descriptionWide = useReviewFold();
  const description = wide ? descriptionWide : descriptionBeside;
  const files = useReviewFold((props.openFiles?.length ?? 0) > 0 || foldsOpen.files);
  // Opened from What changed, the sheet stands open on it: its checks with its first file.
  const fromWhatChanged = props.openFold === "what-changed";
  const checks = useReviewFold(fromWhatChanged);
  const [checksShownFor, setChecksShownFor] = useState<string>();
  const versions = useReviewFold(props.openFold === "versions");
  const commits = useReviewFold();
  const conversation = useReviewFold(props.openFold === "conversation");
  if (detail === undefined) {
    const title = props.reading === true ? "Reading change…" : "Change unavailable";
    return (
      <WorkSheet
        back={
          props.back === undefined
            ? undefined
            : { label: props.back.label, onPress: props.back.onPress }
        }
        frame={frame === "page" ? "page" : "sheet"}
        trail={props.trail}
        nowFoot={
          props.onReadAgain === undefined ? undefined : (
            <div>
              <Button onClick={props.onReadAgain} size="sm">
                Read again
              </Button>
            </div>
          )
        }
        now={props.onReadAgain === undefined ? undefined : null}
        onClose={props.onClose}
        title={title}
        titleId={props.titleId}
      />
    );
  }

  const { change } = detail;
  const refused = baseRefusal ?? props.operation?.reason;
  const pressWrite = (action: WriteAction) => {
    setBaseRefusal(undefined);
    props.onPress?.(action);
  };
  const look = changeReviewLook(change, props.selectedVersion, props.onAskMate !== undefined);
  const titleOf = (number: number) => props.relatedChange?.(number)?.title;
  const relations = mergeNotes(baseNote(change));
  const notes = baseNoteLines(relations, titleOf, look.title);
  const runVersion = look.version;
  const offered =
    runVersion === undefined ? null : (props.versionRuns?.offer(runVersion.number) ?? null);
  // Under Now only a version that runs, with its way out; its start is the Versions fold's offer.
  const runOffer = offered?.kind === "start" ? null : offered;
  const parts = previewBuildParts(change.previewBuild);
  const githubCheck = reviewGithubCheck(change, look);
  const githubRecovery =
    props.onAskMate === undefined
      ? undefined
      : reviewGithubRecovery(change, props.mirrorPaused === true);
  const copy = changeSheetVerdict(change, look, {
    addresses: props.addresses,
    canViewBase: props.onViewBase !== undefined,
    chatWorking: props.chatWorking,
    conflictCount: detail.review.conflictPaths.length,
    delivery: props.delivery,
    mateName,
    mirrorPaused: props.mirrorPaused,
    mayMerge: props.mayMerge,
    nameOf,
    now,
    parts,
    previews: props.previews,
    relatedChange: props.relatedChange,
    viewerId: props.viewerId,
    watching: props.watching,
    writeRefused: refused !== undefined,
    workRow: props.workRow,
  });
  const { basePresses, draftSite, firstAccept, writes } = copy;
  const openDraft = props.onOpenDraft;
  const draftPress =
    draftSite === undefined || openDraft === undefined ? undefined : () => openDraft(draftSite);
  const openPreview = props.onOpenPreview;
  const previewLinks = openPreview === undefined ? [] : copy.previewLinks;
  // While the check shows its progress under Now, the fold holds none of it.
  const checkRows = reviewCheckRows(
    copy.previewProgress === undefined ? previewCheckSteps(change.previewBuild) : [],
    githubCheck,
  );
  const checkCount = checkRows.length;
  // A work build still shows its running checks once per build.
  const buildId = change.previewBuild?.id;
  if (
    buildId !== undefined &&
    checksShownFor !== buildId &&
    checkRows.some((row) => row.glyph === "running")
  ) {
    setChecksShownFor(buildId);
    checks.show();
  }
  const moved = props.operation?.moved === true;
  // A sheet that moved says only that: the notes are of the standing it no longer names.
  const standingNotes = moved ? [] : copy.notes;
  const stage = moved ? undefined : copy.stage;
  const movedPress = props.operation?.movedPress;
  const offeredDrop = writes.find((action) => action.press === "drop");
  /** The foot's one press: the first Accept, Merge, Not now, or Try again. */
  const leads = (action: WriteAction) =>
    action.press === firstAccept ||
    action.press === "merge" ||
    action.press === "not-now" ||
    action.press === "try-again";
  const reconnect = copy.reconnect;
  const drop =
    offeredDrop === undefined
      ? undefined
      : (confirmation ?? (initialConfirm ? offeredDrop : undefined));
  const dropConfirmation =
    drop === undefined
      ? undefined
      : workDropConfirmation({ action: drop, change, title: look.title, mateName });
  const readout = props.files?.readout ?? changeReadoutOfRecord(change, detail.review);
  const repoAt = props.code;
  const pr = change.pullRequest;
  const writeDisabled = props.operation?.blocked === true;
  const selected = props.selectedVersion;
  const latest =
    props.onSelect === undefined
      ? undefined
      : () => props.onSelect?.(reviewChangeVersion(undefined));
  // Whose Mate made it: its author, as the reader's members name them; the reader is "you".
  const owner =
    change.authorUserId == null
      ? null
      : change.authorUserId === props.viewerId
        ? "you"
        : (nameOf(change.authorUserId) ?? null);
  const mergeOffered = writes.some((action) => action.press === "merge");
  const standingReader = {
    mateName,
    userId: props.viewerId,
    person: (id: string) => nameOf?.(id),
    watching: props.watching,
  };
  // Where HQ stands its work, read as every surface reads it (`changeWorkStep`).
  const hqStep = changeWorkStep(change, {}, standingReader);
  const workState = hqStep.state;
  const work = workState === undefined || workState === "unknown" ? "making" : workState;
  // Who it names, as the work's card in the conversation names them (`changeWorkPeople`).
  // Merge is the reader's where this read offers it, or where HQ's Work, read live, already gives
  // the checked change's turn to the reader while this read of the change was made before.
  const people = changeWorkPeople(
    change,
    {
      accept: firstAccept !== undefined,
      merge: mergeOffered || (workState === "checked" && hqStep.waits),
      waits: hqStep.waits,
    },
    standingReader,
  );
  const reader: ProcessReader = {
    person: people.reader,
    now,
    clock: (iso) => formatDayAwareTimestamp(iso, timestampFormat),
  };
  // What stops it short of its merge: the same hold the work's card draws (`workHold`).
  const hold = workHold(hqStep, change.work?.ask, { mateName, who: people.holder });
  // The same moment the work's card in the conversation draws (`changeWorkProcess`).
  const process =
    changeWorkProcess(
      {
        mate: {
          id: change.mateProjectId,
          name: mateName,
          tint: props.face?.tint ?? "violet",
          shape: props.face?.shape,
        },
        owner: people.owner,
        crew: props.crew,
      },
      {
        number: change.number,
        work,
        builtMs: props.builtMs,
        accepted: changeAccepted(change, (id) => personOf(id, nameOf)),
        pullRequest: openedPullRequest(pr),
        check: previewCheck(change.previewBuild),
        checkRuns: previewRuns(change),
        merger: people.merger,
        mergeSays: writes.find((action) => action.press === "merge")?.sentence,
        merging:
          props.operation?.request?.action.press === "merge" ||
          change.standing?.change?.kind === "merging",
        accepts: draftAccepts(writes),
        mayDrop: offeredDrop !== undefined,
        mergedAt: change.mergedAt,
        mergedOnGithub: change.merge?.via === "github",
        stage: workStage(change.work),
        release: props.release,
        live: props.live,
        hold,
      },
    ) ?? undefined;
  const onProcessPress = (press: ProcessPress) => {
    if (writeDisabled) return;
    const write = stepPressWrite(press.act, writes, firstAccept);
    if (write !== undefined) {
      pressWrite(write);
      return;
    }
    switch (press.act) {
      case "drop":
        if (offeredDrop !== undefined) setConfirmation(offeredDrop);
        return;
      case "open-draft-site":
      case "open-site": {
        const draft = openDraft === undefined ? undefined : draftSite;
        const site = reviewSite(
          { draft, previews: previewLinks },
          press.act === "open-draft-site" ? "draft" : "preview",
        );
        if (site === undefined) return;
        if (site === draft) openDraft?.(site);
        else openPreview?.(site);
        return;
      }
      case "what-changed":
        description.show();
        return;
      case "ask-to-change":
      case "ask-to-open-draft":
        props.onAskChange?.(press);
        return;
      // The hold's Reconnect GitHub goes where the sheet's own Reconnect GitHub goes.
      case "reconnect-github":
        if (reconnect === undefined) return;
        props.onClose?.();
        void navigate(reconnect);
        return;
      default:
        return;
    }
  };
  const stopAt = workLine(work, true);
  const steps = process === undefined ? [] : processSteps(process, reader).steps;
  const waits = steps.some((step) => step.kind === "person");
  // HQ's Work gave the reader a step this read of the change cannot press yet: read it again,
  // the step's presses waiting until it is here.
  const behind = !moved && stepAheadOfRead(steps, writes, firstAccept);
  // Its stop as the work's card stands it (`workStanding`): one moment, one line.
  const at = process === undefined ? stopAt.at : workStanding(process, reader).stop;
  const line = {
    stops: stopAt.stops.map((stop) => stop.name),
    at,
    tone: workLineTone(at, { waits, failed: copy.tone === "failed" || hold?.failed === true }),
    pulse: copy.tone === "busy" && hold === undefined,
  };
  // What the block draws no step for stays the sheet's: the standing's own words and presses.
  const unmapped = process === undefined && !moved;
  // Where the block draws GitHub's lost connection (C13), its hold carries Reconnect GitHub.
  const footReconnect = process !== undefined && hqStep.cell === "C13" ? undefined : reconnect;
  const speaks = unmapped || (!moved && standingSpeaks(look.row?.phraseKey));
  // The block's person step holds the Accepts, Merge and Stop; under it stands nothing they do.
  const extraPresses = writes.filter(
    (action) =>
      action.press !== "drop" &&
      (unmapped ||
        !(
          action.press === "accept" ||
          action.press === "accept-merge" ||
          action.press === "merge" ||
          action.press === "stop"
        )),
  );
  const nowFoot = (
    <>
      {moved ? (
        <div className="grid gap-2">
          <Text render={<p />} variant="description">
            {`${mateName} changed this since you opened it. `}
            {movedPress === undefined || movedPress === "accept" || movedPress === "accept-merge"
              ? "Nothing was accepted."
              : "The request did not change it."}
          </Text>
          <div>
            <Button onClick={props.onReadAgain} size="sm">
              Show the new version
            </Button>
          </div>
        </div>
      ) : null}
      {speaks ? (
        <div className="grid gap-1" data-review-state={look.row?.phraseKey ?? "unknown"}>
          <Text render={<p />} variant={copy.tone === "failed" ? "error" : "description"}>
            {copy.title}
          </Text>
          {copy.body === "" ? null : (
            <Text render={<p />} variant="meta">
              {copy.body}
            </Text>
          )}
        </div>
      ) : null}
      {!speaks || drop !== undefined || copy.previewProgress === undefined ? null : (
        <ReviewPreviewProgress {...copy.previewProgress} />
      )}
      {stage === undefined ? null : (
        <Text render={<p />} role="status" variant={stage.kind === "failed" ? "error" : "meta"}>
          {stage.line}
        </Text>
      )}
      {standingNotes.map((note) => (
        <Text key={note} render={<p />} variant="meta">
          {note}
        </Text>
      ))}
      {notes.length === 0 ? null : (
        <ChangeRelations lines={notes} summary={baseNoteSummary(relations)} />
      )}
      {copy.chatWorking === undefined || moved || drop !== undefined ? null : (
        <Text render={<p />} variant="meta">
          {copy.chatWorking}
        </Text>
      )}
      {props.modeHintLink === undefined ? null : (
        <Text render={<p />} variant="remark">
          You can let {mateName}'s drafts move by themselves. {props.modeHintLink}
        </Text>
      )}
      {dropConfirmation !== undefined ? (
        <Alert surface="tint" variant="warning">
          <AlertTitle>{dropConfirmation.question}</AlertTitle>
          <AlertDescription>
            <p>{dropConfirmation.consequences.join(" ")}</p>
          </AlertDescription>
          <AlertAction>
            <Button
              variant="destructive"
              disabled={writeDisabled}
              onClick={() => {
                setConfirmation(null);
                setInitialConfirm(false);
                pressWrite(dropConfirmation.action);
              }}
            >
              {DROP_WORK}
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
      ) : moved ? null : extraPresses.length > 0 ||
        basePresses.length > 0 ||
        githubRecovery !== undefined ||
        footReconnect !== undefined ||
        (unmapped && (draftPress !== undefined || previewLinks.length > 0)) ||
        previewLinks.length > 1 ||
        runOffer !== null ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {extraPresses.map((action) => (
            <PressWithSentence
              disabled={writeDisabled}
              key={
                action.write.kind === "ask-version-merge"
                  ? `ask:${action.write.userId}`
                  : action.press
              }
              label={action.label}
              onClick={() => pressWrite(action)}
              sentence={action.sentence}
              size="sm"
              variant={unmapped && leads(action) ? "primary" : "secondary"}
            />
          ))}
          {basePresses.map(({ press, label }, index) => {
            const viewing = press.kind === "view-base";
            return (
              <Button
                disabled={
                  viewing ? props.onViewBase === undefined : props.operation?.changing === true
                }
                key={press.kind}
                size="sm"
                variant={index === 0 ? "primary" : "secondary"}
                onClick={(event) => {
                  const from = event.currentTarget;
                  actOnBasePress(change, press, {
                    mate: mateName,
                    title: `"${look.title}"`,
                    titleOf,
                    askMate: (mateProjectId, prompt, subject) =>
                      setBaseRefusal(props.onAskMate?.(mateProjectId, prompt, subject)),
                    view: (base) => props.onViewBase?.(base, from),
                  });
                }}
              >
                {label}
              </Button>
            );
          })}
          {githubRecovery === undefined ? null : (
            <Button
              disabled={props.operation?.changing === true}
              onClick={() =>
                setBaseRefusal(
                  props.onAskMate?.(
                    change.mateProjectId,
                    githubRecovery.prompt,
                    { appId: change.appId, repo: change.repo, number: change.number },
                    githubRecovery.branch,
                  ),
                )
              }
              size="sm"
            >
              Ask {mateName} to {githubRecovery.label}
            </Button>
          )}
          {footReconnect === undefined ? null : (
            <Button render={<Link {...footReconnect} onClick={props.onClose} />} size="sm">
              {RECONNECT_GITHUB}
            </Button>
          )}
          {unmapped && draftPress !== undefined ? (
            <Button onClick={draftPress} size="sm" variant="secondary">
              <GlobeIcon aria-hidden="true" />
              Open the Draft's site
            </Button>
          ) : null}
          {(unmapped ? previewLinks : previewLinks.length > 1 ? previewLinks : []).map((part) => (
            <Button
              key={part.url}
              onClick={() => openPreview?.(part)}
              size="sm"
              variant="secondary"
            >
              Open Preview{previewLinks.length === 1 ? "" : ` · ${part.part ?? part.host}`}
            </Button>
          ))}
          {runVersion === undefined ||
          runOffer === null ||
          props.versionRuns === undefined ? null : (
            <VersionRunPresses
              version={runVersion}
              offer={runOffer}
              controls={props.versionRuns}
              describes
            />
          )}
        </div>
      ) : null}
      {refused === undefined ? null : (
        <ReviewFailed
          what="HQ could not complete the request."
          reason={refused}
          onRetry={baseRefusal === undefined ? (props.onRetry ?? props.onReadAgain) : undefined}
        />
      )}
    </>
  );
  const menu =
    offeredDrop === undefined
      ? []
      : [
          {
            label: offeredDrop.label,
            tip: offeredDrop.sentence,
            destructive: true,
            onPress: () => setConfirmation(offeredDrop),
          },
        ];
  const filesSection = (
    <ReviewSection
      title="Files"
      count={readout.filesKnown ? String(readout.files.length) : undefined}
      fold={files}
    >
      <ReviewFiles
        failed={props.files?.reason}
        diffOf={props.diffs?.diffOf ?? DIFF_READING}
        fileAt={repoAt === undefined ? undefined : (path) => gitFileLink(repoAt, repoAt.sha, path)}
        files={props.files?.loading === true ? undefined : readout.files}
        initiallyOpen={
          props.openFiles ?? sheetFilesOpen({ wide, fromWhatChanged, files: readout.files })
        }
        notRecorded={
          readout.filesKnown || props.files?.loading === true
            ? undefined
            : { onShow: props.files?.show }
        }
        onOpen={props.diffs?.ask}
        onRetry={props.files?.retry}
      />
      {repoAt === undefined ? null : (
        // The whole code at this version, under the files it changed.
        <Text className="mt-2" render={<p />} variant="remark">
          <GitBrowserLink to={gitCodeLink(repoAt, repoAt.sha)}>Browse the code</GitBrowserLink>
        </Text>
      )}
    </ReviewSection>
  );
  const checksPassed = checkRows.every((row) => row.glyph === "done");
  return (
    <WorkSheet
      aside={wide ? filesSection : undefined}
      back={
        props.back === undefined
          ? undefined
          : { label: props.back.label, onPress: props.back.onPress }
      }
      trail={props.trail}
      frame={frame === "page" ? "page" : wide ? "wide" : "sheet"}
      holders={
        props.task?.facts ?? (
          <WorkSheetFacts
            crew={props.crew}
            face={props.face}
            facts={sheetFacts(
              {
                kind: "change",
                number: change.number,
                pullRequest: pr ?? null,
                owner,
              },
              { mate: mateName, crew: props.crew?.name ?? null },
            )}
          />
        )
      }
      line={line}
      menu={menu}
      now={
        process === undefined ? undefined : (
          <>
            <ReadWhenBehind behind={behind} read={props.onBehind} />
            <ProcessBlock
              onPress={onProcessPress}
              process={process}
              reader={reader}
              sheet
              writing={writeDisabled || behind}
            />
          </>
        )
      }
      nowFoot={nowFoot}
      onClose={props.onClose}
      onExpand={frame === "page" ? undefined : sheetWide?.toggle}
      title={look.title}
      titleId={props.titleId}
      walk={props.queue}
    >
      <ReviewDescription
        code={repoAt}
        description={look.body}
        fold={description}
        hqAddress={props.hqAddress}
        onOpenRun={props.onOpenRun}
        pictures={props.pictures}
        reading={false}
      />
      {wide ? null : filesSection}
      {checkCount === 0 ? null : (
        <ReviewSection
          count={checksPassed ? <WorkSheetChecksPassed count={checkCount} /> : String(checkCount)}
          title="Checks"
          fold={checks}
        >
          <ProcessSteps aria-label="Checks" density="rows" rows={checkRows} />
        </ReviewSection>
      )}
      {look.versions.length === 0 && props.versionsPager === undefined ? null : (
        <ReviewSection
          action={
            // A version picked over the latest: the way back to it.
            selected === undefined || latest === undefined ? undefined : (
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
          count={String(look.versions.length)}
          fold={versions}
          title="Versions"
        >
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
      )}
      {frame !== "page" ? null : (
        // The change's own page, which no sheet stands for, keeps its commits and its discussion.
        <ReviewCommits
          at={repoAt}
          commits={props.commits ?? NO_COMMITS}
          fold={props.commitsFold ?? commits}
          now={now}
          onRetry={props.onRetryCommits}
          cut={detail.review.commitsTruncated}
        />
      )}
      {frame !== "page" || props.comments === undefined ? null : (
        <ReviewConversation
          comments={props.comments}
          fold={props.conversationFold ?? conversation}
          now={now}
          reader={{
            nameOf,
            mateNameOf:
              props.mateNameOf ?? ((id) => (id === change.mateProjectId ? mateName : undefined)),
          }}
        />
      )}
      {props.task?.folds}
    </WorkSheet>
  );
}

/** A person HQ names by their Zerops user ID, in the words the reader knows them by. */
function personOf(id: string, nameOf: (userId: string) => string | undefined): ProcessPerson {
  return { id, name: nameOf(id) ?? "Someone" };
}

function ReviewPreviewProgress({
  count,
  since,
  steps,
}: NonNullable<ReturnType<typeof changeSheetVerdict>["previewProgress"]>) {
  return (
    <div className="grid gap-2">
      {steps.length === 0 ? null : (
        <ProcessSteps aria-label="Preview steps" density="compact" steps={steps} />
      )}
      <Text render={<p />} variant="meta">
        {count === "" ? null : `${count} · `}
        {since === undefined ? null : (
          <>
            <RunningClock since={since} />
            {" · "}
          </>
        )}
        you can close this, it carries on
      </Text>
    </div>
  );
}

/** Reads the change again once each time its Work gets ahead of what the sheet read. */
function ReadWhenBehind({
  behind,
  read,
}: {
  readonly behind: boolean;
  readonly read: (() => void) | undefined;
}) {
  useEffect(() => {
    if (behind) read?.();
  }, [behind, read]);
  return null;
}

/**
 * What a change is built on and leaves out, said quietly in one line (`baseNoteSummary`) that
 * opens to the changes it names (`baseNoteLines`).
 */
function ChangeRelations({
  summary,
  lines,
}: {
  readonly summary: string;
  readonly lines: ReadonlyArray<string>;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="grid gap-0.5">
      <Text render={<p />} variant="meta">
        <InlineButton
          aria-expanded={open}
          onClick={() => {
            setOpen((was) => !was);
          }}
          tone="muted"
        >
          {summary}
        </InlineButton>
      </Text>
      {open
        ? lines.map((line) => (
            <Text key={line} render={<p />} variant="meta">
              {line}
            </Text>
          ))
        : null}
    </div>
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

/** A check's state as its row's glyph. */
const CHECK_GLYPH = {
  queued: "waiting",
  running: "running",
  done: "done",
  failed: "failed",
} as const satisfies Record<ProcessCheckPart["state"], ProcessSubRow["glyph"]>;

/**
 * The Checks fold's rows: the Draft's check phase by phase (`previewCheckSteps`), a failed one
 * opening on its reason, then GitHub's checks where its pull request has them.
 */
function reviewCheckRows(
  steps: ReturnType<typeof previewCheckSteps>,
  github: ReturnType<typeof reviewGithubCheck>,
): ReadonlyArray<ProcessSubRow> {
  return [
    ...steps.map((step): ProcessSubRow => ({
      id: step.name,
      glyph: CHECK_GLYPH[step.state],
      title: step.name,
      open: step.reason !== undefined,
      body:
        step.reason === undefined
          ? undefined
          : {
              tone: "failed",
              items: [{ kind: "said", key: "reason", text: step.reason, muted: true }],
            },
    })),
    ...(github === undefined
      ? []
      : [
          {
            id: "github",
            glyph:
              github.tone === "failed" ? "failed" : github.tone === "busy" ? "running" : "done",
            title: github.required ? "Required GitHub checks" : "GitHub checks",
          } satisfies ProcessSubRow,
        ]),
  ];
}
