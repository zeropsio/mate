import { useHourClock } from "../../../hooks/useHourClock";
import { RECONNECT_GITHUB } from "@t3tools/client-runtime/zerops/standingTable";
import {
  changeSheetOf,
  type ChangeSheetDetail,
  type ChangeSheetLink,
  type ChangeSheetRead,
  type ChangeSheetSources,
  type ChangeSheetWrite,
} from "@t3tools/client-runtime/data/changeSheet";
import type { ReleaseEffectParts } from "@t3tools/client-runtime/zerops/changeSites";
import {
  UNREAD_CHANGE_SHEET,
  useChangeReviewRead,
  useChangeSheetKey,
  useChangeSheetRead,
  useChangeSheetSide,
  useSheetClock,
  type ChangeSheetComments,
  type ChangeSheetFiles,
  type ChangeSheetPress,
  type ChangeSheetSideAsk,
  type ChangeSheetTarget,
} from "~/zerops/useChangeSheet";
import {
  BASE_NOTE_WORDS,
  type BaseNote,
  type ConversationReader,
} from "@t3tools/client-runtime/zerops";
import type {
  ProcessCheckPart,
  ProcessPress,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import { DROP_WORK } from "@t3tools/client-runtime/zerops/work/workDrop";
import { changeSitesNow, pathStopOf } from "@t3tools/client-runtime/zerops/work/changeCard";
import { workTitleOf } from "@t3tools/client-runtime/zerops/work/workTitle";
import type { ChangeTokenFace } from "@t3tools/client-runtime/zerops/work/changeToken";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMateSettingsLocation } from "~/components/settingsNext/mates/useMateSettingsLocation";
import { useMemo, useState, type ReactNode } from "react";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { DiffStat } from "~/components/ui/diff-stat";
import { Loading } from "~/components/ui/loading";
import { Skeleton } from "~/components/ui/skeleton";
import { Text } from "~/components/ui/text";
import {
  changePressSaid,
  type ChangePressOutcome,
  type ChangePressState,
} from "@t3tools/client-runtime/zerops/work/changePress";
import { Textarea } from "~/components/ui/textarea";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";
import { PressWithSentence } from "../PressWithSentence";
import { useNowMs } from "~/zerops/useNowMs";
import { useProjectName } from "~/zerops/projectDoor";

import {
  GitBrowserLink,
  gitCodeLink,
  gitFileLink,
  type GitRepoAt,
} from "../gitBrowser/GitBrowserLink";
import { TaskBrief } from "../TaskBrief";
import { ChangeHeadMeta } from "../addresses/ChangeSiteTiles";
import { ChangeBylineMark } from "../board/ChangeBylineMark";
import { ProcessSteps, type ProcessSubRow } from "../primitives";
import { RunningClock } from "../system/RunningLine";
import { HeadSeat, WorkPath } from "../process/ChangeCard";
import { ChangeTokenView } from "../ChangeToken";
import { useChangeTokenFace } from "~/zerops/useChangeTokenFace";
import { WorkCardSheet, type WorkCardSheetProps } from "./WorkSheet";
import { CrewInDraftNote, CrewTellField } from "../../ask/CrewInDraft";
import { PullRequestLinks } from "../system/ChangeRow";
import { ReviewDescription } from "./ReviewDescription";
import { ReviewConversation } from "./ReviewConversation";
import { ReviewCommits } from "./ReviewCommits";
import { sheetFilesOpen, sheetFoldsOpen, versionTime } from "./ZeropsChangeReview.logic";
import { stepPressOpens, stepPressWrite } from "@t3tools/client-runtime/zerops/work/sheetPresses";
import { githubConnectLocation, githubSettingsOf, repoPageLocation } from "../gitMirror.logic";
import { projectRepositories } from "@t3tools/client-runtime/data/projections/project";
import { UNREAD_REPOSITORIES } from "~/zerops/projectDoor";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { changeHoldRepo } from "@t3tools/client-runtime/zerops/work/workStep";
import { useOpenReview } from "~/zerops/review";
import type { ReviewFrame } from "./ZeropsReview.logic";
import { useReviewWide } from "./WorkSheet";
import { TaskDetailHead } from "./TaskDetailHead";
import { descriptionPicture, taskDetailHead } from "./taskDetailHead.logic";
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
  readonly confirmsDrop?: true | undefined;
}

export function ZeropsChangeReview(props: ChangeReviewProps) {
  return <LinkedChangeReview key={useChangeSheetKey(props.target)} {...props} />;
}

