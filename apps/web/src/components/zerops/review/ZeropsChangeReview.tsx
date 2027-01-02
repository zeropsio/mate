import { useHourClock } from "../../../hooks/useHourClock";
import { ON_CANVAS_WORD, showOnCanvas, useCanvasHosted } from "../designs/review/ChangeOnCanvas";
import { RECONNECT_GITHUB } from "@t3tools/client-runtime/zerops/standingTable";
import {
  changeSheetOf,
  type ChangeSheetDetail,
  type ChangeSheetLink,
  type ChangeSheetRead,
  type ChangeSheetSources,
  type ChangeSheetWrite,
} from "@t3tools/client-runtime/data/changeSheet";
import {
  UNREAD_CHANGE_SHEET,
  useChangeReviewRead,
  useChangeSheetKey,
  useChangeSheetRead,
  useChangeReadingShape,
  useChangeSheetSide,
  useSheetClock,
  type ChangeReadingShape,
  type ChangeSheetComments,
  type ChangeSheetFiles,
  type ChangeSheetPress,
  type ChangeSheetSideAsk,
  type ChangeSheetTarget,
} from "~/zerops/useChangeSheet";
import {
  sendBackNoteKey,
  setSendBackNote,
  useSendBackNotes,
  type OfferedBack,
} from "~/zerops/sendBack";
import { useOpenNextRelease } from "~/zerops/putLive";
import { useOpenReview } from "~/zerops/review";
import { useCheckGithub, type CheckGithubSaid } from "~/zerops/useCheckGithub";
import {
  BASE_NOTE_WORDS,
  type BaseNote,
  type ConversationReader,
} from "@t3tools/client-runtime/zerops";
import { changeRepoWords } from "@t3tools/client-runtime/zerops/projectFlow";
import type {
  ProcessAct,
  ProcessCheckPart,
  PressedAct,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import { DROP_WORK } from "@t3tools/client-runtime/zerops/work/workDrop";
import { pathStopOf } from "@t3tools/client-runtime/zerops/work/changeCard";
import type { MergedGateState } from "@t3tools/client-runtime/zerops/work/mergedGate";
import { acceptPressed } from "@t3tools/client-runtime/zerops/work/workCard";
import { workTitleOf } from "@t3tools/client-runtime/zerops/work/workTitle";
import type { ChangeTokenFace } from "@t3tools/client-runtime/zerops/work/changeToken";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMateSettingsLocation } from "~/components/settingsNext/mates/useMateSettingsLocation";
import { useId, useMemo, useState, type ReactNode } from "react";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import { Loading } from "~/components/ui/loading";
import { Skeleton } from "~/components/ui/skeleton";
import { cn } from "~/lib/utils";
import { Stops } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import {
  CHANGE_PRESS_WORDS,
  changePressFailure,
  changePressSaid,
  type ChangePressOutcome,
  type ChangePressState,
} from "@t3tools/client-runtime/zerops/work/changePress";
import { Textarea } from "~/components/ui/textarea";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";
import { PressWithSentence } from "../PressWithSentence";
import { useNowMs } from "~/zerops/useNowMs";
import { useMergedGate, useProjectName } from "~/zerops/projectDoor";

import {
  GitBrowserLink,
  gitCodeLink,
  gitFileLink,
  type GitRepoAt,
} from "../gitBrowser/GitBrowserLink";
import { TaskBrief } from "../TaskBrief";
import { MateFace, PersonAvatar, ProcessSteps, type ProcessSubRow } from "../primitives";
import { RunningClock } from "../system/RunningLine";
import { ChangeCardExpanded, HeadSeat, WorkPath } from "../process/ChangeCard";
import type { PressStanding } from "../process/PathPresses";
import { ChangeTokenView } from "../ChangeToken";
import { useChangeTokenFace } from "~/zerops/useChangeTokenFace";
import { ProcessLine } from "../process/ProcessLine";
import { WorkCardSheet, WorkSheetAskedBy, type WorkCardSheetProps } from "./WorkSheet";
import { useWorkSheetDock, WorkSheetDocked, WorkSheetNow } from "./workSheetDock";
import { CrewBuiltPieces, CrewInDraftNote, CrewTellField } from "../../ask/CrewInDraft";
import { useReplyDraft } from "../../ask/CrewWorker";
import { PullRequestLinks } from "../system/ChangeFacts";
import { ReviewDescription } from "./ReviewDescription";
import { ReviewConversation } from "./ReviewConversation";
import { ReviewCommits } from "./ReviewCommits";
import {
  NOTE_MOST,
  sendBackNote,
  sheetFilesOpen,
  sheetFoldsOpen,
  versionTime,
} from "./ZeropsChangeReview.logic";
import { changesScreens, ReviewScreens } from "../designs/app/ReviewScreens";
import { askingPeople } from "@t3tools/client-runtime/zerops";
import { actPress, pressRoute } from "@t3tools/client-runtime/zerops/work/actPresses";
import { githubConnectLocation, githubSettingsOf, repoPageLocation } from "../gitMirror.logic";
import { projectRepositories } from "@t3tools/client-runtime/data/projections/project";
import { UNREAD_REPOSITORIES } from "~/zerops/projectDoor";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { changeReadReason } from "~/zerops/changeRead";
import { ReleaseAhead } from "~/zerops/useReleaseServicePlan";
import { readableRepos, reviewedRepo } from "@t3tools/client-runtime/zerops/work/changeRepos";
import { heldRepositoryOf } from "@t3tools/client-runtime/zerops/work/workStep";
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
  type ReviewFoldState,
  type ReviewQueueLine,
} from "./ZeropsReviewSurface";

