import { useAtomValue } from "@effect/atom-react";
import { shownHqNavigationAtom, type HqAppDetailRead } from "@t3tools/client-runtime/data";
import {
  changeReadoutOfRecord,
  changeRemarks,
  historyAge,
  askMateLabel,
  changeReviewActions,
  previewNotYetWords,
  reviewChangeVersion,
  type ChangeRemark,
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
import { repoUrl, type HqChange, type ChangeMetadataResponse } from "@t3tools/shared/hqChanges";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Button, InlineButton } from "~/components/ui/button";
import { buildThreadRouteParams } from "~/threadRoutes";
import { useOfficialHq } from "~/zerops/accountHq";
import { useAccountDataOptional } from "~/zerops/accountData";
import { pullRequestName } from "~/zerops/automatedMate.logic";
import { useChangeReviewPress } from "~/zerops/changeActs";
import { changeSeenKey, markChangeSeen } from "~/zerops/changeSeen";
import { useOpenDraft } from "~/zerops/openInMatePanel";
import { useAppsEnvironments } from "~/zerops/projectFlows";
import { reviewTargetKey, useReviewQueue, type ReviewTarget } from "~/zerops/review";
import { queuedKey, reviewQueueAfterPress, reviewQueueView } from "~/zerops/reviewQueue.logic";
import { useChangeDiscussion, type ChangeDiscussion } from "~/zerops/useChangeDiscussion";
import { useChangeOffers } from "~/zerops/useChangeOffers";
import { useNowMs } from "~/zerops/useNowMs";
import { useHqPictureSource, type ChangePictureSource } from "~/zerops/useProjectedHqPicture";
import { useAppTaskSource } from "~/zerops/useTaskSourceSettings";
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
import { taskOfChange } from "../projectAutomation/changeTask.logic";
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

