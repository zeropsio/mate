import { RECONNECT_GITHUB } from "@t3tools/client-runtime/zerops/standingTable";
import { useAtomValue } from "@effect/atom-react";
import {
  draftModeHintWrite,
  shownHqAppChangesAtom,
  shownHqNavigationAtom,
  type HqAppDetailRead,
} from "@t3tools/client-runtime/data";
import { mainPreviewFailed } from "@t3tools/client-runtime/data/projections/mate";
import {
  actOnBasePress,
  BASE_NOTE_WORDS,
  baseNote,
  mergeNotes,
  changeLiveRelease,
  changeReadoutOfRecord,
  type AppAddress,
  reviewChangeVersion,
  type BaseNote,
  type ConversationReader,
  type ReviewAction,
} from "@t3tools/client-runtime/zerops";
import { changeReviewLook, type ChangeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import {
  MAIN_PREVIEW_WORDS,
  type MainPreviewFailure,
} from "@t3tools/client-runtime/zerops/mainPreview";
import {
  processSteps,
  type ProcessCheckPart,
  type ProcessCrew,
  type ProcessPress,
  type ProcessReader,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import { changeWorkProcess } from "@t3tools/client-runtime/zerops/work/changeWork";
import {
  changeWorkPeople,
  previewCheckSteps,
  type WorkChangeFacts,
} from "@t3tools/client-runtime/zerops/work/workCard";
import { workLine } from "@t3tools/client-runtime/zerops/work/workLadder";
import { changeWorkStep } from "@t3tools/client-runtime/zerops/work/workStep";
import { DROP_WORK, workDropConfirmation } from "@t3tools/client-runtime/zerops/work/workDrop";
import { previewBuildParts, reviewPreviewOf } from "@t3tools/client-runtime/zerops/partLook";
import { repoUrl, type ChangeLink, type ChangeMetadataResponse } from "@t3tools/shared/hqChanges";
import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Atom } from "effect/reactivity";
import { changeAtWork } from "@t3tools/client-runtime/data/projections/work";

import { useClientSettings } from "~/hooks/useSettings";
import { formatDayAwareTimestamp } from "~/timestampFormat";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Button, InlineButton } from "~/components/ui/button";
import { Stops, type StopsTone } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { Textarea } from "~/components/ui/textarea";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";
import { PressWithSentence } from "../PressWithSentence";
import { buildThreadRouteParams } from "~/threadRoutes";
import { useOfficialHq } from "~/zerops/accountHq";
import { useAccountDataOptional } from "~/zerops/accountData";
import { useAccountOperationsOptional } from "~/zerops/accountOperations";
import { useChangeReviewPress } from "~/zerops/changeActs";
import {
  projectPlaces,
  type ProjectPlacesRead,
} from "@t3tools/client-runtime/data/projections/project";
import { useProjection } from "~/zerops/ZeropsAccountData";
import { useAppsEnvironments } from "~/zerops/projectFlows";
import { reviewTargetKey, useOpenReview, useReviewQueue, type ReviewTarget } from "~/zerops/review";
import { queuedKey, reviewQueueAfterPress, reviewQueueView } from "~/zerops/reviewQueue.logic";
import { useChangeDiscussion, type ChangeDiscussion } from "~/zerops/useChangeDiscussion";
import { useMateConversationOffers } from "~/zerops/useMateReadOnly";
import { useNowMs } from "~/zerops/useNowMs";
import { useProjectName } from "~/zerops/projectDoor";
import { useHqPictureSource, type HqPictureSource } from "~/zerops/useProjectedHqPicture";
import { changeWorkTitle } from "@t3tools/client-runtime/zerops/work/workTitle";
import { useReleaseFacts } from "~/zerops/useReleaseFacts";
import { useAskMate } from "~/zerops/useAskMate";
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
import { TaskBrief } from "../TaskBrief";
import { ProcessSteps, type ProcessSubRow } from "../primitives";
import { RunningClock } from "../system/RunningLine";
import { ChangeCardExpanded, NumberChip } from "../process/ChangeCard";
import { ChangeTokenView } from "../ChangeToken";
import { useChangeTokenFace } from "~/zerops/useChangeTokenFace";
import { ProcessLine } from "../process/ProcessLine";
import { WorkCardSheet, type WorkCardSheetProps } from "./WorkSheet";
import { mirrorDivergedSince } from "@t3tools/client-runtime/zerops/repoState";
import { useApplicationAddresses } from "../system/useApplicationAddresses";
import { useApplicationPlaces } from "~/components/zerops/system/useApplicationPlaces";
import { useChangeReviewRead, useReviewFiles } from "./reviewReads";
import { PullRequestLinks } from "../system/ChangeRow";
import { ReviewDescription } from "./ReviewDescription";
import { ReviewConversation } from "./ReviewConversation";
import { ReviewCommits } from "./ReviewCommits";
import {
  changeSheetVerdict,
  reviewGithubCheck,
  reviewGithubRecovery,
  sheetFilesOpen,
  sheetFoldsOpen,
  sheetFootPresses,
  stepAheadOfRead,
  stepPressWrite,
  versionTime,
  type ChangeReviewDelivery,
  type RelatedChange,
} from "./ZeropsChangeReview.logic";
import type { ReviewFrame } from "./ZeropsReview.logic";
import { useReviewWide, WorkSheetChecksPassed } from "./WorkSheet";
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
const UNREAD_PLACES = Atom.make<ProjectPlacesRead>({ read: "unread", places: [], delivered: [] });
const NOT_AT_WORK = Atom.make(false);
const MAIN_BUILT = Atom.make<MainPreviewFailure | undefined>(undefined);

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
  // The repository its files and history are read in, where it touches several.
  const [repo, setRepo] = useState<string>();
  const link = { appId: target.groupId, number: target.number };
  const { read, readAgain, openChanges, changes, repos } = useChangeReviewRead(
    link,
    version,
    undefined,
    repo,
  );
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
      pausedRepo={
        read.detail.change.repos.find(
          (entry) =>
            mirrorDivergedSince(repos?.find(({ name }) => name === entry.repo)) !== undefined,
        )?.repo
      }
      repo={repo}
      onRepo={setRepo}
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
  pausedRepo,
  repo: askedRepo,
  onRepo,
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
  /** The change's repository whose GitHub mirror is paused, where one is. */
  readonly pausedRepo: string | undefined;
  readonly repo: string | undefined;
  readonly onRepo: (repo: string) => void;
}) {
  const { review } = detail;
  const change = detail.change;
  const look = changeReviewLook(change, version, false);
  const files = useReviewFiles(detail, look, askedRepo);
  const { shown } = files;
  // Its release lines read as its card in the conversation reads them.
  const releases = useReleaseFacts(change.appId);
  const link = { appId: change.appId, number: change.number };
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
  const conversation = useMateConversationOffers(null, person?.entry);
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
  const mateName = mate?.name ?? "Mate";
  const atWorkKey = useMemo(
    () =>
      orgId == null
        ? null
        : {
            orgId,
            appId: change.appId,
            mateProjectId: change.mateProjectId,
            number: change.number,
          },
    [change.appId, change.mateProjectId, change.number, orgId],
  );
  // Its Mate at work on it holds its Accept, as its card does (`changeAtWork`).
  const atWork = useProjection(changeAtWork, atWorkKey, NOT_AT_WORK);
  const mainFailed = useProjection(mainPreviewFailed, change.mateProjectId, MAIN_BUILT);
  const application = useApplicationPlaces(change.appId);
  const { addresses } = useApplicationAddresses(change.appId, application);
  const previewVersions = reviewPreviewOf(change);
  const environments = useAppsEnvironments([change.appId])[change.appId];
  const placesKey = useMemo(
    () => (orgId == null ? null : { orgId, appId: change.appId }),
    [orgId, change.appId],
  );
  // The Stages a merge feeds are the project's answer (`projectPlaces` view `delivered`).
  const { delivered } = useProjection(projectPlaces, placesKey, UNREAD_PLACES);
  const delivery = {
    ladder: {
      mainStages: delivered.flatMap((place) =>
        place.kind === "stage" ? [{ id: place.environmentId }] : [],
      ),
    },
    environments: environments?.environments,
  };

  const commitsFold = useReviewFold();
  const conversationFold = useReviewFold();
  // HQ chooses the working discussion until the reader explicitly selects a version.
  const comments = useChangeDiscussion({ ...link, ...(version === undefined ? {} : { version }) });

  const ref = shown.ref ?? undefined;
  const readout = files.readout;
  const diffs = useZeropsChangeFileDiffs({
    appId: change.appId,
    repo: shown.repo,
    base: readout.diffBase,
    head: shown.head ?? undefined,
  });
  const commits = useZeropsChangeCommits(
    commitsFold.open && review.commits === null
      ? {
          link,
          ...(askedRepo === undefined ? {} : { repo: askedRepo }),
          head: shown.head ?? undefined,
          version: look.version?.number,
          main: undefined,
        }
      : null,
  );
  const shownCommits =
    review.commits === null
      ? commits.readout.kind === "read"
        ? { kind: "read" as const, value: commits.readout.value.commits }
        : commits.readout
      : { kind: "read" as const, value: readout.commits };
  const at: GitRepoAt = { appId: change.appId, repo: shown.repo };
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
        : new Set(openChanges.map(({ number }) => queuedKey({ number }))),
    [openChanges, reviewingTogether],
  );
  const acknowledged = operation.acknowledged?.write;
  const confirmed =
    acknowledged?.kind === "merge-reviewed-change" &&
    change.standing?.change?.kind === "merged" &&
    ("expectedVersion" in acknowledged
      ? change.acceptedVersion?.number === acknowledged.expectedVersion
      : change.repos.some(({ landedHead }) => landedHead === acknowledged.expectedHead))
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

  // Asks the Mate about a change in the conversation of its branch, aimed at it off main: the branch
  // one name in each of its repositories.
  const askAbout = (
    mateProjectId: string,
    prompt: string,
    subject: { readonly appId: string; readonly number: number },
    options: {
      readonly branch: string | undefined;
      readonly send: boolean;
      readonly failedCheck?: { readonly reason: string | undefined } | undefined;
    },
  ) =>
    askMate(mateProjectId, prompt, {
      branch: options.branch,
      repositoryUrls:
        hqAddress === undefined
          ? undefined
          : change.repos.map(({ repo }) => repoUrl(hqAddress, subject.appId, repo)),
      about:
        options.branch === "main"
          ? undefined
          : {
              kind: "change",
              number: subject.number,
              ...(shown.head === null ? {} : { head: shown.head }),
            },
      send: options.send,
      failedCheck: options.failedCheck,
    });

  const reviewView = (
    <ChangeReviewView
      {...props}
      builtMs={target.builtMs}
      comments={comments}
      commits={shownCommits}
      commitsFold={commitsFold}
      conversationFold={conversationFold}
      detail={{ ...detail, change }}
      nextRelease={releases.nextRelease}
      live={changeLiveRelease(change.work, releases.releasesEnded)}
      delivery={delivery}
      diffs={diffs}
      files={files}
      face={mate}
      frame={frame}
      hqAddress={hqAddress}
      mateName={mateName}
      pausedRepo={pausedRepo}
      repoChoice={change.repos.length < 2 ? undefined : { value: shown.repo, onChange: onRepo }}
      atWork={atWork}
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
      pictureOf={nameOf.picture}
      mateNameOf={(id) => mates.get(id)?.name}
      relatedChange={(number) => {
        const matches = (row: RelatedChange & { readonly number: number }) => row.number === number;
        const related = changes?.find(matches) ?? listed?.find(matches);
        return related === undefined ? undefined : { ...related, title: changeWorkTitle(related) };
      }}
      onAskMate={
        conversation.write &&
        person?.mine === true &&
        change.mateGone !== true &&
        operations !== null &&
        orgId != null
          ? (mateProjectId, prompt, subject, branch = change.branch) =>
              operations.sendBaseRepair(orgId, () =>
                askAbout(mateProjectId, prompt, subject, { branch, send: true }),
              )
          : undefined
      }
      mainFailed={mainFailed}
      onFixMain={
        mainFailed !== undefined &&
        conversation.write &&
        person?.mine === true &&
        change.mateGone !== true
          ? () => askMate(change.mateProjectId, MAIN_PREVIEW_WORDS.ask(mainFailed), { send: false })
          : undefined
      }
      onAskChange={
        conversation.write && person?.mine === true && change.mateGone !== true
          ? (press, reason) =>
              askAbout(change.mateProjectId, "", change, {
                branch: change.branch,
                send: false,
                failedCheck: press.act === "ask-to-fix" ? { reason } : undefined,
              })
          : undefined
      }
      onViewBase={(base, from) => {
        if (frame === "dialog") {
          openReview({ kind: "change", groupId: base.appId, number: base.number }, { from });
          return;
        }
        void router.navigate({
          to: "/change/$groupId/$number",
          params: { groupId: base.appId, number: String(base.number) },
        });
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
      previewVersions={previewVersions}
      addresses={addresses}
      queue={queueLine}
      selectedVersion={version}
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
      watching={watching}
      code={code}
    />
  );
  return reviewView;
}

/** A relation under the change's path: its words around the changes it names, each by its token. */
function RelationLine({
  appId,
  relation,
  onOpen,
}: {
  readonly appId: string;
  readonly relation: BaseNote;
  readonly onOpen: ChangeReviewViewProps["onViewBase"];
}) {
  const { before, after } = BASE_NOTE_WORDS[relation.kind];
  return (
    <Text
      className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1"
      render={<div />}
      variant="meta"
    >
      {before === undefined ? null : <span>{before}</span>}
      {relation.numbers.map((number) => (
        <RelatedChange appId={appId} key={number} number={number} onOpen={onOpen} />
      ))}
      {after === undefined ? null : <span>{after}</span>}
    </Text>
  );
}

/** A change a relation names: its token's mark, never its title; pressed, it opens that change. */
function RelatedChange({
  appId,
  number,
  onOpen,
}: {
  readonly appId: string;
  readonly number: number;
  readonly onOpen: ChangeReviewViewProps["onViewBase"];
}) {
  const face = useChangeTokenFace(appId, { number });
  return (
    <ChangeTokenView
      disabled={onOpen === undefined}
      face={{ ...face, title: undefined }}
      onClick={(event) => onOpen?.({ appId, number }, event.currentTarget)}
    />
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
  readonly link: { readonly appId: string; readonly number: number };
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
  readonly addresses?: ReadonlyArray<AppAddress> | undefined;
  readonly detail?: ChangeMetadataResponse | undefined;
  readonly watching?: boolean;
  readonly frame?: ReviewFrame | undefined;
  readonly trail?: ReactNode;
  readonly reading?: boolean | undefined;
  readonly titleId?: string | undefined;
  readonly selectedVersion?: number | undefined;
  readonly mateName?: string | undefined;
  /** Its Mate is at work on it (`changeAtWork`): its steps say so and offer no Accept. */
  readonly atWork?: boolean | undefined;
  readonly modeHintLink?: ReactNode;
  readonly viewerId?: string | undefined;
  readonly nameOf?: ((userId: string) => string | undefined) | undefined;
  /** The platform's picture of somebody `nameOf` names. */
  readonly pictureOf?: ((userId: string) => string | null | undefined) | undefined;
  readonly mateNameOf?: ConversationReader["mateNameOf"] | undefined;
  readonly relatedChange?: ((number: number) => RelatedChange | undefined) | undefined;
  readonly face?: ReviewFaceProps | undefined;
  /** Its crew's faces, beside its Mate's in the head. */
  readonly crew?: ProcessCrew | undefined;
  /** The application's next release, which may carry it once merged. */
  readonly nextRelease?: WorkChangeFacts["nextRelease"];
  readonly live?: WorkChangeFacts["live"];
  /** How long its Mate's run worked to build it, where the conversation that opened it knows. */
  readonly builtMs?: number | undefined;
  /**
   * "Ask ‹Mate› to change it", and "Ask ‹Mate› to fix it" with its failed check's words: aims the
   * Mate's composer at this Draft.
   */
  readonly onAskChange?: ((press: ProcessPress, reason: string | undefined) => void) | undefined;
  /** Its Mate's main's previews that did not build (`mainPreviewFailed`): its card says so. */
  readonly mainFailed?: MainPreviewFailure | undefined;
  /** "Ask ‹Mate› to fix it" under that: the request left in its Mate's composer. */
  readonly onFixMain?: (() => void) | undefined;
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
  /** The change's repository whose GitHub mirror is paused, where one is. */
  readonly pausedRepo?: string | undefined;
  /**
   * Which of the change's repositories its files and history show, where it touches several: the
   * shown one, and the choice of another, which reads that repository's review again.
   */
  readonly repoChoice?:
    | { readonly value: string; readonly onChange: (repo: string) => void }
    | undefined;
  readonly pictures?: HqPictureSource | undefined;
  readonly previewVersions?: ReadonlyArray<number> | undefined;
  readonly versionsPager?: ReactNode;
  readonly delivery?: ChangeReviewDelivery | undefined;
  readonly openFold?: "conversation" | "versions" | "what-changed" | undefined;
  readonly openFiles?: ReadonlyArray<string> | undefined;
  readonly queue?: ReviewQueueLine | undefined;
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

/**
 * Send back's note: what the Mate should change, in the person's words, which HQ hands the Mate as
 * their comment. Send back stays off while it is blank; HQ refuses a note past its bound in its own
 * words under the foot. Esc cancels.
 */
function SendBackField({
  mateName,
  disabled,
  onSend,
  onCancel,
}: {
  readonly mateName: string;
  readonly disabled: boolean;
  readonly onSend: (note: string) => void;
  readonly onCancel: () => void;
}) {
  const [text, setText] = useState("");
  const note = text.trim();
  const ready = !disabled && note !== "";
  const question = `What should ${mateName} change?`;
  return (
    <div className="grid min-w-0 gap-2" data-review-send-back="">
      <Textarea
        aria-label={question}
        autoFocus
        disabled={disabled}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            // Esc closes the note and nothing else the sheet would close on it.
            event.preventDefault();
            event.stopPropagation();
            onCancel();
          }
        }}
        placeholder={question}
        value={text}
      />
      <div className="flex items-center justify-end gap-2">
        <Button onClick={onCancel} size="sm" variant="ghost">
          Cancel
        </Button>
        <Button disabled={!ready} onClick={() => onSend(note)} size="sm" variant="primary">
          Send back
        </Button>
      </div>
    </div>
  );
}