type WriteAction = ChangeSheetWrite;
/** What a sheet reads beside its change before the account has said: no one named, nothing delivered. */
const UNREAD_SOURCES = UNREAD_CHANGE_SHEET;
const NOTHING_TO_CLOSE = () => {};

interface ChangeReviewProps {
  readonly target: ChangeSheetTarget;
  readonly frame?: ReviewFrame;
  readonly trail?: ReactNode;
  readonly titleId: string | undefined;
  /** Its head's Close, and what leaves it as a press opens elsewhere; absent where its holder closes it. */
  readonly onClose?: (() => void) | undefined;
  readonly back?: ReviewButton | undefined;
  readonly initialVersion?: number | undefined;
  readonly openFold?: "versions" | "what-changed" | undefined;
  /** It opens on its Drop's confirmation. */
  readonly confirmsDrop?: WriteAction | undefined;
  /** It opens on the list of whom to ask for its merge. */
  readonly asksMerge?: true | undefined;
}

export function ZeropsChangeReview(props: ChangeReviewProps) {
  return <LinkedChangeReview key={useChangeSheetKey(props.target)} {...props} />;
}

function LinkedChangeReview({
  target,
  frame = "dialog",
  initialVersion,
  confirmsDrop,
  ...props
}: ChangeReviewProps) {
  const sheet = useChangeSheetRead(target, initialVersion);
  // Asked once, on opening: a version picked since stands without it.
  const [asksDrop, setAsksDrop] = useState(confirmsDrop);
  const { read, version } = sheet;
  // What the page already holds of it (its token's face) heads the sheet while its record is read.
  const face = useChangeTokenFace(target.groupId, target);
  // Its shape too, where the page already lists the change: the stand-in is the sheet's own height.
  const shape = useChangeReadingShape(target);
  useReviewHold(read.kind === "reading");
  if (read.kind !== "read")
    return (
      <ChangeReviewView
        {...props}
        frame={frame}
        known={{ appId: target.groupId, face, shape }}
        reading={read.kind === "reading"}
        readReason={changeReadReason(read)}
        onReadAgain={read.kind === "reading" ? undefined : sheet.readAgain}
      />
    );

  return (
    <AdmittedChangeReview
      {...props}
      confirmsDrop={asksDrop}
      cursor={sheet.cursor}
      detail={read.detail}
      frame={frame}
      key={version ?? "latest"}
      onCursor={sheet.setCursor}
      onReadAgain={sheet.readMoved}
      onSelect={(picked) => {
        setAsksDrop(undefined);
        sheet.select(picked);
      }}
      openChanges={sheet.openChanges}
      operation={sheet.operation}
      repo={sheet.repo}
      onRepo={sheet.setRepo}
      target={target}
      version={version}
    />
  );
}

function AdmittedChangeReview({
  cursor,
  detail,
  frame,
  onCursor,
  onReadAgain,
  onSelect,
  openChanges,
  operation,
  repo,
  onRepo,
  target,
  version,
  ...props
}: ChangeReviewProps & {
  readonly openChanges: ChangeSheetSideAsk["openChanges"];
  readonly detail: ChangeSheetDetail;
  readonly frame: ReviewFrame;
  readonly version: number | undefined;
  readonly cursor: string | undefined;
  readonly onCursor: (cursor: string | undefined) => void;
  readonly onSelect: (version: number | undefined) => void;
  readonly onReadAgain: (() => void) | undefined;
  readonly operation: ChangeSheetPress;
  readonly repo: string | undefined;
  readonly onRepo: (repo: string) => void;
}) {
  const commitsFold = useReviewFold();
  const conversationFold = useReviewFold();
  const navigate = useNavigate();
  // Sign in, for a Mate that needs one before it can be asked, opens its agents page.
  const mateSettings = useMateSettingsLocation(detail.change.appId, detail.change.mateProjectId);
  // Unarchiving happens on GitHub: the repositories' remotes, read only while HQ asks for it.
  const unarchives = detail.change.next?.move === "unarchive";
  const orgId = useAccountOrgId();
  const { all: githubRepos } = useProjection(
    projectRepositories,
    unarchives && orgId !== null ? { orgId, appId: detail.change.appId } : null,
    UNREAD_REPOSITORIES,
  );
  // Check again, where GitHub refused the accepted version's push and the person fixed it there.
  const checkGithub = useCheckGithub(detail.change.appId);
  const side = useChangeSheetSide({
    target,
    detail,
    dialog: frame === "dialog",
    version,
    repo,
    openChanges,
    operation,
    commitsOpen: commitsFold.open,
    onClose: props.onClose,
    onCursor,
  });
  const { change } = side;
  const releaseGate = useMergedGate(change.appId);
  return (
    <ChangeReviewView
      {...props}
      releaseGate={releaseGate}
      builtMs={target.builtMs}
      comments={side.comments}
      commits={side.commits}
      commitsFold={commitsFold}
      conversationFold={conversationFold}
      detail={{ ...detail, change }}
      sources={side.sources}
      diffs={side.diffs}
      files={side.files}
      frame={frame}
      repoChoice={
        readableRepos(change.repos).length < 2
          ? undefined
          : { value: side.files.shown.repo, onChange: onRepo }
      }
      mateNameOf={side.mateNameOf}
      githubSettingsOf={(each) => githubSettingsOf(githubRepos, each)}
      onAskMate={side.onAskMate}
      onAskChange={side.onAskChange}
      onOpenConversation={side.onOpenConversation}
      onSignIn={
        side.signsIn && mateSettings !== null
          ? () => {
              props.onClose?.();
              void navigate(mateSettings);
            }
          : undefined
      }
      onCheckGithub={checkGithub.check}
      checkGithub={checkGithub}
      onViewBase={side.onViewBase}
      onOpenRun={side.onOpenRun}
      onPress={operation.press}
      onReadAgain={onReadAgain}
      onRetry={operation.retry}
      onRetryCommits={side.retryCommits}
      onSelect={onSelect}
      operation={operation}
      previewVersions={side.previewVersions}
      queue={side.queue}
      selectedVersion={version}
      onOlderVersions={side.onOlderVersions}
      versionsPager={
        cursor === undefined ? undefined : (
          <ReviewVersionPages
            cursor={cursor}
            link={side.link}
            onCursor={onCursor}
            onSelect={onSelect}
            selectedVersion={version}
            previewVersions={side.previewVersions}
          />
        )
      }
      viewerId={side.viewerId}
      watching={side.watching}
      code={side.code}
    />
  );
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
          reason="These versions couldn't be read."
          onRetry={readAgain}
        />
      )}
    </>
  );
}

