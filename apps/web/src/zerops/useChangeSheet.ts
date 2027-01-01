/**
 * A change's sheet on the web: what its surface reads beside the work door's `changeSheet`. The
 * held record of the change (`useChangeReviewRead`) and its presses (`useChangeSheetRead`), and
 * everything the sheet reads beside its record (`useChangeSheetSide`): its files, commits and
 * discussion, its Mate's conversation, the reader, the review queue and where its presses lead.
 * The sheet's surface draws what these answer and reads nothing of the account itself.
 *
 * @module zerops/useChangeSheet
 */
import {
  changePressRecord,
  changeReadOwner,
  hqChangeMetadata,
  type HqChangeMetadata,
  type ReadAfresh,
  type ReadAfreshOptions,
  UNREAD_REVIEW,
} from "@t3tools/client-runtime/data";
import {
  changeSheetOf,
  type ChangeSheetDetail,
  type ChangeSheetLink,
  type ChangeSheetRead,
} from "@t3tools/client-runtime/data/changeSheet";
import {
  reviewAsk,
  reviewDrawn,
  reviewedRepo,
} from "@t3tools/client-runtime/zerops/work/changeRepos";
import { changeCard } from "@t3tools/client-runtime/zerops/work/changeCard";
import {
  changeSheet,
  type ChangeSheetSources,
} from "@t3tools/client-runtime/data/projections/work";
import {
  changeReadoutOfCompare,
  changeReadoutOfRecord,
  changeReviewActions,
  type ReviewAction,
} from "@t3tools/client-runtime/zerops";
import { changeReviewLook, type ChangeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import { reviewPreviewOf } from "@t3tools/client-runtime/zerops/partLook";
import { changePressSaid, changePressShown } from "@t3tools/client-runtime/zerops/work/changePress";
import { repoUrl, type HqChangePress } from "@t3tools/shared/hqChanges";
import { useRouter } from "@tanstack/react-router";
import { Atom } from "effect/reactivity";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ChangeSendBack } from "~/composerDraftStore";
import { useClientSettings } from "~/hooks/useSettings";
import { buildThreadRouteParams } from "~/threadRoutes";
import { formatDayAwareTimestamp } from "~/timestampFormat";
import { useOfficialHq } from "~/zerops/accountHq";
import { useAccountDataOptional } from "~/zerops/accountData";
import { useAccountOperationsOptional } from "~/zerops/accountOperations";
import { useChangeReviewPress } from "~/zerops/changeActs";
import { reviewTargetKey, useOpenReview, useReviewQueue, type ReviewTarget } from "~/zerops/review";
import { queuedKey, reviewQueueAfterPress, reviewQueueView } from "~/zerops/reviewQueue.logic";
import { useAskMate } from "~/zerops/useAskMate";
import { useChangeDiscussion } from "~/zerops/useChangeDiscussion";
import { useGitBrowseReads } from "~/zerops/useGitBrowse";
import { useHqAppDetail } from "~/zerops/useHqAppDetail";
import { useMateConversationOffers } from "~/zerops/useMateReadOnly";
import { useHqProjectPerson } from "~/zerops/useZeropsMateOwners";
import { useMateSignIn } from "~/zerops/useMateSignIn";
import {
  mateSignInNeeded,
  mateSignInWaitsOnViewer,
} from "@t3tools/client-runtime/zerops/mateSignIn";
import { sendBackOf } from "~/zerops/sendBack";
import { useZeropsChangeCommits } from "~/zerops/useZeropsChangeCommits";
import { useZeropsChangeFileDiffs } from "~/zerops/useZeropsChangeFileDiffs";
import { useZeropsChangeRun } from "~/zerops/useZeropsChangeRun";
import { useZeropsReviewMates } from "~/zerops/useZeropsReviewMates";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";
import { useDetailDemand, useProjection } from "~/zerops/ZeropsAccountData";

