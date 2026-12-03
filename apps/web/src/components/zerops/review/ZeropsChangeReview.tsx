import { GlobeIcon } from "lucide-react";
import { useAtomValue } from "@effect/atom-react";
import {
  draftModeHintWrite,
  shownHqAppChangesAtom,
  shownHqNavigationAtom,
  type AppWorkRow,
  type HqAppDetailRead,
} from "@t3tools/client-runtime/data";
import {
  actOnBasePress,
  baseNote,
  baseNoteLines,
  baseNoteSummary,
  BUILD_PHASE_WORDS,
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
  type ConversationReader,
  type ReviewAction,
} from "@t3tools/client-runtime/zerops";
import { changeReviewLook, type ChangeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import { RECONNECT_GITHUB } from "@t3tools/client-runtime/zerops/standingTable";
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
import { isManagedDataService } from "@t3tools/client-runtime/zerops/topology";
import {
  repoUrl,
  type ChangeLink,
  type HqChange,
  type HqPreview,
  type ChangeMetadataResponse,
} from "@t3tools/shared/hqChanges";
import { Link, useParams, useRouter } from "@tanstack/react-router";
import { Fragment, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Button, InlineButton } from "~/components/ui/button";
import { MenuItem } from "~/components/ui/menu";
import { Text } from "~/components/ui/text";
import { PressWithSentence } from "../PressWithSentence";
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
import type { HqPictureSource } from "~/zerops/useProjectedHqPicture";
import { useWorkChange } from "~/zerops/useAppWork";
import { askMateThread, useAskMate } from "~/zerops/useAskMate";
import { useHqAppMateWork } from "~/zerops/useZeropsMateNextStep";
import { useZeropsReviewMates } from "~/zerops/useZeropsReviewMates";
import { useZeropsChangeRun } from "~/zerops/useZeropsChangeRun";
import { useHqPersonNames, useHqProjectPerson } from "~/zerops/useZeropsMateOwners";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";
import { receiveWork } from "~/zerops/workReceipts";

import { WorkBarMenu } from "../work/WorkBar";
import { DROP_WORK, workAftermath, workDropConfirmation } from "../work/workDrop.logic";

import {
  GitBrowserLink,
  gitCodeLink,
  gitFileLink,
  type GitRepoAt,
} from "../gitBrowser/GitBrowserLink";
import { RunVersionDialog, RunVersionOpen } from "../RunVersionDialog";
import { mirrorDivergedSince } from "../gitMirror.logic";
import { DRAFT_MODE_HASH } from "../projectMerging/projectMerging.logic";
import { ProcessSteps } from "../primitives";
import { RunningClock } from "../system/RunningLine";
import { useApplicationAddresses } from "../system/useApplicationAddresses";
import { useApplicationPlaces } from "../system/useApplicationPlaces";
import { useChangeReviewRead, useChangeReviewSections, type useReviewFiles } from "./reviewReads";
import { ReviewDescription } from "./ReviewDescription";
import { ReviewComments } from "./ReviewConversation";
import { ReviewCommits } from "./ReviewCommits";
import {
  changeSheetVerdict,
  reviewGithubCheck,
  reviewGithubRecovery,
  reviewProduction,
  reviewRunTarget,
  versionTime,
  type ChangeReviewDelivery,
  type RelatedChange,
} from "./ZeropsChangeReview.logic";
import { reviewFrameParts, reviewVersionRunOffer, type ReviewFrame } from "./ZeropsReview.logic";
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
  const { read, readAgain, openChanges, changes, repos } = useChangeReviewRead(link, version);
  const work = useWorkChange(target.groupId, link);
  const operation = useChangeReviewPress(read, readAgain, target.groupId, ({ press }) => {
    if (press !== "drop" || read.kind !== "read" || work?.conversationId === undefined) return;
    receiveWork(
      {
        groupId: target.groupId,
        mateProjectId: read.detail.change.mateProjectId,
        conversationId: work.conversationId,
      },
      { kind: "dropped", title: work.title },
    );
  });
  useReviewHold(read.kind === "reading");
  const select = (action: Extract<ReviewAction, { press: "review" }>) => {
    if (operation.changing) return;
    setVersion(action.version);
    setCursor(undefined);
  };
  const onOpenPage =
    frame !== "dialog"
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
      onCursor={setCursor}
      onOpenPage={onOpenPage}
      onSelect={select}
      openChanges={openChanges}
      operation={operation}
      mirrorPaused={
        mirrorDivergedSince(repos?.find(({ name }) => name === read.detail.change.repo)) !==
        undefined
      }
      target={target}
      version={version}
      work={work}
    />
  );
}