type Commits = Parameters<typeof ReviewCommits>[0]["commits"];
export interface ChangeReviewViewProps {
  readonly detail?: ChangeSheetDetail | undefined;
  /** What the sheet reads beside its change (`changeSheet`): its Mate, its people, its delivery. */
  readonly sources?: ChangeSheetSources | undefined;
  /** The way to the application's next release, which its card's foot offers once it is merged. */
  readonly releaseGate?: MergedGateState | undefined;
  readonly watching?: boolean;
  readonly frame?: ReviewFrame | undefined;
  readonly trail?: ReactNode;
  readonly reading?: boolean | undefined;
  readonly readReason?: string | undefined;
  /**
   * What the page holds of the change before its record is read: its application, and its token's
   * face (number, HQ's Work title and stop). The reading sheet stands in the read one's shape.
   */
  readonly known?:
    | {
        readonly appId: string;
        readonly face: ChangeTokenFace;
        /** Its steps and what opens it as the sheet will draw them, where the page lists it. */
        readonly shape?: ChangeReadingShape | undefined;
      }
    | undefined;
  readonly titleId?: string | undefined;
  readonly selectedVersion?: number | undefined;
  readonly viewerId?: string | undefined;
  readonly mateNameOf?: ConversationReader["mateNameOf"] | undefined;
  /** How long its Mate's run worked to build it, where the conversation that opened it knows. */
  readonly builtMs?: number | undefined;
  /**
   * "Ask ‹Mate› to change it", and "Ask ‹Mate› to fix it" with its request (`ask`): aims the
   * Mate's composer at this Draft.
   */
  readonly onAskChange?: ((ask: string | undefined, back?: OfferedBack) => void) | undefined;
  /** Open conversation, where its Mate fixes it: the Mate's conversation of the change. */
  readonly onOpenConversation?: (() => void) | undefined;
  /** Sign in, where its Mate needs the reader's sign-in before it can be asked: its agents page. */
  readonly onSignIn?: (() => void) | undefined;
  /** Check again: HQ asks GitHub again for the repository's refused push. */
  readonly onCheckGithub?: ((repo: string) => void) | undefined;
  /** Its Check again on its way, and what it came to. */
  readonly checkGithub?:
    | { readonly busy: boolean; readonly said?: CheckGithubSaid | undefined }
    | undefined;
  /** A repository's GitHub settings page, where the sheet holds it (Unarchive on GitHub opens it). */
  readonly githubSettingsOf?: ((repo: string) => string | null) | undefined;
  readonly now?: number | undefined;
  readonly code?: (GitRepoAt & { readonly sha: string }) | undefined;
  readonly confirmsDrop?: WriteAction | undefined;
  readonly asksMerge?: true | undefined;
  readonly operation?:
    | {
        /** Whether a press of what HQ offers can be sent now (`changePressState`). */
        readonly stateOf: (offered: boolean) => ChangePressState;
        /** What came of the reader's last press. */
        readonly outcome: ChangePressOutcome | undefined;
        readonly changing?: boolean;
        /** The press on its way to HQ: this sheet's, or a Merge another surface of it made. */
        readonly pressing?: WriteAction["press"] | undefined;
        readonly moved: boolean;
        readonly movedPress?: WriteAction["press"] | undefined;
      }
    | undefined;
  readonly commits?: Commits | undefined;
  readonly files?: ChangeSheetFiles | undefined;
  readonly diffs?:
    | { readonly diffOf: (path: string) => ReviewDiffState; readonly ask?: (path: string) => void }
    | undefined;
  readonly commitsFold?: ReviewFoldState | undefined;
  readonly conversationFold?: ReviewFoldState | undefined;
  readonly comments?: ChangeSheetComments | undefined;
  /**
   * Which of the change's repositories its files and history show, where it touches several: the
   * shown one, and the choice of another, which reads that repository's review again.
   */
  readonly repoChoice?:
    | { readonly value: string; readonly onChange: (repo: string) => void }
    | undefined;
  readonly previewVersions?: ReadonlyArray<number> | undefined;
  readonly versionsPager?: ReactNode;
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
        link: ChangeSheetLink,
        branch?: string,
      ) => string | undefined)
    | undefined;
  readonly onViewBase?: ((link: ChangeSheetLink, from: HTMLElement) => void) | undefined;
  readonly onPress?: ((action: WriteAction) => void) | undefined;
  /** Shows a version, or the latest with none. */
  readonly onSelect?: ((version: number | undefined) => void) | undefined;
  readonly onReadAgain?: (() => void) | undefined;
  readonly onRetry?: (() => void) | undefined;
  readonly onRetryCommits?: (() => void) | undefined;
  /** Its head's Close, and what leaves it as a press opens elsewhere; absent where its holder closes it. */
  readonly onClose?: (() => void) | undefined;
  readonly back?: ReviewButton | undefined;
}