/** A change's sheet, as a review opens it. */
export type ChangeSheetTarget = Extract<ReviewTarget, { readonly kind: "change" }>;
/** Its presses on their way to HQ, and what HQ said of the last. */
export type ChangeSheetPress = ReturnType<typeof useChangeReviewPress>;
/** Its files as the shown repository holds them (`useReviewFiles`). */
export type ChangeSheetFiles = ReturnType<typeof useReviewFiles>;
/** Its discussion on HQ. */
export type ChangeSheetComments = ReturnType<typeof useChangeDiscussion>;

const QUEUE_BEAT_MS = 1200;

/** What a sheet reads beside its change before the account has said: no one named, nothing delivered. */
export const UNREAD_CHANGE_SHEET: ChangeSheetSources = {
  mate: { id: "", name: "Mate", tint: "violet" },
  people: {},
  pictures: {},
  delivery: undefined,
  nextRelease: undefined,
  releasesLanded: [],
  atWork: null,
  links: undefined,
  copyAt: undefined,
  pausedRepos: [],
  related: [],
};
const UNREAD_SHEET = Atom.make<ChangeSheetSources>(UNREAD_CHANGE_SHEET);

/** What a change's sheet stands in with while its record is read: its steps' rows, what opens it and its foot. */
export interface ChangeReadingShape {
  /** Each step's row: a line, or the reader's step with its press. */
  readonly rows: ReadonlyArray<"line" | "press">;
  /** It runs somewhere: its Open stands at the foot, or with none under its path. */
  readonly opens: boolean;
  /** Its card's press stands at its foot. */
  readonly foot: boolean;
  /** Who asked for it, beside its title, and its Mate (`AskedBy`). */
  readonly asker: ChangeSheetRead["asker"];
  readonly mate: ChangeSheetSources["mate"];
}

/**
 * The shape a change's sheet will have, from what the page already holds of it: the change as its
 * application's detail lists it and what its card reads beside it, through the sheet's own verdict
 * (`changeSheetOf`) and card (`changeCard`) with its review unread. None while the change is not
 * listed: the sheet stands in as it always has.
 */
export function useChangeReadingShape(target: ChangeSheetTarget): ChangeReadingShape | undefined {
  const listed = useHqAppDetail(target.groupId).changes?.find(
    ({ number }) => number === target.number,
  );
  const orgId = useAccountDataOptional()?.orgId;
  const session = useZeropsSessionOptional();
  const viewer = session?.activeOrganization ?? undefined;
  const viewerId = session?.user?.id;
  const mateProjectId = listed?.mateProjectId;
  const key = useMemo(
    () =>
      orgId == null || mateProjectId === undefined
        ? null
        : { orgId, appId: target.groupId, mateProjectId, number: target.number, viewer },
    [mateProjectId, orgId, target.groupId, target.number, viewer],
  );
  const sources = useProjection(changeSheet, key, UNREAD_SHEET);
  const clock = useSheetClock();
  return useMemo(() => {
    if (listed === undefined) return undefined;
    const verdict = changeSheetOf({ change: listed, review: UNREAD_REVIEW }, sources, {
      selectedVersion: undefined,
      viewerId,
      now: Date.now(),
      clock,
      watching: undefined,
      asksMate: false,
      asksChange: false,
      canViewBase: false,
      moved: false,
      merging: false,
      builtMs: undefined,
    });
    if (verdict.process === undefined) return undefined;
    const { links, press } = changeCard(verdict.process, verdict.reader, { links: sources.links });
    return {
      // On its own page the reader's step draws its presses in its row (`LineStep`); another's
      // stands as a line, as the reader's does over a foot.
      rows: verdict.steps.map((item) => (item.kind === "person" ? "press" : "line")),
      opens: links !== undefined && links.parts.length > 0,
      foot: press !== undefined && verdict.process.crew?.run === undefined,
      asker: verdict.asker,
      mate: sources.mate,
    };
  }, [clock, listed, sources, viewerId]);
}

/** The sheet's identity: a new organization or change opens a new sheet. */
export function useChangeSheetKey(target: ChangeSheetTarget): string {
  const account = useAccountDataOptional();
  return JSON.stringify([account?.orgId, reviewTargetKey(target)]);
}