function AdmittedChangeReview({
  changes,
  cursor,
  detail,
  frame,
  onCursor,
  onOpenPage,
  onSelect,
  openChanges,
  operation,
  mirrorPaused,
  target,
  version,
  work,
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
  readonly onOpenPage: (() => void) | undefined;
  readonly operation: ReturnType<typeof useChangeReviewPress>;
  readonly mirrorPaused: boolean;
  readonly work: AppWorkRow | undefined;
}) {
  const change = work === undefined ? detail.change : { ...detail.change, work };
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
  const canAskMate = conversation.write && person?.mine === true && change.mateGone !== true;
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
  const openDraftSite = useOpenDraft(change.appId, change.mateProjectId);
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

  // HQ chooses the working discussion until the reader explicitly selects a version.
  const comments = useChangeDiscussion({ ...link, ...(version === undefined ? {} : { version }) });
  const offers = useChangeOffers()(change.appId);
  const lastCommentAt = change.lastComment?.at;
  useEffect(() => {
    if (lastCommentAt !== undefined) {
      markChangeSeen(changeSeenKey(change.appId, change.repo, change.number), lastCommentAt);
    }
  }, [change.appId, change.number, change.repo, lastCommentAt]);

  const sections = useChangeReviewSections(detail, look);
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
      {...sections}
      comments={comments}
      detail={detail}
      delivery={delivery}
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
        const related = changes?.find(matches) ?? listed?.find(matches);
        return related === undefined
          ? undefined
          : { ...related, title: displayChangeTitle(related) };
      }}
      onAskMate={
        canAskMate && operations !== null && orgId != null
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
      onAskForChanges={
        frame !== "panel" && canAskMate
          ? (prompt) =>
              askMate(change.mateProjectId, prompt, {
                branch: change.branch,
                repositoryUrl:
                  hqAddress === undefined
                    ? undefined
                    : repoUrl(hqAddress, change.appId, change.repo),
                about: {
                  kind: "change",
                  repo: change.repo,
                  number: change.number,
                  ...(look.head === null ? {} : { head: look.head }),
                },
                send: false,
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
      onOpenDraft={(site) => {
        props.onClose();
        openDraftSite(target, { service: site.tab, url: site.url });
      }}
      onOpenPreview={(address) => {
        props.onClose();
        openAddress(change.appId, [change.mateProjectId], address.key, address.url);
      }}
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
      onPress={operation.press}
      onReadAgain={operation.reread}
      onRetry={operation.retry}
      onSelect={onSelect}
      operation={operation}
      previews={previews}
      previewVersions={previewVersions}
      addresses={addresses}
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
            frame={frame}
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
  readonly onOpenPanel: () => void;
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

/** The task a change came from, a quiet line under its head: its way back to the Board. */
function GitTask({ title, href }: { readonly title: string; readonly href: string }) {
  return (
    <Text render={<p />} variant="meta">
      For the task{" "}
      <InlineButton render={<a href={href} />} tone="plain">
        {title}
      </InlineButton>
    </Text>
  );
}

function ReviewVersionPages({
  link,
  frame,
  cursor,
  onCursor,
  onSelect,
  selectedVersion,
  previewVersions,
  versionRuns,
}: {
  readonly link: { readonly appId: string; readonly repo: string; readonly number: number };
  readonly frame: ReviewFrame;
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
            frame={frame}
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
  readonly detail?: ChangeMetadataResponse | undefined;
  readonly watching?: boolean;
  readonly frame?: ReviewFrame | undefined;
  /** The Work panel supplies its own preview. */
  readonly picture?: ReactNode;
  readonly panelHeader?: ReactNode;
  readonly brief?: string | undefined;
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
  readonly comments?: ChangeDiscussion | undefined;
  readonly mirrorPaused?: boolean | undefined;
  readonly pictures?: HqPictureSource | undefined;
  readonly previewVersions?: ReadonlyArray<number> | undefined;
  readonly previews?: ReadonlyArray<HqPreview> | undefined;
  readonly versionsPager?: ReactNode;
  readonly versionRuns?: ReviewVersionRuns | undefined;
  readonly delivery?: ChangeReviewDelivery | undefined;
  readonly taskHref?: string | undefined;
  readonly openFold?: "comments" | "versions" | undefined;
  readonly openFiles?: ReadonlyArray<string> | undefined;
  readonly queue?: ReviewQueueLine | undefined;
  readonly onOpenDraft?: ((site: AppAddress) => void) | undefined;
  readonly onOpenPreview?: ((site: AppAddress) => void) | undefined;
  readonly onOlderVersions?: (() => void) | undefined;
  readonly onOpenRun?: (() => void) | undefined;
  readonly onOpenPage?: (() => void) | undefined;
  readonly onAskForChanges?: ((prompt: string) => void) | undefined;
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
  readonly onRetry?: (() => void) | undefined;
  readonly onRetryCommits?: (() => void) | undefined;
  readonly onClose: () => void;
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
  const clock = useNowMs(props.now === undefined && detail !== undefined);
  const now = props.now ?? clock;
  const [confirmation, setConfirmation] = useState<OfferedWrite | null>(null);
  const [initialConfirm, setInitialConfirm] = useState(props.confirmsDrop === true);
  const [baseRefusal, setBaseRefusal] = useState<string>();
  const description = useReviewFold(true);
  const files = useReviewFold((props.openFiles?.length ?? 0) > 0);
  const checks = useReviewFold();
  const [checksShownFor, setChecksShownFor] = useState<string>();
  const versions = useReviewFold(props.openFold === "versions");
  const commits = useReviewFold();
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

  const work = useWorkChange(detail.change.appId, detail.change);
  const change = work === undefined ? detail.change : { ...detail.change, work };
  const refused = baseRefusal ?? props.operation?.reason;
  const pressWrite = (action: WriteAction) => {
    setBaseRefusal(undefined);
    props.onPress?.(action);
  };
  const look = changeReviewLook(change, props.selectedVersion, props.onAskMate !== undefined);
  const titleOf = (number: number) => props.relatedChange?.(number)?.title;
  const relations = baseNote(change);
  const task =
    change.task === undefined || props.taskHref === undefined ? null : (
      <GitTask href={props.taskHref} title={change.task.title} />
    );
  const notes = baseNoteLines(relations, titleOf, look.title);
  const runVersion = look.version;
  const runOffer = reviewVersionRunOffer(
    frame,
    runVersion === undefined ? null : (props.versionRuns?.offer(runVersion.number) ?? null),
  );
  const parts = previewBuildParts(change.previewBuild);
  const githubCheck = reviewGithubCheck(change, look);
  const githubRecovery =
    props.onAskMate === undefined
      ? undefined
      : reviewGithubRecovery(change, look.row?.phraseKey, props.mirrorPaused === true);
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
  });
  const { basePresses, draftSite, firstAccept, writes } = copy;
  const frameParts = reviewFrameParts(frame);
  const reconnect = frameParts.foot ? copy.reconnect : undefined;
  const openDraftSite = frameParts.openDraft ? props.onOpenDraft : undefined;
  const draftPress =
    draftSite === undefined || openDraftSite === undefined
      ? undefined
      : () => openDraftSite(draftSite);
  const openPreview = props.onOpenPreview;
  const previewLinks = openPreview === undefined ? [] : copy.previewLinks;
  const checkParts = copy.previewProgress === undefined ? parts : [];
  const checkCount = checkParts.length + (githubCheck === undefined ? 0 : 1);
  // A work build still shows its running checks once per build.
  const buildId = change.previewBuild?.id;
  if (
    buildId !== undefined &&
    checksShownFor !== buildId &&
    checkParts.some((part) => buildPartLine(part).some(({ tone }) => tone === "busy"))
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
  const ask = props.onAskForChanges;
  const aftermath = workAftermath(
    change,
    look,
    look.title,
    { mateName, person: nameOf, userId: props.viewerId },
    ask !== undefined,
    now,
  );
  const bringBack = aftermath.kind === "dropped" ? aftermath.ask : undefined;
  const takeOut = aftermath.kind === "landed" ? aftermath.ask : undefined;
  const askToChange = frame === "dialog" && look.open && ask !== undefined;
  /** The foot's one press: the first Accept, Merge, Not now, or Try again. */
  const leads = (action: WriteAction) =>
    action.press === firstAccept ||
    action.press === "merge" ||
    action.press === "not-now" ||
    action.press === "try-again";
  const hasFooterPresses =
    reconnect !== undefined ||
    writes.length > 0 ||
    basePresses.length > 0 ||
    githubRecovery !== undefined ||
    askToChange ||
    bringBack !== undefined ||
    takeOut !== undefined;
  const drop =
    offeredDrop === undefined
      ? undefined
      : (confirmation ?? (initialConfirm ? offeredDrop : undefined));
  const dropCopy = workDropConfirmation({
    title: look.title,
    mateName,
    pullRequest: change.pullRequest,
    task: change.task !== undefined || change.work?.key.startsWith("t:") === true,
  });
  const readout = props.files?.readout ?? changeReadoutOfRecord(change, detail.review);
  const repoAt = props.code;
  const browseCode =
    repoAt === undefined ? null : (
      <Text className="mt-2" render={<p />} variant="remark">
        <GitBrowserLink to={gitCodeLink(repoAt, repoAt.sha)}>Browse the code</GitBrowserLink>
      </Text>
    );
  const pr = change.pullRequest;
  const github =
    pr === undefined ? undefined : (
      // Where else it lives, after where it stands: a quiet link, the state keeps the eye.
      <InlineButton render={<a href={pr.url} rel="noreferrer" target="_blank" />} tone="muted">
        {pullRequestName(pr)} on GitHub
      </InlineButton>
    );
  const writeDisabled = props.operation?.blocked === true;
  const selected = props.selectedVersion;
  const latest =
    props.onSelect === undefined
      ? undefined
      : () => props.onSelect?.(reviewChangeVersion(undefined));
  return (
    <ZeropsReviewSurface
      panelHeader={props.panelHeader}
      back={props.back}
      // Where no Accept stands to press — the sheet moved, a Drop being confirmed — it says nothing.
      consequence={moved || drop !== undefined ? "" : (copy.chatWorking ?? "")}
      status={github}
      statusDetail={
        moved ? undefined : aftermath.kind === "dropped" ? aftermath.meta : copy.statusDetail
      }
      face={props.face}
      frame={frame}
      kind="change"
      kindLabel={copy.kindLabel}
      meta={
        // The line's own dot between its parts, at the line's own spacing.
        <>
          {mateName}
          <span aria-hidden="true" className="mx-1.5">
            ·
          </span>
          #{change.number}
        </>
      }
      notice={
        standingNotes.length === 0 &&
        notes.length === 0 &&
        stage === undefined &&
        task === null &&
        props.modeHintLink === undefined ? undefined : (
          <>
            {stage === undefined ? null : (
              <Text
                render={<p />}
                role="status"
                variant={stage.kind === "failed" ? "error" : "description"}
              >
                {stage.line}
              </Text>
            )}
            {standingNotes.map((line) => (
              <Text key={line} render={<p />} variant="meta">
                {line}
              </Text>
            ))}
            {notes.length === 0 ? null : (
              <ChangeRelations lines={notes} summary={baseNoteSummary(relations)} />
            )}
            {task}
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
      picture={props.picture}
      queue={props.queue}
      title={look.title}
      titleId={props.titleId}
      trail={props.trail}
      verdict={{
        state: look.row?.phraseKey ?? "unknown",
        tone: moved ? "attention" : (copy.tone ?? "quiet"),
        title: moved ? `${mateName} changed this since you opened it` : copy.title,
        why: moved
          ? movedPress === undefined || movedPress === "accept" || movedPress === "accept-merge"
            ? "Nothing was accepted."
            : "The request did not change it."
          : aftermath.kind === "dropped"
            ? aftermath.line
            : copy.body,
        fix: undefined,
      }}
      whySaid={
        moved ||
        (copy.body.length > 0 &&
          (copy.whySaid === true ||
            copy.tone === "attention" ||
            copy.tone === "failed" ||
            copy.tone === "done"))
      }
      headerActions={
        draftPress === undefined && previewLinks.length === 0 && runOffer === null ? undefined : (
          <>
            {draftPress === undefined ? null : (
              <Button onClick={draftPress} size="sm" variant="secondary">
                <GlobeIcon aria-hidden="true" />
                Open the Draft's site
              </Button>
            )}
            {previewLinks.map((part) => (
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
          </>
        )
      }
      answers={
        !hasFooterPresses && refused === undefined && !moved ? undefined : moved ? (
          <Button onClick={props.onReadAgain}>Show the new version</Button>
        ) : drop != null ? (
          <Alert surface="tint" variant="warning">
            <AlertTitle>{dropCopy.question}</AlertTitle>
            <AlertDescription>
              <p>{dropCopy.consequences.join(" ")}</p>
            </AlertDescription>
            <AlertAction>
              <Button
                variant="destructive"
                disabled={writeDisabled}
                onClick={() => {
                  setConfirmation(null);
                  setInitialConfirm(false);
                  pressWrite(drop);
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
                Keep it
              </Button>
            </AlertAction>
          </Alert>
        ) : (
          <>
            {hasFooterPresses ? (
              <div className="flex w-full flex-wrap-reverse items-center gap-x-4 gap-y-2">
                <div className="flex max-w-full flex-auto flex-wrap items-center justify-end gap-2">
                  {offeredDrop === undefined && takeOut === undefined ? null : (
                    <WorkBarMenu disabled={writeDisabled}>
                      {takeOut === undefined || ask === undefined ? null : (
                        <MenuItem onClick={() => ask(takeOut.prompt)}>{takeOut.label}</MenuItem>
                      )}
                      {offeredDrop === undefined ? null : (
                        <MenuItem
                          onClick={() => setConfirmation(offeredDrop)}
                          variant="destructive"
                        >
                          {DROP_WORK}…
                        </MenuItem>
                      )}
                    </WorkBarMenu>
                  )}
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
                    >
                      Ask {mateName} to {githubRecovery.label}
                    </Button>
                  )}
                  {!askToChange ? null : (
                    <Button data-review-ask="" onClick={() => ask("")} variant="secondary">
                      Ask {mateName} to change it…
                    </Button>
                  )}
                  {bringBack === undefined || ask === undefined ? null : (
                    <InlineButton onClick={() => ask(bringBack.prompt)}>
                      {bringBack.label}
                    </InlineButton>
                  )}
                  {basePresses
                    .map((offered, index) => ({ ...offered, index }))
                    // Its first press is its one press: it stands last.
                    .toReversed()
                    .map(({ press, label, index }) => {
                      const viewing = press.kind === "view-base";
                      return (
                        <Button
                          disabled={
                            viewing
                              ? props.onViewBase === undefined
                              : props.operation?.changing === true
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
                                setBaseRefusal(props.onAskMate?.(mateProjectId, prompt, subject)),
                              view: (base) => props.onViewBase?.(base, from),
                            });
                          }}
                        >
                          {label}
                        </Button>
                      );
                    })}
                  {writes
                    .filter((action) => action.press !== "drop")
                    // The one press stands last, on the foot's far edge.
                    .toSorted((left, right) => Number(leads(left)) - Number(leads(right)))
                    .map((action) => (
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
                        variant={leads(action) ? "primary" : "secondary"}
                      />
                    ))}
                  {reconnect === undefined ? null : (
                    <Button render={<Link {...reconnect} onClick={props.onClose} />}>
                      {RECONNECT_GITHUB}
                    </Button>
                  )}
                </div>
              </div>
            ) : null}
            {refused === undefined ? null : (
              <ReviewFailed
                what="HQ could not complete the request."
                reason={refused}
                onRetry={
                  baseRefusal === undefined ? (props.onRetry ?? props.onReadAgain) : undefined
                }
              />
            )}
          </>
        )
      }
    >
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
      {frame === "panel" ||
      moved ||
      drop !== undefined ||
      copy.previewProgress === undefined ? null : (
        <ReviewPreviewProgress {...copy.previewProgress} />
      )}
      <ReviewDescription
        code={repoAt}
        compact={frame === "panel"}
        description={props.brief ?? look.body}
        fold={description}
        hqAddress={props.hqAddress}
        onOpenRun={props.onOpenRun}
        pictures={props.pictures}
        reading={false}
        title={props.brief === undefined ? undefined : "Brief"}
      />
      {frame === "panel" && readout.filesKnown && readout.files.length === 0 ? (
        browseCode
      ) : (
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
          {browseCode}
        </ReviewSection>
      )}
      {frame === "panel" || checkCount === 0 ? null : (
        <ReviewSection count={String(checkCount)} title="Checks" fold={checks}>
          <ReviewChecks parts={checkParts} github={githubCheck} />
        </ReviewSection>
      )}
      <ReviewCommits
        at={repoAt}
        commits={props.commits ?? NO_COMMITS}
        fold={props.commitsFold ?? commits}
        now={now}
        onRetry={props.onRetryCommits}
        cut={detail.review.commitsTruncated}
      />
      {props.comments === undefined ? null : (
        <ReviewComments
          comments={props.comments}
          frame={frame}
          initiallyOpen={props.openFold === "comments"}
          now={now}
          reader={{
            nameOf,
            mateNameOf:
              props.mateNameOf ?? ((id) => (id === change.mateProjectId ? mateName : undefined)),
          }}
        />
      )}
      {frame === "panel" ||
      (look.versions.length === 0 && props.versionsPager === undefined) ? null : (
        <ReviewSection title="Versions" count={String(look.versions.length)} fold={versions}>
          {props.versionsPager ?? (
            <>
              <VersionList
                frame={frame}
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
    </ZeropsReviewSurface>
  );
}

function ReviewPreviewProgress({
  count,
  since,
  steps,
}: NonNullable<ReturnType<typeof changeSheetVerdict>["previewProgress"]>) {
  return (
    <ReviewSection title="Preview progress" titleShown={false}>
      {steps.length === 0 ? null : (
        <ProcessSteps aria-label="Preview steps" density="compact" steps={steps} />
      )}
      <Text className={steps.length === 0 ? undefined : "mt-2"} render={<p />} variant="meta">
        {count === "" ? null : `${count} · `}
        {since === undefined ? null : (
          <>
            <RunningClock since={since} />
            {" · "}
          </>
        )}
        you can close this, it carries on
      </Text>
    </ReviewSection>
  );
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
  frame,
  now,
  onSelect,
  previewVersions,
  selectedVersion,
  versions,
  versionRuns,
}: {
  readonly frame: ReviewFrame;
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
        const offer = reviewVersionRunOffer(frame, versionRuns?.offer(version.number) ?? null);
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

/**
 * A build's parts, one line each: the part, then how far it got (the steps it reached while it
 * runs, each in the ink of its own state; its one verdict once it ended).
 */
function ReviewChecks({
  parts,
  github,
}: {
  readonly parts: ReadonlyArray<PreviewBuildPart>;
  readonly github: ReturnType<typeof reviewGithubCheck>;
}) {
  return (
    <ul className="grid">
      {parts.map((part) => (
        <li
          className="grid min-h-8 grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 py-1.5 text-body"
          key={part.name}
        >
          <span className="min-w-0 truncate text-foreground">{part.name}</span>
          <Text variant="remark">
            {buildPartLine(part).map(({ words, tone }, index) => (
              <Fragment key={words}>
                {index === 0 ? null : " · "}
                <span className={BUILD_LINE_INK[tone]}>{words}</span>
              </Fragment>
            ))}
          </Text>
        </li>
      ))}
      {github === undefined ? null : (
        <li className="grid min-h-8 grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 py-1.5 text-body">
          <span className="min-w-0 truncate text-foreground">
            {github.required ? "Required GitHub checks" : "GitHub checks"}
          </span>
          <Text variant="remark">
            <span className={BUILD_LINE_INK[github.tone]}>{github.words}</span>
          </Text>
        </li>
      )}
    </ul>
  );
}

const BUILD_LINE_INK = {
  busy: "text-status-busy-text",
  failed: "text-status-failed-text",
  quiet: undefined,
} as const;

type BuildLinePart = { readonly words: string; readonly tone: keyof typeof BUILD_LINE_INK };

function buildPartLine({ steps, result }: PreviewBuildPart): ReadonlyArray<BuildLinePart> {
  if (result?.outcome === "ok") return [{ words: "Passed", tone: "quiet" }];
  if (result?.outcome === "not_run") return [{ words: "Did not run", tone: "quiet" }];
  if (result !== undefined) {
    const phase = result.phase === undefined ? "" : `${BUILD_PHASE_WORDS[result.phase]} `;
    const state = result.outcome === "failed" ? "failed" : "did not answer";
    const reason = result.reason === undefined ? "" : `: ${result.reason.replace(/\.$/u, "")}`;
    const words = `${phase}${state}${reason}`;
    return [{ words: words.charAt(0).toUpperCase() + words.slice(1), tone: "failed" }];
  }
  const reached = steps.flatMap(({ phase, state }): ReadonlyArray<BuildLinePart> => {
    if (state === "queued") return [];
    return [
      {
        words: `${BUILD_PHASE_WORDS[phase]} ${BUILD_STEP_WORDS[state]}`,
        tone: state === "failed" ? "failed" : state === "started" ? "busy" : "quiet",
      },
    ];
  });
  return reached.length === 0 ? [{ words: "Not started", tone: "quiet" }] : reached;
}

const BUILD_STEP_WORDS = {
  started: "in progress",
  passed: "passed",
  failed: "failed",
  stopped: "stopped",
  unfinished: "did not finish",
} as const;