/**
 * Send back's note: what the Mate should change, in the person's words, which HQ hands the Mate as
 * their comment. Send back stays off while it is blank or longer than HQ takes, which the field
 * says. Esc cancels.
 */
function SendBackField({
  mateName,
  disabled,
  text,
  onText,
  onSend,
  onCancel,
}: {
  readonly mateName: string;
  readonly disabled: boolean;
  readonly text: string;
  readonly onText: (text: string) => void;
  readonly onSend: (note: string) => void;
  readonly onCancel: () => void;
}) {
  const { note, over } = sendBackNote(text);
  const ready = !disabled && note !== "" && over === 0;
  const limitId = useId();
  const question = `What should ${mateName} change?`;
  return (
    <div className="grid min-w-0 gap-2" data-review-send-back="">
      <Textarea
        aria-label={question}
        aria-describedby={over > 0 ? limitId : undefined}
        aria-invalid={over > 0}
        autoFocus
        disabled={disabled}
        onChange={(event) => onText(event.target.value)}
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
      {over > 0 ? (
        <Text id={limitId} render={<p />} role="alert" variant="error">
          {`A note holds ${NOTE_MOST.toLocaleString("en-US")} characters. Shorten yours by ${over.toLocaleString("en-US")}.`}
        </Text>
      ) : null}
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
type OfferedWrite = ChangeSheetRead["words"]["writes"][number];

export function ChangeReviewView({
  detail,
  frame = "dialog",
  sources = UNREAD_SOURCES,
  ...props
}: ChangeReviewViewProps) {
  const sheetWide = useReviewWide();
  const wide = sheetWide?.wide === true && frame !== "page";
  const appName = useProjectName(detail?.change.appId ?? props.known?.appId);
  const canvasHosted = useCanvasHosted();
  // What its card's path says of its application, as its card in the conversation says it.
  const cardFacts = useMemo(
    () => ({
      app: appName ?? (detail === undefined ? "" : (reviewedRepo(detail.change.repos) ?? "")),
      ...(sources.appProduction === undefined ? {} : { appProduction: sources.appProduction }),
      ...(sources.mainBuilding === true ? { mainBuilding: true as const } : {}),
      ...(sources.checkUsualMs === undefined ? {} : { checkUsualMs: sources.checkUsualMs }),
      ...(sources.links === undefined ? {} : { links: sources.links }),
      ...(props.releaseGate === undefined || props.releaseGate.g === "unread"
        ? {}
        : { releaseGate: props.releaseGate }),
      ...(detail?.change.lastMerger === undefined ? {} : { lastMerger: detail.change.lastMerger }),
    }),
    [
      appName,
      detail?.change.lastMerger,
      detail?.change.repos,
      sources.appProduction,
      sources.mainBuilding,
      sources.checkUsualMs,
      sources.links,
      props.releaseGate,
    ],
  );
  const clock = useNowMs(props.now === undefined && detail !== undefined);
  const now = props.now ?? clock;
  const timeOf = useSheetClock();
  const navigate = useNavigate();
  const openNextRelease = useOpenNextRelease(detail?.change.appId ?? props.known?.appId ?? "");
  const openReview = useOpenReview();
  const [confirmation, setConfirmation] = useState<WriteAction | null>(props.confirmsDrop ?? null);
  // Send back's note field: open once its press is pressed, closed again by Cancel or the send. It
  // holds the offer as it stood when pressed, so a send names the revision the person read, and a
  // newer offer takes a fresh press; the note outlives a refused send.
  const [sendingBack, setSendingBack] = useState<OfferedWrite | null>(null);
  const orgId = useAccountOrgId();
  const noteKey = sendBackNoteKey(sendingBack ?? undefined, orgId);
  const backNote = useSendBackNotes((notes) =>
    noteKey === undefined ? "" : (notes.get(noteKey)?.text ?? ""),
  );
  // Tell the crew…'s field, while a crew's run works in it: open once pressed, closed once sent.
  const [tellingCrew, setTellingCrew] = useState(false);
  const crewWords = useReplyDraft();
  const [baseRefusal, setBaseRefusal] = useState<string>();
  // The Description stands open beside the conversation, where the Draft is tried; wide, the files
  // beside it say it, and it folds away.
  const foldsOpen = sheetFoldsOpen({
    draft: detail !== undefined && detail.change.said?.facts.side === "draft",
    files: detail?.review.files?.length,
    walking: props.queue?.onPrevious !== undefined || props.queue?.onNext !== undefined,
  });
  const descriptionBeside = useReviewFold(foldsOpen.whatChanged);
  const descriptionWide = useReviewFold();
  const description = wide ? descriptionWide : descriptionBeside;
  // A Mate has the task once it has a change: its brief folds away, as the Board's does then.
  const briefFold = useReviewFold();
  const files = useReviewFold((props.openFiles?.length ?? 0) > 0 || foldsOpen.files);
  // A change to a design opens on its screens: they are what changed.
  const screensFold = useReviewFold(true);
  // Opened from its Description press, the sheet stands open on it: its checks with its first file.
  const fromWhatChanged = props.openFold === "what-changed";
  const checks = useReviewFold(fromWhatChanged);
  const [checksShownFor, setChecksShownFor] = useState<string>();
  const versions = useReviewFold(props.openFold === "versions");
  const commits = useReviewFold();
  const conversation = useReviewFold(props.openFold === "conversation");
  if (detail === undefined && props.reading === true && props.known !== undefined) {
    const { face } = props.known;
    const words = face.title ?? workTitleOf(face.number);
    return (
      <WorkCardSheet
        back={
          props.back === undefined
            ? undefined
            : { label: props.back.label, onPress: props.back.onPress }
        }
        card={
          <>
            <WorkPath
              app={cardFacts.app}
              at={face.state === "phase" || face.state === "failed" ? pathStopOf(face.stop) : null}
              failed={face.state === "failed"}
              mate={sources.mate}
              worker={undefined}
              waits={false}
            />
            {/* At its foot it has the presses' own room (`ReadingSteps`). */}
            {props.known.shape?.opens === true && (frame === "page" || !props.known.shape.foot) ? (
              <div className="h-8 pointer-coarse:h-11" />
            ) : null}
            <WorkSheetNow>
              <ReadingSteps
                foot={props.known.shape?.foot === true}
                rows={props.known.shape?.rows}
              />
            </WorkSheetNow>
          </>
        }
        frame={frame === "page" ? "page" : wide ? "wide" : "sheet"}
        number={<HeadSeat number={face.number} size="sheet" />}
        by={
          props.known.shape === undefined
            ? undefined
            : askedBy(props.known.shape.asker, props.known.shape.mate, props.viewerId)
        }
        onClose={props.onClose}
        onExpand={frame === "page" ? undefined : sheetWide?.toggle}
        title={words}
        titleId={props.titleId}
        titleWords={
          face.title === undefined ? (
            <>
              <span className="sr-only">{words}</span>
              <Skeleton
                aria-hidden="true"
                className="inline-block h-4 w-72 max-w-full align-middle"
                shape="pill"
                surface="card"
              />
            </>
          ) : undefined
        }
        trail={props.trail}
      >
        <ReviewDescription
          description={undefined}
          fold={description}
          onOpenRun={undefined}
          reading
        />
      </WorkCardSheet>
    );
  }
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
          props.readReason === undefined && props.onReadAgain === undefined ? undefined : (
            <>
              {props.readReason === undefined ? null : (
                <Text render={<p />} role="status" variant="error">
                  {props.readReason}
                </Text>
              )}
              {props.onReadAgain === undefined ? null : (
                <div>
                  <Button onClick={props.onReadAgain} size="sm">
                    Read again
                  </Button>
                </div>
              )}
            </>
          )
        }
        onClose={props.onClose}
        title={title}
        titleId={props.titleId}
      />
    );
  }

  const { change } = detail;
  // Its writes are pressed through the one answer the card's are (`changePressState`): HQ's
  // offers are its presses, so only the record's own state holds them.
  const pressState = props.operation?.stateOf(true);
  const outcome = props.operation?.outcome;
  // A moved press says so in its own words below.
  const checked = props.checkGithub?.said;
  const said =
    checked !== undefined
      ? checked
      : outcome === undefined || outcome.kind === "moved"
        ? undefined
        : changePressSaid(outcome);
  const failure =
    baseRefusal !== undefined
      ? { what: CHANGE_PRESS_WORDS.refused, reason: baseRefusal }
      : checked?.failed === true
        ? { what: "Check again didn't go.", reason: checked.line }
        : outcome === undefined
          ? undefined
          : changePressFailure(outcome);
  const pressWrite = (action: WriteAction) => {
    setBaseRefusal(undefined);
    props.onPress?.(action);
  };
  const verdict = changeSheetOf(detail, sources, {
    selectedVersion: props.selectedVersion,
    viewerId: props.viewerId,
    now,
    clock: timeOf,
    watching: props.watching,
    asksMate: props.onAskMate !== undefined,
    asksChange: props.onAskChange !== undefined,
    signsIn: props.onSignIn !== undefined,
    canViewBase: props.onViewBase !== undefined,
    moved: props.operation?.moved === true,
    merging: props.operation?.pressing === "merge",
    footed: frame !== "page",
    builtMs: props.builtMs,
  });
  const { look, words: copy, githubCheck, githubRecovery, mateName, nameOf, hold } = verdict;
  // An Accept just pressed runs in its place at the sheet's foot, as on its card.
  const process =
    verdict.process === undefined
      ? undefined
      : acceptPressed(verdict.process, props.operation?.pressing);
  const relations = verdict.relations;
  const { basePresses, writes } = copy;
  // While the check shows its progress under Now, the fold holds none of it.
  const checkRows = reviewCheckRows(verdict.checkSteps, githubCheck);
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
  const standingNotes = verdict.notes;
  const stage = verdict.stage;
  const movedPress = props.operation?.movedPress;
  const offeredDrop = writes.find((action) => action.press === "drop");
  const offeredSendBack = writes.find((action) => action.press === "send-back");
  const reconnectTo = (repo: string | undefined) =>
    repo === undefined ? undefined : githubConnectLocation(change.appId, repo);
  if (sendingBack !== null && noteKey !== sendBackNoteKey(offeredSendBack, orgId))
    setSendingBack(null);
  // A version that offers no Drop confirms none.
  const drop = offeredDrop === undefined ? undefined : (confirmation ?? undefined);
  const dropConfirmation = drop === undefined ? undefined : verdict.dropConfirmation(drop);
  const readout = props.files?.readout ?? verdict.readout;
  const repoAt = props.code;
  // A write on its way waits; a held one is drawn held and, pressed, says why (`press`).
  const writeDisabled = pressState?.kind === "on-its-way";
  const writeHeld = pressState?.kind === "held";
  const heldWhy = pressState?.kind === "held" ? pressState.why : undefined;
  // Held, its why stands beside the card's presses: said there once.
  const pressLine =
    said?.failed === false && !(process !== undefined && said.line === heldWhy)
      ? said.line
      : undefined;
  const standingOf = (act: ProcessAct): PressStanding => {
    const press = actPress(act);
    if (!press) return "free";
    const button = copy.buttons.find((item) => item.press === press);
    if (button && "held" in button) return { held: button.held };
    return heldWhy === undefined ? "free" : { held: heldWhy };
  };
  const selected = props.selectedVersion;
  const latest = props.onSelect === undefined ? undefined : () => props.onSelect?.(undefined);
  // What a press does is its card's too (`pressRoute`); the page sends the offers of the version it
  // shows and confirms its own Drop.
  const onProcessPress = (press: PressedAct) => {
    const route = pressRoute(press, { hold, repo: heldRepositoryOf(change) });
    switch (route.to) {
      case "hq": {
        const offer = press.askOffer ?? copy.buttons.find((item) => item.press === route.press);
        const write = offer && "write" in offer ? askingPeople(offer, route.people) : undefined;
        if (!writeDisabled && write !== undefined) pressWrite(write);
        return;
      }
      // HQ's Send back goes with the person's message, never at this press, so an aim cleared
      // unsent takes nothing back.
      case "mate": {
        if (writeDisabled) return;
        const back = route.sendsBack ? offeredSendBack : undefined;
        if (
          !route.sendsBack ||
          !copy.buttons.some((item) => item.press === "send-back" && "held" in item)
        )
          props.onAskChange?.(route.ask, back);
        return;
      }
      case "drop":
        if (!writeDisabled && offeredDrop !== undefined) setConfirmation(offeredDrop);
        return;
      // Its way to its users: Put live while the application has no production, else its release.
      case "release":
        openNextRelease();
        return;
      case "live-release":
        openReview({ kind: "release", groupId: change.appId, tag: route.tag });
        return;
      case "page":
        window.open(route.url, "_blank", "noopener,noreferrer");
        return;
      case "crew":
        setTellingCrew((open) => !open);
        return;
      case "conversation":
        props.onOpenConversation?.();
        return;
      case "sign-in":
        props.onSignIn?.();
        return;
      case "check-github":
        props.onCheckGithub?.(route.repo);
        return;
      case "github-settings":
        props.onClose?.();
        return void navigate({ to: "/settings/automation" });
      case "open-repository":
        props.onClose?.();
        return void navigate(repoPageLocation(change.appId, route.repo));
      case "reconnect-github":
        props.onClose?.();
        void navigate(githubConnectLocation(change.appId, route.repo));
        return;
      case "disconnect-github":
        props.onClose?.();
        void navigate(repoPageLocation(change.appId, route.repo, "disconnect"));
        return;
      case "unarchive-github": {
        const settings = props.githubSettingsOf?.(route.repo) ?? null;
        if (settings !== null) return void window.open(settings, "_blank", "noopener,noreferrer");
        props.onClose?.();
        void navigate(repoPageLocation(change.appId, route.repo));
        return;
      }
      case "what-changed":
        description.show();
        return;
      case "nowhere":
        return;
    }
  };
  const { reader, line, unmapped, speaks, heading } = verdict;
  // The crew whose run works in it: its owner's note goes to the crew (`tell-crew`).
  const crewAtWork = process?.crew;
  const tellsCrew =
    crewAtWork?.run === undefined ? undefined : { ...crewAtWork, run: crewAtWork.run };
  const footReconnect = reconnectTo(verdict.footReconnect);
  const extraPresses = verdict.footPresses;
  const nowFoot = (
    <>
      {props.releaseGate?.g === "ready" ? <ReleaseAhead groupId={change.appId} /> : null}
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
      {speaks && (heading !== undefined || copy.body !== "") ? (
        <div className="grid gap-1" data-review-state={copy.reading?.now.word}>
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
        <Text key={note} render={<p />} className="whitespace-pre-wrap" variant="meta">
          {note}
        </Text>
      ))}
      {dropConfirmation !== undefined ? (
        <Alert layout="wrap" surface="tint" variant="warning">
          <AlertTitle>{dropConfirmation.question}</AlertTitle>
          <AlertDescription>
            <p>{dropConfirmation.consequences.join(" ")}</p>
          </AlertDescription>
          <AlertAction>
            <Button
              variant="destructive"
              aria-disabled={writeHeld || undefined}
              disabled={writeDisabled}
              onClick={() => {
                setConfirmation(null);
                pressWrite(dropConfirmation.action);
              }}
            >
              {DROP_WORK}
            </Button>
            <Button variant="ghost" onClick={() => setConfirmation(null)}>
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
              disabled={
                writeDisabled ||
                "held" in action ||
                (action.press === "send-back" && sendingBack !== null)
              }
              held={writeHeld || "held" in action}
              key={action.press}
              label={action.label}
              onClick={() =>
                !("write" in action)
                  ? undefined
                  : action.write.kind === "send-back-draft"
                    ? setSendingBack(action)
                    : pressWrite(action)
              }
              sentence={"held" in action ? action.held : action.sentence}
              size="sm"
              variant={unmapped && action.press === change.said?.seat ? "primary" : "secondary"}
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
                // A long held Draft's title wraps inside a narrow sheet rather than run past its edge.
                className="h-auto min-h-8 max-w-full whitespace-normal text-start"
                size="sm"
                variant={index === 0 ? "primary" : "secondary"}
                onClick={(event) => {
                  const from = event.currentTarget;
                  verdict.actOnBase(press, {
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
              // A long Mate name and ask wrap inside a narrow sheet rather than run past its edge.
              className="h-auto min-h-8 max-w-full whitespace-normal text-start"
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
      {sendingBack === null || noteKey === undefined || moved ? null : (
        <SendBackField
          disabled={writeDisabled}
          mateName={mateName}
          onCancel={() => {
            setSendingBack(null);
            setSendBackNote(noteKey, "");
          }}
          onSend={(note) => {
            const { write } = sendingBack;
            setSendingBack(null);
            if (write.kind === "send-back-draft")
              pressWrite({ ...sendingBack, write: { ...write, note } });
          }}
          onText={(text) => setSendBackNote(noteKey, text)}
          text={backNote}
        />
      )}
      {tellingCrew && tellsCrew !== undefined ? (
        <CrewTellField
          crew={tellsCrew}
          draftState={crewWords}
          onClose={props.onClose ?? NOTHING_TO_CLOSE}
          onDone={() => setTellingCrew(false)}
        />
      ) : null}
      {pressLine === undefined ? null : (
        <Text render={<p role="status" />} variant="description">
          {pressLine}
        </Text>
      )}
      {failure === undefined ? null : (
        <ReviewFailed
          what={failure.what}
          reason={failure.reason}
          onRetry={baseRefusal === undefined ? (props.onRetry ?? props.onReadAgain) : undefined}
        />
      )}
    </>
  );
  // Its pages on the canvas, as on its card in the conversation: offered where a conversation's
  // view stands the canvas; its notes are asked from the card.
  const onCanvas = !canvasHosted
    ? undefined
    : showOnCanvas({
        appId: change.appId,
        links: cardFacts.links,
        mate: mateName,
        mateProjectId: change.mateProjectId,
        number: change.number,
        onAsk: props.onAskChange && ((message) => props.onAskChange?.(message)),
        title: change.title,
      });
  const menu = [
    ...(onCanvas === undefined ? [] : [{ label: ON_CANVAS_WORD, onPress: onCanvas }]),
    ...(offeredDrop === undefined
      ? []
      : [
          {
            label: offeredDrop.label,
            tip: offeredDrop.sentence,
            destructive: true,
            onPress: () => setConfirmation(offeredDrop),
          },
        ]),
  ];
  // Where it touches several repositories, its files and history are read one repository at a time.
  const repoChoice =
    props.repoChoice === undefined ? null : (
      <div className="mb-2">
        <RepoChoice choice={props.repoChoice} repos={readableRepos(change.repos)} />
      </div>
    );
  // The screens of the Mate's designs it changes, each before and after, beside its files.
  const screensShown =
    repoAt !== undefined &&
    readout.filesKnown &&
    readout.files.length > 0 &&
    changesScreens(readout.files);
  const screensSection =
    !screensShown || repoAt === undefined ? null : (
      <ReviewSection fold={screensFold} title="Screens">
        <ReviewScreens
          appId={repoAt.appId}
          base={readout.diffBase}
          diffOf={props.diffs?.diffOf ?? DIFF_READING}
          fileAt={(path) => gitFileLink(repoAt, repoAt.sha, path)}
          files={readout.files}
          head={repoAt.sha}
          mateProjectId={detail?.change.mateProjectId}
          onOpen={props.diffs?.ask}
          repo={repoAt.repo}
        />
      </ReviewSection>
    );
  const filesSection = (
    <ReviewSection
      title="Files"
      count={
        readout.filesKnown
          ? `${String(readout.files.length)}${readout.filesCut ? "+" : ""}`
          : undefined
      }
      fold={files}
    >
      {repoChoice}
      <ReviewFiles
        cut={readout.filesCut}
        failed={props.files?.reason}
        diffOf={props.diffs?.diffOf ?? DIFF_READING}
        fileAt={repoAt === undefined ? undefined : (path) => gitFileLink(repoAt, repoAt.sha, path)}
        files={readout.filesKnown ? readout.files : undefined}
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
  // A crew's run at work in it: who works and how far, its pieces, over the change's steps.
  const crewRun = tellsCrew?.run;
  // A crew's run that ended in it is its history: its pieces open under the crew's step.
  const built = process?.crew?.built;
  const crewBuilt =
    built === undefined
      ? undefined
      : { crew: <CrewBuiltPieces built={built} onClose={props.onClose ?? NOTHING_TO_CLOSE} /> };
  const crewNote =
    crewRun === undefined ? undefined : (
      <WorkSheetNow>
        <CrewInDraftNote
          onClose={props.onClose ?? NOTHING_TO_CLOSE}
          run={crewRun}
          telling={tellingCrew}
        />
      </WorkSheetNow>
    );
  // What it includes or is built on, and its pull requests where it has several, said under its path.
  const relationNote =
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
  const note =
    crewNote === undefined ? (
      relationNote
    ) : (
      <>
        {crewNote}
        {relationNote}
      </>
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
    number: <HeadSeat number={change.number} size="sheet" />,
    onClose: props.onClose,
    onExpand: frame === "page" ? undefined : sheetWide?.toggle,
    title: look.title,
    titleId: props.titleId,
    by: askedBy(verdict.asker, sources.mate, props.viewerId),
    trail: props.trail,
    walk: props.queue,
  } satisfies WorkCardSheetProps;
  const folds = (
    <>
      <ReviewDescription
        code={repoAt}
        description={look.body}
        fold={description}
        onOpenRun={props.onOpenRun}
        reading={false}
      />
      {brief === undefined ? null : (
        // The task this change is for, in the words it was put in, as the Board's task sheet says it.
        <ReviewSection fold={briefFold} title="Brief">
          <TaskBrief surface={false} text={brief} />
        </ReviewSection>
      )}
      {screensSection}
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
      {/* Its commits and its discussion, shut, after every other fold: on its sheet, which a
      change link opens, as on its page. */}
      <ReviewCommits
        choice={repoChoice}
        at={repoAt}
        commits={props.commits ?? NO_COMMITS}
        fold={props.commitsFold ?? commits}
        now={now}
        onRetry={props.onRetryCommits}
        cut={detail.review.commitsTruncated}
      />
      {props.comments === undefined ? null : (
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
  const cardBody =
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
        asksMerge={props.asksMerge}
        facts={cardFacts}
        note={note}
        number={change.number}
        onPress={onProcessPress}
        pressing={writeDisabled}
        standingOf={standingOf}
        process={process}
        reader={reader}
        steps={(run, yours) => (
          <ProcessLine
            onPress={onProcessPress}
            process={process}
            reader={reader}
            run={run}
            under={crewBuilt}
            writing={writeDisabled}
            held={writeHeld}
            yours={yours}
          />
        )}
      />
    );
  return (
    <WorkCardSheet {...sheet} card={cardBody}>
      {folds}
    </WorkCardSheet>
  );
}

/**
 * Who asked for the change, in its sheet's title row, where it was not the reader: the face its
 * steps draw for that person, then their name; its Mate's face and name where no person asked.
 */
function askedBy(
  asker: ChangeSheetRead["asker"],
  mate: ChangeSheetSources["mate"],
  viewerId: string | undefined,
): ReactNode {
  // Their own ask is no news to the reader.
  if (asker.kind === "person" && asker.face.id === viewerId) return undefined;
  return (
    <WorkSheetAskedBy
      face={
        asker.kind === "person" ? (
          <PersonAvatar name={asker.face.name} picture={asker.face.picture} size={16} />
        ) : (
          <MateFace shape={mate.shape} size={16} state="idle" tint={mate.tint ?? "slate"} />
        )
      }
      words={asker.words}
    />
  );
}

/**
 * The steps' room while the change's record is read: the read sheet's usual two rows, what was
 * done and the reader's step with its press, at their size, so the steps land in place.
 */
function ReadingSteps({
  rows = USUAL_ROWS,
  foot,
}: {
  /** Its steps as the sheet will draw them, where the page lists the change. */
  readonly rows?: ChangeReadingShape["rows"] | undefined;
  /** Its press will stand at the sheet's foot (`SheetSeat`): its room stands there meanwhile. */
  readonly foot: boolean;
}) {
  const dock = useWorkSheetDock();
  return (
    <Loading label="The change's steps">
      {dock === null || !foot ? null : (
        <WorkSheetDocked dock={dock}>
          <Skeleton className="h-8 w-52 pointer-coarse:h-11 phone:w-full" surface="card" />
        </WorkSheetDocked>
      )}
      <div className="grid">
        {rows.map((row, index) => (
          <div
            className={cn(
              "flex items-center gap-3",
              row === "press" && dock === null && "h-8",
              index < rows.length - 1 && "pb-4",
            )}
            key={index}
          >
            <Skeleton className="size-6 shrink-0" shape="pill" surface="card" />
            {row === "press" && dock === null ? (
              <Skeleton className="h-8 w-22" surface="card" />
            ) : (
              <Skeleton className="h-3 w-36" shape="pill" surface="card" />
            )}
          </div>
        ))}
      </div>
    </Loading>
  );
}

/** The read sheet's usual two rows: what was done, and the reader's step with its press. */
const USUAL_ROWS: ChangeReadingShape["rows"] = ["line", "press"];

function ReviewPreviewProgress({
  count,
  since,
  steps,
}: NonNullable<ChangeSheetRead["words"]["previewProgress"]>) {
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
  readonly versions: ChangeSheetRead["look"]["versions"];
}) {
  const clock = useHourClock();
  return versions.length === 0 ? (
    <p>No versions yet.</p>
  ) : (
    <ol>
      {versions.map((version) => (
        <li className="flex flex-wrap items-center gap-1" key={version.number}>
          <Button
            aria-current={selectedVersion === version.number ? "true" : undefined}
            onClick={() => onSelect?.(version.number)}
            size="sm"
            variant="ghost"
          >
            Version {version.number} · accepted {versionTime(version.acceptedAt, now, clock)}
            {previewVersions.includes(version.number) ? " · on the Preview" : ""}
          </Button>
        </li>
      ))}
    </ol>
  );
}

/** A check's state as its row's glyph. */
const CHECK_GLYPH = {
  stopped: "stopped",
  unfinished: "stopped",
  queued: "waiting",
  running: "running",
  done: "done",
  failed: "failed",
} as const satisfies Record<ProcessCheckPart["state"], ProcessSubRow["glyph"]>;

/** GitHub's aggregate as its row's glyph: one that ended unfinished is stopped, not running. */
const GITHUB_GLYPH = {
  failed: "failed",
  busy: "running",
  quiet: "done",
  ended: "stopped",
} as const satisfies Record<
  NonNullable<ChangeSheetRead["githubCheck"]>["tone"],
  ProcessSubRow["glyph"]
>;

/**
 * The Checks fold's rows: the Draft's check phase by phase (`previewCheckSteps`), a failed one
 * opening on its reason, then GitHub's checks where its pull request has them.
 */
function reviewCheckRows(
  steps: ChangeSheetRead["checkSteps"],
  github: ChangeSheetRead["githubCheck"],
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
            glyph: GITHUB_GLYPH[github.tone],
            // Merged, the row says how they ended, as no glyph turns any more.
            title:
              "ended" in github
                ? `GitHub checks: ${github.words.toLowerCase()}`
                : github.required
                  ? "Required GitHub checks"
                  : "GitHub checks",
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
          {changeRepoWords(repo)}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}