/** The reader's clock as their settings say times. */
export function useSheetClock(): (iso: string) => string {
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  return useCallback(
    (iso: string) => formatDayAwareTimestamp(iso, timestampFormat),
    [timestampFormat],
  );
}

/**
 * A sheet's held record of its change at the version and repository the reader chose, and its
 * presses: a chosen version reads that version, a press in flight keeps it.
 */
export function useChangeSheetRead(target: ChangeSheetTarget, initialVersion: number | undefined) {
  const [version, setVersion] = useState(initialVersion);
  const [cursor, setCursor] = useState<string | undefined>();
  // The repository its files and history are read in, where it touches several.
  const [repo, setRepo] = useState<string>();
  const link = { appId: target.groupId, number: target.number };
  const review = useChangeReviewRead(link, version, undefined, repo);
  const { read, readAgain, openChanges } = review;
  const operation = useChangeReviewPress(link, read);
  const reread = operation.reread;
  const select = (next: number | undefined) => {
    if (operation.changing) return;
    setVersion(next);
    setCursor(undefined);
  };
  return {
    read,
    readAgain,
    /** Reads the change again once a press moved it under the reader. */
    readMoved:
      reread === undefined
        ? undefined
        : () => {
            reread();
            readAgain();
          },
    openChanges,
    operation,
    version,
    select,
    cursor,
    setCursor,
    /** The one read: the reader's choice, else the one its review opens in, none for its first. */
    repo: review.repo,
    setRepo,
  };
}

/** What `useChangeSheetSide` reads a read sheet with. */
export interface ChangeSheetSideAsk {
  readonly target: ChangeSheetTarget;
  readonly detail: ChangeSheetDetail;
  /** It is a dialog over the page: its queue walks, a base opens in another dialog. */
  readonly dialog: boolean;
  readonly version: number | undefined;
  readonly repo: string | undefined;
  readonly openChanges: ReturnType<typeof useChangeReviewRead>["openChanges"];
  readonly operation: ChangeSheetPress;
  /** Its commits fold is open: the commits HQ did not record are read. */
  readonly commitsOpen: boolean;
  readonly onClose: (() => void) | undefined;
  readonly onCursor: (cursor: string | undefined) => void;
}

/**
 * Everything a read sheet draws beside its record: its files and their diffs, its commits, its
 * discussion, the work door's `changeSheet`, its Mates' names, the reader and whether they only
 * watch its Mate, the review queue and where each press leads.
 */