function LinkedChangeReview({
  target,
  frame = "dialog",
  initialVersion,
  ...props
}: ChangeReviewProps) {
  const sheet = useChangeSheetRead(target, initialVersion);
  const { read, version } = sheet;
  // What the page already holds of it (its token's face) heads the sheet while its record is read.
  const face = useChangeTokenFace(target.groupId, target);
  useReviewHold(read.kind === "reading");
  if (read.kind !== "read")
    return (
      <ChangeReviewView
        {...props}
        frame={frame}
        known={{ appId: target.groupId, face }}
        reading={read.kind === "reading"}
        onReadAgain={read.kind === "reading" ? undefined : sheet.readAgain}
      />
    );

  return (
    <AdmittedChangeReview
      {...props}
      cursor={sheet.cursor}
      detail={read.detail}
      frame={frame}
      key={version ?? "latest"}
      onCursor={sheet.setCursor}
      onReadAgain={sheet.readMoved}
      onSelect={sheet.select}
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
  return (
    <ChangeReviewView
      {...props}
      builtMs={target.builtMs}
      comments={side.comments}
      commits={side.commits}
      commitsFold={commitsFold}
      conversationFold={conversationFold}
      detail={{ ...detail, change }}
      sources={side.sources}
      effectParts={side.effectParts}
      diffs={side.diffs}
      files={side.files}
      frame={frame}
      repoChoice={
        change.repos.length < 2 ? undefined : { value: side.files.shown.repo, onChange: onRepo }
      }
      mateNameOf={side.mateNameOf}
      githubSettingsOf={(each) => githubSettingsOf(githubRepos, each)}
      onAskMate={side.onAskMate}
      onFixMain={side.onFixMain}
      onAskChange={side.onAskChange}
      onSignIn={
        side.signsIn && mateSettings !== null
          ? () => {
              props.onClose?.();
              void navigate(mateSettings);
            }
          : undefined
      }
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
          reason="HQ could not read these versions."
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
  /** What the release it went live in did to Production besides its doors (`releaseEffectPartsOf`). */
  readonly effectParts?: ReleaseEffectParts | undefined;
  readonly watching?: boolean;
  readonly frame?: ReviewFrame | undefined;
  readonly trail?: ReactNode;
  readonly reading?: boolean | undefined;
  /**
   * What the page holds of the change before its record is read: its application, and its token's
   * face (number, HQ's Work title and stop). The reading sheet stands in the read one's shape.
   */
  readonly known?: { readonly appId: string; readonly face: ChangeTokenFace } | undefined;
  readonly titleId?: string | undefined;
  readonly selectedVersion?: number | undefined;
  readonly viewerId?: string | undefined;
  readonly mateNameOf?: ConversationReader["mateNameOf"] | undefined;
  /** How long its Mate's run worked to build it, where the conversation that opened it knows. */
  readonly builtMs?: number | undefined;
  /**
   * "Ask ‹Mate› to change it", and "Ask ‹Mate› to fix it" with its failed check's words: aims the
   * Mate's composer at this Draft.
   */
  readonly onAskChange?: ((press: ProcessPress, reason: string | undefined) => void) | undefined;
  /** "Ask ‹Mate› to fix it" under its Mate's main's previews that did not build. */
  readonly onFixMain?: (() => void) | undefined;
  /** Sign in, where its Mate needs the reader's sign-in before it can be asked: its agents page. */
  readonly onSignIn?: (() => void) | undefined;
  /** A repository's GitHub settings page, where the sheet holds it (Unarchive on GitHub opens it). */
  readonly githubSettingsOf?: ((repo: string) => string | null) | undefined;
  readonly now?: number | undefined;
  readonly code?: (GitRepoAt & { readonly sha: string }) | undefined;
  readonly confirmsDrop?: boolean | undefined;
  readonly operation?:
    | {
        /** Whether a press of what HQ offers can be sent now (`changePressState`). */
        readonly stateOf: (offered: boolean) => ChangePressState;
        /** What came of the reader's last press. */
        readonly outcome: ChangePressOutcome | undefined;
        readonly changing?: boolean;
        /** The press on its way to HQ. */
        readonly request?: { readonly action: Pick<WriteAction, "press"> } | undefined;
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
 * their comment. Send back stays off while it is blank; HQ refuses a note past its bound in its own
 * words under the foot. Esc cancels.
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
  /** The person's words, held by the sheet so a refused send keeps them. */
  readonly text: string;
  readonly onText: (text: string) => void;
  readonly onSend: (note: string) => void;
  readonly onCancel: () => void;
}) {
  const note = text.trim();
  const ready = !disabled && note !== "";
  const question = `What should ${mateName} change?`;
  return (
    <div className="grid min-w-0 gap-2" data-review-send-back="">
      <Textarea
        aria-label={question}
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
  // What its card's path says of its application, as its card in the conversation says it.
  const cardFacts = useMemo(
    () => ({
      number: detail?.change.number ?? 0,
      app: appName ?? detail?.change.repos[0]?.repo ?? "",
      production: detail?.change.work?.reach?.production === true,
      stage: false,
      ...(sources.appProduction === undefined ? {} : { appProduction: sources.appProduction }),
      ...(sources.mainFailed === undefined ? {} : { mainFailed: sources.mainFailed }),
      ...(sources.mainBuilding === true ? { mainBuilding: true as const } : {}),
      ...(sources.checkUsualMs === undefined ? {} : { checkUsualMs: sources.checkUsualMs }),
      ...(sources.sites === undefined ? {} : { sites: sources.sites }),
      ...(sources.productionSites === undefined
        ? {}
        : { productionSites: sources.productionSites }),
      ...(props.effectParts === undefined ? {} : { effectParts: props.effectParts }),
    }),
    [
      appName,
      detail?.change.number,
      detail?.change.repos,
      detail?.change.work?.reach?.production,
      sources.appProduction,
      sources.mainFailed,
      sources.mainBuilding,
      sources.checkUsualMs,
      sources.sites,
      sources.productionSites,
      props.effectParts,
    ],
  );
  const clock = useNowMs(props.now === undefined && detail !== undefined);
  const now = props.now ?? clock;
  const timeOf = useSheetClock();
  const navigate = useNavigate();
  const openReview = useOpenReview();
  const [confirmation, setConfirmation] = useState<OfferedWrite | null>(null);
  // Send back's note field: open once its press is pressed, closed again by Cancel or the send. It
  // holds the offer as it stood when pressed, so a send names the revision the person read, and a
  // newer offer takes a fresh press; the note outlives a refused send.
  const [sendingBack, setSendingBack] = useState<OfferedWrite | null>(null);
  const [backNote, setBackNote] = useState("");
  // Tell the crew…'s field, while a crew's run works in it: open once pressed, closed once sent.
  const [tellingCrew, setTellingCrew] = useState(false);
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
              pulse={false}
              reader={{ person: { id: props.viewerId ?? "", name: "" }, now, clock: timeOf }}
              waits={false}
            />
            <ReadingSteps />
          </>
        }
        frame={frame === "page" ? "page" : wide ? "wide" : "sheet"}
        number={<HeadSeat number={face.number} size="sheet" />}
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
  // Its writes are pressed through the one answer the card's are (`changePressState`): HQ's
  // offers are its presses, so only the record's own state holds them.
  const pressState = props.operation?.stateOf(true);
  const outcome = props.operation?.outcome;
  // A moved press says so in its own words below; an accepted one is no failure.
  const said =
    outcome === undefined || outcome.kind === "moved" ? undefined : changePressSaid(outcome);
  const failure =
    baseRefusal !== undefined
      ? { what: "HQ could not complete the request.", reason: baseRefusal }
      : outcome?.kind === "refused"
        ? { what: "HQ refused the request.", reason: outcome.reason ?? "It gave no reason." }
        : outcome?.kind === "not-sent"
          ? { what: "Not sent.", reason: outcome.reason ?? "HQ was out of reach." }
          : outcome?.kind === "unanswered"
            ? {
                what: "HQ did not confirm the request.",
                reason: outcome.reason ?? "It may or may not have arrived.",
              }
            : undefined;
  const refused = failure?.reason;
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
    writeRefused: refused !== undefined,
    moved: props.operation?.moved === true,
    merging: props.operation?.request?.action.press === "merge",
    builtMs: props.builtMs,
  });
  const {
    look,
    words: copy,
    githubCheck,
    githubRecovery,
    mateName,
    nameOf,
    hold,
    process,
  } = verdict;
  const relations = verdict.relations;
  const { basePresses, firstAccept, writes } = copy;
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
  /** The foot's one press: the first Accept, Merge, Not now, or Try again. */
  const leads = (action: WriteAction) =>
    action.press === firstAccept ||
    action.press === "merge" ||
    action.press === "not-now" ||
    action.press === "try-again";
  const reconnectTo = (repo: string | undefined) =>
    repo === undefined ? undefined : githubConnectLocation(change.appId, repo);
  const reconnect = reconnectTo(copy.reconnect);
  // A Drop asked for on opening confirms the offer it opened on, not whichever arrives later.
  if (initialConfirm && confirmation === null && offeredDrop !== undefined) {
    setConfirmation(offeredDrop);
    setInitialConfirm(false);
  }
  // Sent back, the Draft offers it no more: the note was delivered (or the Draft moved on).
  if (offeredSendBack === undefined && sendingBack === null && backNote !== "") setBackNote("");
  const drop = offeredDrop === undefined ? undefined : (confirmation ?? undefined);
  const dropConfirmation = drop === undefined ? undefined : verdict.dropConfirmation(drop);
  const readout = props.files?.readout ?? verdict.readout;
  const repoAt = props.code;
  const writeDisabled = pressState !== undefined && pressState.kind !== "ready";
  const pressLine =
    pressState?.kind === "held" ? pressState.why : said?.failed === false ? said.line : undefined;
  const selected = props.selectedVersion;
  const latest = props.onSelect === undefined ? undefined : () => props.onSelect?.(undefined);
  const onProcessPress = (press: ProcessPress) => {
    const opens = stepPressOpens(press.act, change.appId);
    if (opens !== undefined) {
      openReview(opens);
      return;
    }
    // Telling the crew writes nothing to HQ: it opens the crew's own tell field.
    if (press.act === "tell-crew") {
      setTellingCrew((open) => !open);
      return;
    }
    // The review on GitHub that asked for changes opens there, whatever a press in flight holds.
    if (press.act === "open-review") {
      if (press.url !== undefined) window.open(press.url, "_blank", "noopener,noreferrer");
      return;
    }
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
      case "sign-in":
        props.onSignIn?.();
        return;
      // The hold's Reconnect GitHub goes where the sheet's own Reconnect GitHub goes.
      case "reconnect-github":
        if (reconnect === undefined) return;
        props.onClose?.();
        void navigate(reconnect);
        return;
      // A gone repository is disconnected on its page; an archived one unarchived on GitHub.
      case "disconnect-github":
      case "unarchive-github": {
        const repo = changeHoldRepo(change);
        if (repo === undefined) return;
        const settings =
          press.act === "unarchive-github" ? (props.githubSettingsOf?.(repo) ?? null) : null;
        if (settings !== null) return void window.open(settings, "_blank", "noopener,noreferrer");
        props.onClose?.();
        void navigate(
          repoPageLocation(
            change.appId,
            repo,
            press.act === "disconnect-github" ? "disconnect" : undefined,
          ),
        );
        return;
      }
      default:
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
          {extraPresses
            .filter((action) => process === undefined || action.press !== "send-back")
            .map((action) => (
              <PressWithSentence
                disabled={writeDisabled || (action.press === "send-back" && sendingBack !== null)}
                key={
                  action.write.kind === "ask-version-merge"
                    ? `ask:${action.write.userId}`
                    : action.press
                }
                label={action.label}
                onClick={() =>
                  action.write.kind === "send-back-draft"
                    ? setSendingBack(action)
                    : pressWrite(action)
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
      {sendingBack === null || moved ? null : (
        <SendBackField
          disabled={writeDisabled}
          mateName={mateName}
          onCancel={() => {
            setSendingBack(null);
            setBackNote("");
          }}
          onSend={(note) => {
            const { write } = sendingBack;
            setSendingBack(null);
            if (write.kind === "send-back-draft")
              pressWrite({ ...sendingBack, write: { ...write, note } });
          }}
          onText={setBackNote}
          text={backNote}
        />
      )}
      {tellingCrew && tellsCrew !== undefined ? (
        <CrewTellField
          crew={tellsCrew}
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
  // The task's head: its way as a column of steps, a pill where it stands, its presses in a row.
  const head =
    line === undefined && process === undefined
      ? undefined
      : taskDetailHead({
          line,
          checks: checkRows,
          steps: verdict.steps,
          yours: verdict.step.waits,
        });
  const sitesNow = process === undefined ? cardFacts.sites : changeSitesNow(process, cardFacts);
  // The first part that opens: what it changed, else its Draft's copy beside an accepted Preview,
  // else a part it only reaches.
  const previewAddress = [
    ...(sitesNow?.changed ?? []),
    ...(sitesNow?.draft?.changed ?? []),
    ...(sitesNow?.unchanged ?? []),
  ].find((part) => part.address !== undefined)?.address;
  const builtAt = look.version?.acceptedAt ?? look.versions.at(-1)?.acceptedAt;
  // The task's head always leads with its Preview: its address where one opens, else that none
  // runs yet.
  const preview =
    head === undefined
      ? undefined
      : {
          address:
            previewAddress === undefined
              ? undefined
              : { host: previewAddress.host, url: previewAddress.url },
          picture: descriptionPicture(look.body),
          by: `Built by ${mateName}`,
          at: builtAt,
          now,
        };
  const acceptMerge = head?.acceptMerge;
  // Beside the row's Discard, the ··· holds Accept and merge; without the head, Drop stays there.
  const menu =
    head !== undefined
      ? acceptMerge === undefined
        ? []
        : [
            {
              label: acceptMerge.label,
              tip: acceptMerge.tip,
              onPress: () => onProcessPress(acceptMerge),
            },
          ]
      : offeredDrop === undefined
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
      action={
        readout.filesKnown && readout.files.length > 0 ? (
          <DiffStat
            additions={readout.files.reduce((sum, file) => sum + file.additions, 0)}
            deletions={readout.files.reduce((sum, file) => sum + file.deletions, 0)}
          />
        ) : undefined
      }
      title="Files"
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
  // A crew's run at work in it: the crew's line under its path, who works and how far, its pieces.
  const crewRun = tellsCrew?.run;
  const crewNote =
    crewRun === undefined ? undefined : (
      <CrewInDraftNote onClose={props.onClose ?? NOTHING_TO_CLOSE} run={crewRun} />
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
    meta:
      preview?.address !== undefined ? undefined : (
        <ChangeHeadMeta
          by={
            <ChangeBylineMark
              byline={verdict.byline}
              className="flex-wrap"
              face={sources.mate}
              names="always"
            />
          }
          sites={process === undefined ? cardFacts.sites : changeSitesNow(process, cardFacts)}
        />
      ),
    trail: props.trail,
    walk: props.queue,
  } satisfies WorkCardSheetProps;
  const folds = (
    // One rule between each fold, as the task's list draws its rows.
    <div className="grid min-w-0 divide-y divide-rule *:py-2 first:*:pt-0 last:*:pb-0">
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
      {wide ? null : filesSection}
      {checkCount === 0 ? null : (
        <ReviewSection
          action={
            <Badge tone={checksPassed ? "success" : "neutral"}>
              {checksPassed
                ? `${String(checkCount)}/${String(checkCount)} Passed`
                : `${String(checkRows.filter((row) => row.glyph === "done").length)}/${String(checkCount)}`}
            </Badge>
          }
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
            selected === undefined || latest === undefined ? (
              <Badge count>{look.versions.length}</Badge>
            ) : (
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
          count={
            selected === undefined || latest === undefined
              ? undefined
              : String(look.versions.length)
          }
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
    </div>
  );
  return (
    <WorkCardSheet
      {...sheet}
      card={
        head === undefined ? (
          note
        ) : (
          <>
            {note}
            <TaskDetailHead
              disabled={writeDisabled}
              head={head}
              onAskForChange={
                process === undefined || offeredSendBack === undefined
                  ? undefined
                  : () => setSendingBack(offeredSendBack)
              }
              onDiscard={offeredDrop === undefined ? undefined : () => setConfirmation(offeredDrop)}
              onPress={onProcessPress}
              preview={preview}
            />
          </>
        )
      }
    >
      {folds}
    </WorkCardSheet>
  );
}

/**
 * The steps' room while the change's record is read: the read sheet's usual two rows, what was
 * done and the reader's step with its press, at their size, so the steps land in place.
 */
function ReadingSteps() {
  return (
    <Loading className="mt-2" label="The change's steps">
      <div className="grid">
        <div className="flex items-center gap-3 pb-4">
          <Skeleton className="size-6 shrink-0" shape="pill" surface="card" />
          <Skeleton className="h-3 w-36" shape="pill" surface="card" />
        </div>
        <div className="flex h-8 items-center gap-3">
          <Skeleton className="size-6 shrink-0" shape="pill" surface="card" />
          <Skeleton className="h-8 w-22" surface="card" />
        </div>
      </div>
    </Loading>
  );
}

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