const DIFF_READING = () => ({ kind: "reading" }) as const;
const NO_COMMITS = { kind: "reading" } as const;
type OfferedWrite = ReturnType<typeof changeSheetVerdict>["writes"][number];

export function ChangeReviewView({
  detail,
  frame = "dialog",
  mateName = "Mate",
  nameOf = NAME_UNKNOWN,
  pictureOf,
  ...props
}: ChangeReviewViewProps) {
  const sheetWide = useReviewWide();
  const wide = sheetWide?.wide === true && frame !== "page";
  const appName = useProjectName(detail?.change.appId);
  // What its card's path says of its application, as its card in the conversation says it.
  const cardFacts = useMemo(
    () => ({
      number: detail?.change.number ?? 0,
      app: appName ?? detail?.change.repos[0]?.repo ?? "",
      production: detail?.change.work?.reach?.production === true,
      stage: false,
      ...(props.mainFailed === undefined ? {} : { mainFailed: props.mainFailed }),
    }),
    [
      appName,
      detail?.change.number,
      detail?.change.repos,
      detail?.change.work?.reach?.production,
      props.mainFailed,
    ],
  );
  const clock = useNowMs(props.now === undefined && detail !== undefined);
  const now = props.now ?? clock;
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const navigate = useNavigate();
  const [confirmation, setConfirmation] = useState<OfferedWrite | null>(null);
  // Send back's note field: open once its press is pressed, closed again by Cancel or the send.
  const [sendingBack, setSendingBack] = useState(false);
  const [initialConfirm, setInitialConfirm] = useState(props.confirmsDrop === true);
  const [baseRefusal, setBaseRefusal] = useState<string>();
  // The Description stands open beside the conversation, where the Draft is tried; wide, the files
  // beside it say it, and it folds away.
  const foldsOpen = sheetFoldsOpen({
    draft: detail?.change.standing?.draft != null,
    walking: props.queue?.onPrevious !== undefined || props.queue?.onNext !== undefined,
  });
  const descriptionBeside = useReviewFold(foldsOpen.whatChanged);
  const descriptionWide = useReviewFold();
  const description = wide ? descriptionWide : descriptionBeside;
  // A Mate has the task once it has a change: its brief folds away, as the Board's does then.
  const briefFold = useReviewFold();
  const files = useReviewFold((props.openFiles?.length ?? 0) > 0 || foldsOpen.files);
  // Opened from its Description press, the sheet stands open on it: its checks with its first file.
  const fromWhatChanged = props.openFold === "what-changed";
  const checks = useReviewFold(fromWhatChanged);
  const [checksShownFor, setChecksShownFor] = useState<string>();
  const versions = useReviewFold(props.openFold === "versions");
  const commits = useReviewFold();
  const conversation = useReviewFold(props.openFold === "conversation");
  if (detail === undefined) {
    const title = props.reading === true ? "Reading change…" : "Change unavailable";
    return (
      <WorkCardSheet
        back={
          props.back === undefined
            ? undefined
            : { label: props.back.label, onPress: props.back.onPress }
        }
        frame={frame === "page" ? "page" : "sheet"}
        trail={props.trail}
        foot={
          props.onReadAgain === undefined ? undefined : (
            <div>
              <Button onClick={props.onReadAgain} size="sm">
                Read again
              </Button>
            </div>
          )
        }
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
  const parts = previewBuildParts(change.previewBuild);
  const githubCheck = reviewGithubCheck(change, look);
  const githubRecovery =
    props.onAskMate === undefined ? undefined : reviewGithubRecovery(change, props.pausedRepo);
  const copy = changeSheetVerdict(change, look, {
    addresses: props.addresses,
    canViewBase: props.onViewBase !== undefined,
    conflictCount: detail.review.conflictPaths.length,
    delivery: props.delivery,
    mateName,
    mirrorPaused: props.pausedRepo !== undefined,
    nameOf,
    now,
    parts,
    relatedChange: props.relatedChange,
    viewerId: props.viewerId,
    watching: props.watching,
    writeRefused: refused !== undefined,
  });
  const { basePresses, firstAccept, writes } = copy;
  // While the check shows its progress under Now, the fold holds none of it.
  const checkRows = reviewCheckRows(
    copy.previewProgress === undefined ? previewCheckSteps(change.previewBuild) : [],
    githubCheck,
  );
  const checkCount = checkRows.length;
  // A build shows its running checks once per build.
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
  const offeredSendBack = writes.find((action) => action.press === "send-back");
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
  const writeDisabled = props.operation?.blocked === true;
  const selected = props.selectedVersion;
  const latest =
    props.onSelect === undefined
      ? undefined
      : () => props.onSelect?.(reviewChangeVersion(undefined));
  const mergeOffered = writes.some((action) => action.press === "merge");
  const standingReader = {
    mateName,
    userId: props.viewerId,
    person: (id: string) => nameOf?.(id),
    picture: pictureOf,
    watching: props.watching,
  };
  // Where HQ stands its work, read as every surface reads it (`changeWorkStep`).
  const hqStep = changeWorkStep(change, standingReader);
  const workState = hqStep.state;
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
    ...(props.onAskChange === undefined ? { asks: false } : {}),
  };
  // The same moment, and the same hold, the work's card in the conversation draws: its steps offer
  // no Drop, which is the sheet's ··· (`menu`), and no site, which the sheet never opens.
  const moment = changeWorkProcess(
    { ...change, nextRelease: props.nextRelease, live: props.live },
    {
      step: hqStep,
      people,
      presses: writes.flatMap(({ press }) => (press === "drop" ? [] : [press])),
    },
    {
      mateName,
      person: standingReader.person,
      picture: standingReader.picture,
      mate: {
        id: change.mateProjectId,
        name: mateName,
        tint: props.face?.tint ?? "violet",
        shape: props.face?.shape,
      },
    },
    {
      builtMs: props.builtMs,
      ladder: props.delivery?.ladder,
      crew: props.crew,
      mergeSays: writes.find((action) => action.press === "merge")?.sentence,
      merging: props.operation?.request?.action.press === "merge",
      atWork: props.atWork,
    },
  );
  const hold = moment.hold;
  const process = moment.process ?? undefined;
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
      case "what-changed":
        description.show();
        return;
      case "ask-to-change":
      case "ask-to-fix":
        props.onAskChange?.(press, hold?.reason);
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
  // A Work state HQ has not said stands nowhere: no stop, no step.
  const stopAt =
    workState === undefined || workState === "unknown"
      ? { stops: [], at: -1 }
      : workLine(workState, change.work?.reach);
  const steps = process === undefined ? [] : processSteps(process, reader).steps;
  // HQ's Work gave the reader a step this read of the change cannot press yet: read it again,
  // the step's presses waiting until it is here.
  const behind = !moved && stepAheadOfRead(steps, writes, firstAccept);
  // Its stop is the one HQ's Work state lights, as the work's card stands it: one moment, one line.
  const at = stopAt.at;
  const tone: StopsTone = copy.tone === "failed" || hold?.failed === true ? "danger" : "neutral";
  const line =
    stopAt.stops.length === 0
      ? undefined
      : {
          stops: stopAt.stops.map((stop) => stop.name),
          at,
          tone,
          pulse: copy.tone === "busy" && hold === undefined,
        };
  // What the block draws no step for stays the sheet's: the standing's own words and presses.
  const unmapped = process === undefined && !moved;
  // Where the block draws GitHub's lost connection (C13), its hold carries Reconnect GitHub.
  const footReconnect = process !== undefined && hqStep.cell === "C13" ? undefined : reconnect;
  const speaks = unmapped || (!moved && copy.speaks);
  // A hold step says the standing's own word and whom it waits on ("No longer builds on main",
  // "Not on the Preview yet", a clash, GitHub's lost connection), so under the steps stands only
  // why.
  const heading = steps.some((item) => item.key === "hold") ? undefined : copy.title;
  const extraPresses = sheetFootPresses(writes, { unmapped, steps });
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
        <div className="grid gap-1" data-review-state={copy.cell}>
          {heading === undefined ? null : (
            <Text render={<p />} variant={copy.tone === "failed" ? "error" : "description"}>
              {heading}
            </Text>
          )}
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
        footReconnect !== undefined ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {extraPresses.map((action) => (
            <PressWithSentence
              disabled={writeDisabled || (action.press === "send-back" && sendingBack)}
              key={
                action.write.kind === "ask-version-merge"
                  ? `ask:${action.write.userId}`
                  : action.press
              }
              label={action.label}
              onClick={() =>
                action.write.kind === "send-back-draft" ? setSendingBack(true) : pressWrite(action)
              }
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
                    { appId: change.appId, number: change.number },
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
        </div>
      ) : null}
      {offeredSendBack === undefined || !sendingBack || moved ? null : (
        <SendBackField
          disabled={writeDisabled}
          mateName={mateName}
          onCancel={() => setSendingBack(false)}
          onSend={(note) => {
            const { write } = offeredSendBack;
            setSendingBack(false);
            if (write.kind === "send-back-draft")
              pressWrite({ ...offeredSendBack, write: { ...write, note } });
          }}
        />
      )}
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
  // Where it touches several repositories, its files and history are read one repository at a time.
  const repoChoice =
    props.repoChoice === undefined ? null : (
      <div className="mb-2">
        <RepoChoice choice={props.repoChoice} repos={change.repos.map(({ repo }) => repo)} />
      </div>
    );
  const filesSection = (
    <ReviewSection
      title="Files"
      count={readout.filesKnown ? String(readout.files.length) : undefined}
      fold={files}
    >
      {repoChoice}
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
  const taskBrief = change.task?.brief ?? "";
  const brief = taskBrief.trim() === "" ? undefined : taskBrief;
  // A pull request in each of several repositories is named under its path; one stands on its card.
  const pullRequests = change.repos.flatMap(({ repo, pullRequest }) =>
    pullRequest === undefined ? [] : [{ repo, pullRequest }],
  );
  // What it includes or is built on, and its pull requests where it has several, said under its path.
  const note =
    relations.length === 0 && pullRequests.length < 2 ? undefined : (
      <div className="grid min-w-0 gap-1">
        {relations.map((relation) => (
          <RelationLine
            appId={change.appId}
            key={relation.kind}
            onOpen={props.onViewBase}
            relation={relation}
          />
        ))}
        {pullRequests.length < 2 ? null : (
          <Text className="flex flex-wrap gap-x-3" render={<p />} variant="remark">
            <PullRequestLinks pullRequests={pullRequests} />
          </Text>
        )}
      </div>
    );
  const sheet = {
    aside: wide ? filesSection : undefined,
    back:
      props.back === undefined
        ? undefined
        : { label: props.back.label, onPress: props.back.onPress },
    foot: nowFoot,
    frame: frame === "page" ? "page" : wide ? "wide" : "sheet",
    menu,
    number: <NumberChip number={change.number} size="sheet" />,
    onClose: props.onClose,
    onExpand: frame === "page" ? undefined : sheetWide?.toggle,
    title: look.title,
    titleId: props.titleId,
    trail: props.trail,
    walk: props.queue,
  } satisfies WorkCardSheetProps;
  const folds = (
    <>
      <ReviewDescription
        code={repoAt}
        description={look.body}
        fold={description}
        hqAddress={props.hqAddress}
        onOpenRun={props.onOpenRun}
        pictures={props.pictures}
        reading={false}
      />
      {brief === undefined ? null : (
        // The task this change is for, in the words it was put in, as the Board's task sheet says it.
        <ReviewSection fold={briefFold} title="Brief">
          <TaskBrief surface={false} text={brief} />
        </ReviewSection>
      )}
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
          choice={repoChoice}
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
    </>
  );
  return (
    <WorkCardSheet
      {...sheet}
      card={
        process === undefined ? (
          // A moment the card draws no step for keeps HQ's line of stops, with no card to grow.
          <>
            {line === undefined ? null : (
              <Stops at={line.at} labelled pulse={line.pulse} stops={line.stops} tone={line.tone} />
            )}
            {note}
          </>
        ) : (
          <ChangeCardExpanded
            facts={cardFacts}
            note={note}
            number={change.number}
            onFixMain={props.onFixMain}
            onPress={onProcessPress}
            pressing={writeDisabled || behind}
            process={process}
            reader={reader}
            steps={(run, yours) => (
              <>
                <ReadWhenBehind behind={behind} read={props.onBehind} />
                <ProcessLine
                  nowMs={now}
                  onPress={onProcessPress}
                  process={process}
                  reader={reader}
                  run={run}
                  writing={writeDisabled || behind}
                  yours={yours}
                />
              </>
            )}
            waits={hqStep.waits}
          />
        )
      }
    >
      {folds}
    </WorkCardSheet>
  );
}

function ReviewPreviewProgress({
  count,
  since,
  steps,
}: NonNullable<ReturnType<typeof changeSheetVerdict>["previewProgress"]>) {
  return (
    <div className="grid gap-2">
      {steps.length === 0 ? null : <ProcessSteps aria-label="Preview steps" steps={steps} />}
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
        <li className="flex flex-wrap items-center gap-1" key={version.number}>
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
      body: step.reason === undefined ? undefined : { text: step.reason },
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

/** Which of a change's repositories its files and history show, where it touches several. */
function RepoChoice({
  choice,
  repos,
}: {
  readonly choice: NonNullable<ChangeReviewViewProps["repoChoice"]>;
  readonly repos: ReadonlyArray<string>;
}) {
  return (
    <ToggleGroup
      aria-label="Repository"
      onValueChange={(value) => {
        const next = repos.find((repo) => repo === value[0]);
        if (next !== undefined && next !== choice.value) choice.onChange(next);
      }}
      value={[choice.value]}
      variant="segmented"
    >
      {repos.map((repo) => (
        <Toggle key={repo} value={repo}>
          {repo}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}