export function useChangeSheetSide({
  target,
  detail,
  dialog,
  version,
  repo: askedRepo,
  openChanges,
  operation,
  commitsOpen,
  onClose,
  onCursor,
}: ChangeSheetSideAsk) {
  const { review, change } = detail;
  const look = changeReviewLook(change, version, false);
  const files = useReviewFiles(detail, look, askedRepo);
  const { shown } = files;
  const link = { appId: change.appId, number: change.number };
  const router = useRouter();
  const openReview = useOpenReview();
  const askMate = useAskMate({ onNavigate: onClose });
  const hqAddress = useOfficialHq()?.address;
  const session = useZeropsSessionOptional();
  const orgId = useAccountDataOptional()?.orgId;
  const operations = useAccountOperationsOptional();
  const person = useHqProjectPerson(change.mateProjectId);
  const signIn = useMateSignIn(change.mateProjectId);
  const conversation = useMateConversationOffers(null, person?.entry);
  const watching = conversation.read && !conversation.write;
  const viewer = session?.activeOrganization ?? undefined;
  const mates = useZeropsReviewMates(change.appId);
  const sheetKey = useMemo(
    () =>
      orgId == null
        ? null
        : {
            orgId,
            appId: change.appId,
            mateProjectId: change.mateProjectId,
            number: change.number,
            viewer,
          },
    [change.appId, change.mateProjectId, change.number, orgId, viewer],
  );
  // What its sheet reads beside its record, as its card in the conversation reads it.
  const sources = useProjection(changeSheet, sheetKey, UNREAD_SHEET);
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
    commitsOpen && review.commits === null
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
  const run = useZeropsChangeRun(look.draft ? change : null);
  const runRef = run.threadRef;
  const reviewQueue = useReviewQueue();
  const queue = dialog ? reviewQueue : null;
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
    (acknowledged.variant === "code"
      ? change.acceptedVersion?.number === acknowledged.version
      : change.repos.some(({ landedHead }) => landedHead === acknowledged.head))
      ? "merged"
      : acknowledged?.kind === "ask-version-merge" &&
          acknowledged.userIds.some((asked) =>
            change.mergeAsks?.some(
              ({ userId, declinedAt }) => userId === asked && declinedAt === undefined,
            ),
          )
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

  // The change's repositories' addresses: its branch is one name in each of them.
  const repositoryUrls = (appId: string) =>
    hqAddress === undefined
      ? undefined
      : change.repos.map(({ repo }) => repoUrl(hqAddress, appId, repo));
  // Asks the Mate about a change in the conversation of its branch, aimed at it off main.
  const askAbout = (
    mateProjectId: string,
    prompt: string,
    subject: { readonly appId: string; readonly number: number },
    options: {
      readonly branch: string | undefined;
      readonly send: boolean;
      /** Unsent: the change HQ sends back once the aimed message is out. */
      readonly sendsBack?: ChangeSendBack | undefined;
    },
  ) =>
    askMate(mateProjectId, prompt, {
      branch: options.branch,
      repositoryUrls: repositoryUrls(subject.appId),
      about:
        options.branch === "main"
          ? undefined
          : {
              kind: "change",
              appId: subject.appId,
              number: subject.number,
              ...(shown.head === null ? {} : { head: shown.head }),
            },
      send: options.send,
      sendsBack: options.sendsBack,
    });
  // A Mate that needs a sign-in is asked nothing; where its sign-in waits on the reader, its one
  // press is Sign in, on its agents page.
  const own = conversation.write && person?.mine === true && change.mateGone !== true;
  const asks = own && !mateSignInNeeded(signIn);

  return {
    change,
    link,
    files,
    sources,
    comments,
    commits: shownCommits,
    retryCommits: commits.retry,
    diffs,
    code: ref === undefined ? undefined : { appId: change.appId, repo: shown.repo, sha: ref },
    previewVersions: reviewPreviewOf({ ...change, copyAt: sources.copyAt }),
    viewerId: session?.user?.id,
    watching,
    mateNameOf: (id: string) => mates.get(id)?.name,
    queue: queueLine,
    onAskMate:
      asks && operations !== null && orgId != null
        ? (
            mateProjectId: string,
            prompt: string,
            subject: ChangeSheetLink,
            branch = change.branch,
          ) =>
            operations.sendBaseRepair(orgId, () =>
              askAbout(mateProjectId, prompt, subject, { branch, send: true }),
            )
        : undefined,
    onAskChange: asks
      ? (ask = "", back?: ReviewAction) =>
          askAbout(change.mateProjectId, ask, change, {
            branch: change.branch,
            send: false,
            sendsBack: sendBackOf(back, orgId),
          })
      : undefined,
    // Its Mate's conversation of the change, where a repair it is on goes on: opened, nothing written.
    onOpenConversation: asks
      ? () =>
          askMate(change.mateProjectId, "", {
            branch: change.branch,
            repositoryUrls: repositoryUrls(change.appId),
            send: false,
          })
      : undefined,
    /** Its Mate needs the reader's sign-in before it can be asked: the sheet offers Sign in. */
    signsIn: own && mateSignInWaitsOnViewer(signIn),
    onViewBase: (base: ChangeSheetLink, from: HTMLElement) => {
      if (dialog) {
        openReview({ kind: "change", groupId: base.appId, number: base.number }, { from });
        return;
      }
      void router.navigate({
        to: "/change/$groupId/$number",
        params: { groupId: base.appId, number: String(base.number) },
      });
    },
    onOpenRun:
      runRef === undefined
        ? undefined
        : () => {
            onClose?.();
            void router.navigate({
              to: "/$environmentId/$threadId",
              params: buildThreadRouteParams(runRef),
            });
          },
    onOlderVersions:
      change.versionsNext === undefined ? undefined : () => onCursor(change.versionsNext),
  };
}