function LinkedChangeReview({ target, frame = "dialog", ...props }: ChangeReviewProps) {
  const router = useRouter();
  const [version, setVersion] = useState<number | undefined>();
  const [cursor, setCursor] = useState<string | undefined>();
  const link = { appId: target.groupId, repo: target.repository, number: target.number };
  const { read, readAgain, mateTier, openChanges } = useChangeReviewRead(link, version);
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
  const hqAddress = useOfficialHq()?.address;
  const session = useZeropsSessionOptional();
  const viewerId = session?.user?.id;
  const nameOf = useHqPersonNames(session?.activeOrganization?.id);
  const mate = useZeropsReviewMates(change.appId).get(change.mateProjectId);
  const mateOwner = useHqProjectPerson(change.mateProjectId)?.owner;
  const mateName = mate?.name ?? "Mate";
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
  const comments = useChangeDiscussion(
    !conversationFold.open
      ? null
      : {
          ...link,
          ...(look.version === undefined ? {} : { version: look.version.number }),
        },
  );
  const offers = useChangeOffers()(change.appId);
  const remarks =
    comments.state.kind === "read"
      ? changeRemarks({
          comments: comments.state.comments,
          nameOf,
          me: viewerId,
          mateNameOf: (id) => (id === mate?.mateProjectId ? mate.name : undefined),
        })
      : [];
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
  const board = useAppTaskSource("hqAppTasks", target.groupId).read.setting;
  const task = taskOfChange(board.state === "known" ? board.held : null, link);
  const taskRoute = {
    to: "/group/$groupId/board",
    params: { groupId: target.groupId },
    search: task === null ? {} : { task: task.id },
  } as const;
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

  return (
    <ChangeReviewView
      {...props}
      commentable={offers?.comment === true}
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
      nameOf={nameOf}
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
      onPress={operation.press}
      onReadAgain={operation.reread}
      onRetry={operation.retry}
      onRetryCommits={commits.retry}
      onSelect={onSelect}
      operation={operation}
      pictures={pictures}
      previewLinks={previewLinks}
      previewVersions={previewVersions}
      queue={queueLine}
      remarks={remarks}
      selectedVersion={version}
      task={
        task === null ? undefined : (
          <GitTask title={task.title} href={router.buildLocation(taskRoute).href} />
        )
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
          />
        )
      }
      viewerId={viewerId}
      code={code}
    />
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
}: {
  readonly link: { readonly appId: string; readonly repo: string; readonly number: number };
  readonly cursor: string | undefined;
  readonly onCursor: (cursor: string | undefined) => void;
  readonly onSelect: NonNullable<ChangeReviewViewProps["onSelect"]>;
  readonly selectedVersion: number | undefined;
  readonly previewVersions: ReadonlyArray<number>;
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
  readonly detail?: ChangeMetadataResponse | undefined;
  readonly frame?: ReviewFrame | undefined;
  readonly trail?: ReactNode;
  readonly reading?: boolean | undefined;
  readonly titleId?: string | undefined;
  readonly selectedVersion?: number | undefined;
  readonly mateName?: string | undefined;
  readonly mateOwnerId?: string | undefined;
  readonly viewerId?: string | undefined;
  readonly nameOf?: ((userId: string) => string | undefined) | undefined;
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
  readonly remarks?: ReadonlyArray<ChangeRemark> | undefined;
  readonly commentable?: boolean | undefined;
  readonly pictures?: ChangePictureSource | undefined;
  readonly previewLinks?:
    | ReadonlyArray<{ readonly service: string; readonly url: string }>
    | undefined;
  readonly previewVersions?: ReadonlyArray<number> | undefined;
  readonly versionsPager?: ReactNode;
  readonly delivery?:
    | {
        readonly stageBuilding: boolean;
        readonly production: "outside" | "release" | undefined;
      }
    | undefined;
  readonly task?: ReactNode;
  readonly openFold?: "conversation" | "versions" | undefined;
  readonly openFiles?: ReadonlyArray<string> | undefined;
  readonly queue?: ReviewQueueLine | undefined;
  readonly onOpenDraft?: (() => void) | undefined;
  readonly onOlderVersions?: (() => void) | undefined;
  readonly onOpenRun?: (() => void) | undefined;
  readonly onOpenPage?: (() => void) | undefined;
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
  const look = changeReviewLook(change, props.selectedVersion);
  const actions = changeReviewActions(change, look, props.mateOwnerId);
  const parts = previewBuildParts(change.previewBuild);
  const writes = actions.flatMap((action) => (action.press === "review" ? [] : [action]));
  const authorName = change.authorUserId == null ? undefined : nameOf(change.authorUserId);
  const isAuthor = change.authorUserId != null && change.authorUserId === props.viewerId;
  const copy = standingWords(change, look, {
    authorName,
    isAuthor,
    mateName,
    now,
    nameOf,
    mateOwnerId: props.mateOwnerId,
    conflictCount: detail.review.conflictPaths.length,
    parts,
    delivery: props.delivery,
  });
  const draftAsks = draftReviewAsk(look, authorName);
  const moved = props.operation?.moved === true;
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
  const label = look.draft ? "Draft" : "Change";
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
  const tell = authorName === undefined ? mateName : `${authorName} and ${mateName}`;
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
          : draftAsks === undefined
            ? copy.title
            : `Draft · only ${draftAsks} is asked`,
        why: moved
          ? props.operation?.movedPress === undefined || props.operation.movedPress === "accept"
            ? "Nothing was accepted."
            : "The request did not change it."
          : copy.body,
        fix: undefined,
      }}
      whySaid={moved || copy.body.length > 0}
      headerActions={
        props.onOpenDraft === undefined &&
        previewLinks.length === 0 &&
        repoAt === undefined ? undefined : (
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
            {repoAt === undefined ? null : (
              <GitBrowserLink to={gitCodeLink(repoAt, repoAt.sha)}>Code</GitBrowserLink>
            )}
          </>
        )
      }
      answers={
        writes.length === 0 && refused === undefined && !moved ? undefined : moved ? (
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
                  action.press === "accept" || action.press === "merge" ? "primary" : "secondary"
                }
              >
                {actionWords(action, look, change, nameOf, mateName)}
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
      {props.task}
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
          asker={undefined}
          commentable={props.commentable === true}
          comments={props.comments}
          count={change.comments}
          draftKey={JSON.stringify([
            change.appId,
            change.repo,
            change.number,
            look.version?.number,
          ])}
          fold={props.conversationFold ?? conversation}
          frame={frame}
          now={now}
          onAsk={async () => {}}
          prompt={isAuthor ? undefined : `Tell ${tell} what to change`}
          remarks={props.remarks ?? []}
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
}: {
  readonly now: number;
  readonly onSelect: ChangeReviewViewProps["onSelect"];
  readonly previewVersions: ReadonlyArray<number>;
  readonly selectedVersion: number | undefined;
  readonly versions: ChangeReviewLook["versions"];
}) {
  return versions.length === 0 ? (
    <p>No versions yet.</p>
  ) : (
    <ol>
      {versions.map((version) => (
        <li key={version.number}>
          <Button
            aria-current={selectedVersion === version.number ? "true" : undefined}
            onClick={() => onSelect?.(reviewChangeVersion(version.number))}
            size="sm"
            variant="ghost"
          >
            Version {version.number} · accepted {versionTime(version.acceptedAt, now)}
            {previewVersions.includes(version.number) ? " · on the Preview" : ""}
          </Button>
        </li>
      ))}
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
  look: ChangeReviewLook,
  change: HqChange,
  nameOf: NonNullable<ChangeReviewViewProps["nameOf"]>,
  mateName: string,
): string {
  switch (action.press) {
    case "accept":
      return look.row?.phraseKey === "failed" ? "Accept again" : "Accept";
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
              .map(
                ({ phase, state }) =>
                  `${BUILD_PHASE_WORDS[phase]} · ${state === "started" ? "in progress" : state}`,
              )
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

function reviewAge(at: string | undefined, now: number): string | undefined {
  const age = historyAge(at, now);
  if (age === undefined || age === "now") return age;
  return age.endsWith("m") ? `${age.slice(0, -1)} min ago` : `${age} ago`;
}

export function draftReviewAsk(look: ChangeReviewLook, authorName: string | undefined) {
  return look.draft &&
    look.row?.draft &&
    look.row.phraseKey !== "unknown" &&
    look.row.presses.length === 0
    ? (authorName ?? "the author")
    : undefined;
}

function standingWords(
  change: HqChange,
  look: ChangeReviewLook,
  {
    authorName,
    conflictCount,
    delivery,
    isAuthor,
    mateName,
    mateOwnerId,
    nameOf,
    now,
    parts,
  }: {
    readonly authorName: string | undefined;
    readonly conflictCount: number;
    readonly delivery: ChangeReviewViewProps["delivery"];
    readonly isAuthor: boolean;
    readonly mateName: string;
    readonly mateOwnerId: string | undefined;
    readonly nameOf: NonNullable<ChangeReviewViewProps["nameOf"]>;
    readonly now: number;
    readonly parts: ReadonlyArray<PreviewBuildPart>;
  },
): StandingWords {
  const key = look.row?.phraseKey;
  const acceptedAt = change.acceptedVersion?.acceptedAt;
  const acceptedTime = acceptedAt === undefined ? undefined : CLOCK.format(new Date(acceptedAt));
  const stepLine = buildSteps(parts);
  const failure = failedParts(parts);
  const failureLine = failure !== "" ? `${failure} ` : "";
  const readyBody =
    change.mergeRoute?.via === "github"
      ? "Accept puts this version on the Preview. If it passes there, it becomes a change and Mate opens its PR on GitHub."
      : "Accept puts this version on the Preview. If it passes there, it becomes a change.";
  if ((key === "ready" || key === "working") && change.standing?.change?.kind === "newer-work") {
    return {
      title: "New work since you accepted it",
      body: `The change still has the version you accepted${acceptedTime === undefined ? "" : ` at ${acceptedTime}`}. ${key === "ready" ? "Accept offers this version instead." : `${mateName} has not described the new work yet.`}`,
    };
  }
  switch (key) {
    case "working":
      return { title: "Draft", body: `${mateName} has not described this work yet.` };
    case "ready":
    case "ready-after-failure":
    case "ready-could-not-build":
      return {
        title: look.row?.tone === "asks" ? "Draft · only you are asked" : "Draft",
        body: readyBody,
      };
    case "accepting-building":
      return { title: "On its way to the Preview", body: stepLine, tone: "busy" };
    case "accepting-waiting-offline":
      return { title: "On its way to the Preview", body: `${mateName} is offline.`, tone: "busy" };
    case "accepting-waiting-stage":
      return {
        title: "On its way to the Preview",
        body: `${mateName} waits for a stage.`,
        tone: "busy",
      };
    case "accepting-unavailable":
      return {
        title: "On its way to the Preview",
        body:
          change.standing?.draft?.kind === "accepting" &&
          change.standing.draft.reason === "unavailable"
            ? `A stage did not answer. ${mateName} tries again at ${CLOCK.format(new Date(change.standing.draft.retryAt))}.`
            : "A stage did not answer.",
        tone: "busy",
      };
    case "failed":
      return {
        title: "Did not pass on the Preview",
        body: `${failureLine}This version did not become a change.${acceptedAt === undefined ? "" : " The change still has the version you accepted before."}`,
        tone: "failed",
      };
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
    case "ready-stopped":
      return {
        title: "Stopped",
        body: "You stopped it. It changed nothing others see. A build that already started may still finish, so the Preview may show part of it.",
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
          body:
            who +
            (asked === undefined
              ? ""
              : ` ${isAuthor ? "You" : (authorName ?? "The author")} asked ${asked}${ago === undefined ? "" : ` ${ago}`}.`),
        };
      }
      const changeSide = change.standing?.change;
      const notes = changeSide?.kind === "mergeable" ? changeSide.notes : undefined;
      const at = reviewAge(acceptedAt, now);
      const accepted =
        at === undefined
          ? ""
          : `${isAuthor ? "You accepted" : authorName === undefined ? "Accepted" : `${authorName} accepted`} this version ${at}. `;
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
      const { title, detail } = previewNotYetWords(mateName);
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
          key === "merged-on-github"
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
      return { title: "Change", body: "" };
    default:
      return { title: "Change", body: "" };
  }
}