const UNREAD_CHANGE = Atom.make<HqChangeMetadata>({ kind: "reading" });

/**
 * The held metadata read follows the change while the sheet is open: its review of `chosen`, else of
 * the repository it opened in (`reviewedRepo`), by the application's detail where that lists the
 * change, else by the record read. While a move to another repository is read or unanswered, the review
 * drawn stays with its own repository, so what a person writes over it stays too.
 */
export function useChangeReviewRead(
  link: ChangeSheetLink,
  version?: number,
  versionsAfter?: string,
  chosen?: string,
) {
  const account = useAccountDataOptional();
  const app = useHqAppDetail(link.appId);
  const listed = app.changes?.find(({ number }) => number === link.number);
  // The review whichever repository it is read in: what is drawn while another one is read.
  const reviewKey = changeReadOwner({
    link,
    ...(version === undefined ? {} : { snapshot: { version } }),
    ...(versionsAfter === undefined ? {} : { versionsAfter }),
  });
  const [drawn, setDrawn] = useState<{
    readonly reviewKey: string;
    readonly repo: string | undefined;
    readonly read: HqChangeMetadata;
  }>();
  const kept = drawn?.reviewKey === reviewKey ? drawn : undefined;
  const linkKey = changeReadOwner({ link });
  const [opened, setOpened] = useState<{ readonly linkKey: string; readonly repo: string }>();
  const openedIn = opened?.linkKey === linkKey ? opened.repo : undefined;
  const touched =
    listed?.repos ?? (kept?.read.kind === "read" ? kept.read.detail.change.repos : []);
  const reviewed = reviewedRepo(touched, openedIn);
  if (reviewed !== undefined && reviewed !== openedIn) setOpened({ linkKey, repo: reviewed });
  const asked = chosen ?? reviewAsk(touched, reviewed);
  const snapshot = {
    ...(asked === undefined ? {} : { repo: asked }),
    ...(version === undefined ? {} : { version }),
  };
  const owner = changeReadOwner({
    link,
    ...(Object.keys(snapshot).length === 0 ? {} : { snapshot }),
    ...(versionsAfter === undefined ? {} : { versionsAfter }),
  });
  useDetailDemand("hqChangeMetadata", undefined, owner);
  const answered = useProjection(
    hqChangeMetadata,
    account?.orgId == null ? null : { orgId: account.orgId, owner },
    UNREAD_CHANGE,
  );
  if (answered.kind === "read" && (kept?.read !== answered || kept.repo !== asked))
    setDrawn({ reviewKey, repo: asked, read: answered });
  const { read, repo } = useMemo(
    () => reviewDrawn({ read: answered, repo: asked }, kept),
    [answered, asked, kept],
  );
  const retryDetail = account?.retryDetail;
  const readAgain = useCallback(
    () => retryDetail?.({ family: "hqChangeMetadata", ownerId: owner }),
    [owner, retryDetail],
  );
  // A read of the record begun now, which a press made on a lagging record waits for.
  const readAfreshOf = account?.readAfresh;
  const readAfresh = useCallback(
    (options: ReadAfreshOptions) =>
      readAfreshOf?.({ family: "hqChangeMetadata", ownerId: owner }, options) ??
      Promise.resolve<ReadAfresh>("unanswered"),
    [owner, readAfreshOf],
  );
  // What a press acts on: the change as the application's detail lists it, its review read or not.
  // Never a review kept drawn through a move: its revision may be from before. A chosen version acts
  // on its own answer.
  const pressRead = useMemo(
    () => (version === undefined ? changePressRecord(answered, listed) : answered),
    [answered, listed, version],
  );
  return {
    read,
    /** The repository the read names; none reads the change's first. */
    repo,
    pressRead,
    readAgain,
    readAfresh,
    openChanges: app.openChanges,
    changes: app.changes,
    releases: app.releases,
    repos: app.repos,
  };
}

/**
 * Files that HQ hasn't recorded can be compared at the displayed ref when asked, in the repository
 * the review reads (`shown`): the one asked for, else the change's first, with its head in the view
 * shown and the Accepted version's frozen refs there.
 */
export function useReviewFiles(
  detail: ChangeSheetDetail,
  look: ChangeReviewLook,
  askedRepo: string | undefined,
) {
  const { repos } = detail.change;
  const repo = repos.find((entry) => entry.repo === askedRepo)?.repo ?? repos.at(0)?.repo ?? "";
  const version = look.version?.repos.find((entry) => entry.repo === repo);
  const head = look.heads[repo] ?? null;
  const shown = { repo, head, version, ref: version?.headRef ?? head };
  const { ref } = shown;
  const [askedRef, setAskedRef] = useState<string>();
  const waiting = detail.review.files === null;
  const asked = waiting && ref !== null && askedRef === ref;
  const { views, again } = useGitBrowseReads(
    asked
      ? [
          {
            appId: detail.change.appId,
            repo: shown.repo,
            read: "compare",
            params: { base: shown.version?.main ?? "main", head: ref },
          },
        ]
      : [],
    true,
  );
  const compared = views[0];
  const recorded = changeReadoutOfRecord(detail.change, detail.review);
  return {
    shown,
    readout:
      compared?.state === "known" ? changeReadoutOfCompare(recorded, compared.answer) : recorded,
    show: waiting && ref !== null && !asked ? () => setAskedRef(ref) : undefined,
    loading: asked && (compared === undefined || compared.state === "unread"),
    reason:
      compared?.state === "failed" || compared?.state === "refused" ? compared.words : undefined,
    retry: again,
  };
}

/**
 * A change's press where a surface offers it without drawing the change (a Needs you row), drawn
 * from the change's Work: pressed through the change's one press (`useChangeReviewPress`), so it
 * holds while any press of the change is on its way, wherever it was pressed, goes once HQ's
 * record of the change offers it, and says why where it cannot.
 */
export function useChangeAskPress(
  link: { readonly appId: string; readonly number: number },
  press: HqChangePress,
): {
  /** Whether its row draws it: until the change is read, and while HQ offers it. */
  readonly visible: boolean;
  /** A press of the change is on its way, wherever it was pressed. */
  readonly pending: boolean;
  /** Why it cannot be sent now: HQ's link, no longer offered, or HQ's reason; pressed, it says so. */
  readonly held: string | undefined;
  /** What came of the last press here, until the next one. */
  readonly said:
    | (ReturnType<typeof changePressSaid> & { readonly onAskAgain?: (() => void) | undefined })
    | undefined;
  readonly press: () => void;
} {
  const { pressRead: read, readAfresh } = useChangeReviewRead(link);
  const orgId = useAccountDataOptional()?.orgId;
  const session = useZeropsSessionOptional();
  const viewer = session?.activeOrganization ?? undefined;
  const reader = session?.user?.id ?? "";
  const change = read.kind === "read" ? read.detail.change : undefined;
  const key = useMemo(
    () =>
      orgId == null || !change
        ? null
        : {
            orgId,
            appId: change.appId,
            number: change.number,
            mateProjectId: change.mateProjectId,
            viewer,
          },
    [orgId, change, viewer],
  );
  const sources = useProjection(changeSheet, key, UNREAD_SHEET);
  const clock = useSheetClock();
  const offers = useMemo(() => {
    if (!change) return undefined;
    return changeReviewActions(change, changeReviewLook(change, undefined), {
      reader,
      mate: sources.mate.name,
      person: (id) => sources.people[id],
      time: clock,
      now: Date.now(),
      atWork: sources.atWork,
      crewActive: sources.crew?.run !== undefined,
    });
  }, [change, sources, reader, clock]);
  const operation = useChangeReviewPress(link, read, { offers, readAfresh, ask: true });
  const presses = useMemo(() => (press === "review" ? [] : [press]), [press]);
  const state = operation.stateOfAct(presses);
  return {
    visible: changePressShown(offers, press),
    pending: state.kind === "on-its-way",
    held: state.kind === "held" ? state.why : undefined,
    said:
      operation.outcome === undefined
        ? undefined
        : { ...changePressSaid(operation.outcome), onAskAgain: operation.askHqAgain },
    press: () => operation.act(presses),
  };
}
