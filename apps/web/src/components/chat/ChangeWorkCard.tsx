/**
 * A change's card in its Mate's conversation: the change card (`ChangeCard`, `changeCard`), one
 * card from its Draft to Live wherever it stands, under a chat answer and in a taken task's
 * chapter alike: `#N`, its path with Accept and Merge, the check running in it; it minimises by
 * hand and by itself once the person asks again, and stands folded to its one row in an older
 * chapter. Dropped, it stays as the ended row (`EndedChangeCard`), which opens its sheet; carried by
 * another's landing, the ended row says "Merged with #N" and opens that one's. Its moment is the one its turn's result read (`changeRow`), the one its task's head
 * stands at, with the crew that built it; a press runs where the review sheet
 * runs it: Accept and Merge through HQ (`useChangeReviewPress`), Close and Drop on the review's
 * confirmation, "Ask <Mate> to change it" as HQ's Send back, then this conversation's composer
 * aimed at the change, and Reconnect GitHub to where the sheet's own goes. A Draft
 * that carries a builder's own piece stands in the builder's conversation as the same card
 * (`piece`), named after the builder who built it, its steps in its side panel.
 */
import { useNowMs } from "~/zerops/useNowMs";
import { useOpenNextRelease } from "~/zerops/putLive";
import { changeWaitsOnYou } from "@t3tools/client-runtime/data";
import {
  mainPreviewBuilding,
  mainPreviewFailed,
} from "@t3tools/client-runtime/data/projections/mate";
import {
  changeCardLinksOf,
  mateMainPreviewOf,
  mergedMainOf,
  previewCheckUsual,
  type MateMainPreviewRead,
} from "@t3tools/client-runtime/data/projections/work";
import { changeReviewActions } from "@t3tools/client-runtime/zerops";
import { changeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import {
  MAIN_PREVIEW_WORDS,
  type MainPreviewFailure,
  type MergedMainStanding,
} from "@t3tools/client-runtime/zerops/mainPreview";
import type { ChangeCardLinks } from "@t3tools/client-runtime/zerops/changeSites";
import {
  CHANGE_CARD_WORDS,
  type ChangeCardFacts,
} from "@t3tools/client-runtime/zerops/work/changeCard";
import { changePressSaid } from "@t3tools/client-runtime/zerops/work/changePress";
import type {
  ProcessPart,
  ProcessPress,
  ProcessReader,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import {
  acceptPressed,
  mergePressed,
  type WorkCardInput,
} from "@t3tools/client-runtime/zerops/work/workCard";
import { workTitleOf } from "@t3tools/client-runtime/zerops/work/workTitle";
import { changeUrl, type HqChangePress } from "@t3tools/shared/hqChanges";
import { useNavigate } from "@tanstack/react-router";
import { Atom } from "effect/reactivity";
import { useContext, useMemo, useState } from "react";

import { useCopyToClipboard } from "../../hooks/useCopyToClipboard";
import { formatDayAwareTimestamp } from "../../timestampFormat";
import { useHqAddress } from "../../zerops/projectFlows";
import { useChangeReviewPress } from "../../zerops/changeActs";
import { InlineButton } from "../ui/button";
import { Separator } from "../ui/separator";
import { useOpenReview, useReviewShows, type ReviewTarget } from "../../zerops/review";
import { useAskMate } from "../../zerops/useAskMate";
import type { CrewCardActions, CrewOnCard } from "../ask/crewOnCard.logic";
import { CrewInDraftCard } from "../ask/CrewInDraft";
import { drawsChangeCard } from "./drawnWork";
import { pressDraft } from "./pressDraft";
import { useWorkChange } from "../../zerops/useAppWork";
import { useAccountOrgId, useProjection } from "../../zerops/accountData";
import { useZeropsSessionOptional } from "../../zerops/sessionContext";
import { changeCardId } from "../ask/askReveal";
import { SightedCard } from "../ask/SightedCard";
import {
  githubConnectLocation,
  githubSettingsOf,
  repoPageLocation,
} from "../zerops/gitMirror.logic";
import {
  projectProduction,
  projectRepositories,
} from "@t3tools/client-runtime/data/projections/project";
import type { AppProduction } from "@t3tools/client-runtime/zerops/phaseWords";
import { UNREAD_REPOSITORIES } from "~/zerops/projectDoor";
import {
  ChangeCard,
  ChangeCardActing,
  EndedChangeCard,
  type PressStanding,
} from "../zerops/process/ChangeCard";
import { useChangeReviewRead } from "~/zerops/useChangeSheet";
import { useMergedGate, useProjectName } from "../../zerops/projectDoor";
import type { ResultRow } from "./runResult.logic";
import { TimelineRowCtx, type TimelineRowSharedState } from "./timelineContext";
import { matesWaitingForSignIn } from "@t3tools/client-runtime/data/projections/mate";
import { useMainPreviewUpdate } from "~/zerops/useMainPreviewUpdate";
import { useMateSettingsLocation } from "~/components/settingsNext/mates/useMateSettingsLocation";

type ChangeOfRow = NonNullable<ResultRow["change"]>;

type ChangeTarget = Extract<ReviewTarget, { readonly kind: "change" }>;

const NOT_WAITING = Atom.make(false);
const NOT_TIMED = Atom.make<number | undefined>(undefined);
const UNTOLD_PRODUCTION = Atom.make<AppProduction | undefined>(undefined);
const MAIN_BUILT = Atom.make<MainPreviewFailure | undefined>(undefined);
const NO_LINKS = Atom.make<ChangeCardLinks | undefined>(undefined);
const NO_MAIN_MERGE = Atom.make<MergedMainStanding | undefined>(undefined);
const NO_MAIN_PREVIEW = Atom.make<MateMainPreviewRead>({
  name: "",
  standing: "reading",
  sites: undefined,
  mayUpdate: false,
});

type PressMap = Partial<
  Record<ProcessPress["act"], ReadonlyArray<Exclude<HqChangePress, "review">>>
>;

/** A change card's: its Accept is HQ's plain Accept, its Merge on a Draft HQ's Accept and merge. */
const CARD_PRESSES: PressMap = {
  "accept-draft": ["accept"],
  "accept-merge": ["accept-merge"],
  merge: ["merge"],
  "ask-mate": ["ask-mate"],
  // Ask ‹Mate› to change it: offered where HQ offers its Send back, which goes once the person's
  // aimed message is out (the aim's `onSent`), never at the press.
  "ask-to-change": ["send-back"],
  "try-again": ["try-again"],
  "update-preview": ["rebuild"],
  "update-merge": ["rebuild-merge"],
};

export interface ChangeWorkCardProps {
  readonly change: ChangeOfRow;
  /** Its Mate's project, whose composer "Ask <Mate> to change it" writes into. */
  readonly mateProjectId: string | undefined;
  /** An older chapter's: one row. */
  readonly folded: boolean;
  /**
   * The person's request asked after the answer it stands under: a chat's card minimises by itself,
   * again at each newer request.
   */
  readonly askedSince?: string | undefined;
  /**
   * The builder's own piece this Draft carries, drawn in the builder's conversation: the piece's
   * part. Its build time is its row's (`changeRow`).
   */
  readonly piece?: { readonly part: ProcessPart } | undefined;
}

const NO_SIGN_INS = Atom.make<ReturnType<typeof matesWaitingForSignIn.derive>>({});

export function ChangeWorkCard({
  change,
  mateProjectId,
  folded,
  askedSince,
  piece,
}: ChangeWorkCardProps) {
  const timeline = useContext(TimelineRowCtx) as TimelineRowSharedState | null;
  const timestampFormat = timeline?.timestampFormat ?? "locale";
  const now = useNowMs(false);
  const session = useZeropsSessionOptional();
  const { work, link } = change;
  const title = workTitleOf(link, useWorkChange(link.appId, link));
  const card = useMemo((): WorkCardInput | null => {
    const moment = work.process;
    if (moment === null) return null;
    // Its crew is the moment's: the crew whose run works in it now, none once that run ended.
    const process = piece === undefined ? moment : { ...moment, part: piece.part };
    return { title, draft: link.number, process };
  }, [link.number, piece, title, work.process]);
  // A Mate whose sign-in holds the reader is asked nothing: their press is Sign in.
  const orgId = useAccountOrgId();
  const viewer = session?.user?.id;
  const signIns = useProjection(
    matesWaitingForSignIn,
    orgId === null || viewer === undefined ? null : { orgId, viewer },
    NO_SIGN_INS,
  );
  const signsIn = mateProjectId !== undefined && signIns[mateProjectId] === true;
  const reader = useMemo<ProcessReader>(
    () => ({
      person: work.reader,
      now,
      clock: (iso) => formatDayAwareTimestamp(iso, timestampFormat),
      ...(signsIn ? { asks: false, signIn: true } : {}),
    }),
    [now, signsIn, timestampFormat, work.reader],
  );
  const openReview = useOpenReview();
  if (!drawsChangeCard(change)) return null;
  // Dropped, or carried by another's landing, it keeps its place as the ended row: the
  // conversation says once where it went, and the row opens the change its work is in.
  const { ended } = change;
  if (ended !== undefined || card === null)
    return (
      <SightedCard cardId={changeCardId({ groupId: link.appId, number: link.number })}>
        <EndedChangeCard
          number={link.number}
          onOpen={(from) =>
            // Carried, it leads where every press on its carrier goes (`pressDraft`); dropped, to its
            // own sheet.
            ended !== undefined && ended.opens !== link.number
              ? pressDraft({ appId: link.appId, number: ended.opens, openReview, from })
              : openReview(targetOf(change), { from })
          }
          stop={ended?.stop}
          title={title}
          word={ended?.word ?? change.status.word}
        />
      </SightedCard>
    );
  // Merged and live, the card folds to its chapter break (product.md, Work card).
  if (card.process.at === "live")
    return (
      <SightedCard cardId={changeCardId({ groupId: link.appId, number: link.number })}>
        <MergedLiveLine
          number={link.number}
          onOpen={() => openReview(targetOf(change))}
          onRelease={(tag, from) =>
            openReview({ kind: "release", groupId: link.appId, tag }, { from })
          }
          again={card.process.live?.again}
          tag={card.process.live?.tag}
        />
      </SightedCard>
    );
  const props = { card, change, mateProjectId, reader };
  // Its presses act through the Zerops session; outside one (a harness) they open its sheet.
  const drawn = (
    <ChatChangeCard
      {...props}
      askedSince={askedSince ?? (folded ? OLDER_CHAPTER : undefined)}
      session={session !== null}
    />
  );
  if (folded) return drawn;
  return (
    <SightedCard cardId={changeCardId({ groupId: link.appId, number: link.number })}>
      {drawn}
    </SightedCard>
  );
}

interface CardProps {
  readonly card: WorkCardInput;
  readonly change: ChangeOfRow;
  readonly mateProjectId: string | undefined;
  readonly reader: ProcessReader;
}

function targetOf(change: ChangeOfRow): ChangeTarget {
  return {
    kind: "change",
    groupId: change.link.appId,
    number: change.link.number,
    builtMs: change.work.builtMs,
  };
}

/**
 * An open change's presses, as its review sheet acts: Accept and Merge through HQ (`CARD_PRESSES`
 * maps each act to HQ's), Drop, "Ask <Mate> to change it", its live site, its release and Reconnect
 * GitHub.
 */

function useChangePresses({
  card,
  change,
  mateProjectId,
}: {
  readonly card: WorkCardInput;
  readonly change: ChangeOfRow;
  readonly mateProjectId: string | undefined;
}) {
  const { link } = change;
  const target = targetOf(change);
  const openReview = useOpenReview();
  const openNextRelease = useOpenNextRelease(link.appId);
  const askMate = useAskMate();
  const navigate = useNavigate();
  const mateSettings = useMateSettingsLocation(link.appId, mateProjectId);
  const timeline = useContext(TimelineRowCtx) as TimelineRowSharedState | null;
  const review = useChangeReviewRead(link);
  const work = useWorkChange(link.appId, link);
  const detail = review.read.kind === "read" ? review.read.detail.change : undefined;
  const actions = useMemo(() => {
    if (detail === undefined) return undefined;
    const current = work === undefined ? detail : { ...detail, work };
    return changeReviewActions(current, changeReviewLook(current, undefined));
  }, [detail, work]);
  // Its presses are drawn from the change's Work: they go once HQ's record offers them.
  const operation = useChangeReviewPress(review.read, {
    offers: actions,
    readAfresh: review.readAfresh,
  });
  const pressing = operation.pressing;
  // Its Mate's main preview's Update, where the card offers it (held at the version before it).
  const mainUpdate = useMainPreviewUpdate(mateProjectId);
  // The write HQ's record of the change offers for one of the card's HQ acts.
  const writeOf = (act: ProcessPress["act"]) => {
    const offered = CARD_PRESSES[act];
    const action = actions?.find(
      (candidate) => "write" in candidate && offered?.includes(candidate.press) === true,
    );
    return action !== undefined && "write" in action ? action : undefined;
  };
  // An HQ act's press is drawn by the one answer its press acts on (`changePressState`): free,
  // sent at once or once HQ's record offers it; held, drawn held and, pressed, says why; only one
  // waiting on another press on its way stands disabled. Never a press that opens the sheet
  // instead or does nothing.
  const standingOf = (act: ProcessPress["act"]): PressStanding => {
    if (act === "update-main") return mainUpdate.updating ? "waits" : "free";
    const presses = act === "ask-to-change" ? undefined : CARD_PRESSES[act];
    if (presses === undefined) return "free";
    const state = operation.stateOfAct(presses);
    return state.kind === "held" ? "held" : state.kind === "on-its-way" ? "waits" : "free";
  };
  // Aims the composer at the Draft: the aim says which, so the words are the person's, or the
  // failed check's request to fix it; what its send does besides (`onSent`).
  const askAbout = (failedCheck?: { readonly reason: string | undefined }, onSent?: () => void) =>
    askMate(mateProjectId, "", {
      send: false,
      threadId: timeline?.threadRef?.threadId,
      about: { kind: "change", appId: link.appId, number: link.number },
      failedCheck,
      onSent,
    });
  // Leaves the request to fix main's preview in its Mate's composer: main is no Draft to aim at.
  const fixMain = (failure: MainPreviewFailure) =>
    askMate(mateProjectId, MAIN_PREVIEW_WORDS.ask(failure), {
      send: false,
      threadId: timeline?.threadRef?.threadId,
    });
  const hold = "hold" in card.process ? card.process.hold : undefined;
  // Unarchiving happens on GitHub: its settings page, from the repository's remote, read only
  // while the card offers it.
  const unarchives = hold?.press?.act === "unarchive-github";
  const repoOrgId = useAccountOrgId();
  const { all: githubRepos } = useProjection(
    projectRepositories,
    unarchives && repoOrgId !== null ? { orgId: repoOrgId, appId: link.appId } : null,
    UNREAD_REPOSITORIES,
  );
  const onAct = (act: ProcessPress["act"]) => {
    // Its way to its users: Put it live while the application has no production, else its release.
    if (act === "open-release") return openNextRelease();
    if (act === "update-main") return mainUpdate.update();
    // HQ's Send back of the version on screen goes once the person's words are out.
    if (act === "ask-to-change") {
      const back = writeOf(act);
      return askAbout(undefined, back === undefined ? undefined : () => void operation.press(back));
    }
    const presses = CARD_PRESSES[act];
    if (presses !== undefined) return operation.act(presses);
    switch (act) {
      case "drop":
        return openReview(target, { confirmDrop: true });
      case "ask-to-fix":
        return askAbout({ reason: hold?.reason });
      case "what-changed":
        return openReview(target, { openFold: "what-changed" });
      case "reconnect-github":
        return void navigate(githubConnectLocation(link.appId, change.repository));
      case "open-review": {
        const url = hold?.also?.url ?? hold?.press?.url;
        if (url === undefined) return openReview(target);
        return void window.open(url, "_blank", "noopener,noreferrer");
      }
      case "disconnect-github":
        return void navigate(repoPageLocation(link.appId, change.repository, "disconnect"));
      case "unarchive-github": {
        const settings = githubSettingsOf(githubRepos, change.repository);
        if (settings === null)
          return void navigate(repoPageLocation(link.appId, change.repository));
        return void window.open(settings, "_blank", "noopener,noreferrer");
      }
      case "sign-in":
        return mateSettings === null ? openReview(target) : void navigate(mateSettings);
      default:
        return openReview(target);
    }
  };
  return {
    pressing,
    busy: operation.busy,
    standingOf,
    said:
      mainUpdate.trouble !== null
        ? { line: mainUpdate.trouble, failed: true }
        : operation.outcome === undefined
          ? undefined
          : changePressSaid(operation.outcome),
    // HQ offers the reader Drop.
    mayDrop: actions?.some((action) => action.press === "drop") === true,
    onAct,
    fixMain,
  };
}

/** An older chapter's chat card minimises as one asked past: no newer request names it. */
const OLDER_CHAPTER = "older-chapter";

/**
 * A chat answer's change card (`ChangeCard`): minimised by hand, and by itself at each request the
 * person sends after it (a hand's choice stands until the next one). Open, or folded with the
 * reader's press on its row, it reads the change's review and acts on it.
 */
function ChatChangeCard({
  card,
  change,
  mateProjectId,
  reader,
  askedSince,
  session,
}: CardProps & { readonly askedSince: string | undefined; readonly session: boolean }) {
  const [own, setOwn] = useState<{
    readonly minimised: boolean;
    readonly askedSince: string | undefined;
  }>();
  // While its side panel is open it keeps its size and stands on the picked ground: the panel
  // overlays the conversation and moves nothing in it.
  const picked = useReviewShows({
    kind: "change",
    groupId: change.link.appId,
    number: change.link.number,
  });
  const minimised =
    own !== undefined && own.askedSince === askedSince ? own.minimised : askedSince !== undefined;
  const onMinimised = (next: boolean) => setOwn({ minimised: next, askedSince });
  // HQ asks the reader for its next step: the stop it stands at wears their mark.
  const { appId, number } = change.link;
  const waits = useProjection(changeWaitsOnYou, { appId, number }, NOT_WAITING);
  const facts = useChangeCardFacts(change, mateProjectId);
  const drawn = (crew: CrewOnCard | undefined, crewActions: CrewCardActions | undefined) => {
    const props = {
      card,
      change,
      facts,
      mateProjectId,
      reader,
      minimised,
      onMinimised,
      waits,
      picked,
      crew,
      crewActions,
    };
    if (!session) return <SettledChatChangeCard {...props} />;
    // Folded, it reads no review of the change unless its row carries the reader's press: the
    // press it draws is always one it can send.
    return (
      <ChangeCardActing
        acting={<PressingChatChangeCard {...props} />}
        crewEnded={crew !== undefined && crew.ended !== null}
        facts={facts}
        minimised={minimised}
        picked={picked}
        process={card.process}
        reader={reader}
        settled={<SettledChatChangeCard {...props} />}
      />
    );
  };
  // A crew's run at work in it: the crew's line says who works and how far, as its feed tells it.
  const run = card.process.crew?.run;
  if (run === undefined || card.process.part !== undefined) return drawn(undefined, undefined);
  return (
    <CrewInDraftCard run={run}>
      {(live) => (live === null ? drawn(undefined, undefined) : drawn(live.crew, live.actions))}
    </CrewInDraftCard>
  );
}

/**
 * A merged and live change: one labelled rule, a chapter break. "Merged #N · Live in vX" ("Live
 * again in vX" after a roll back took it out), its version the press, which opens that release's
 * sheet: the release is where it went, and Production has its own home. Where no release that
 * brought it is known, "Merged #N · Live", pressed, the change's sheet.
 */
export function MergedLiveLine({
  number,
  tag,
  again,
  onOpen,
  onRelease,
}: {
  readonly number: number;
  /** The release that brought it live (`changeReleaseHistory`); none where none is known. */
  readonly tag: string | undefined;
  /** A roll back took it out before that release brought it back. */
  readonly again?: true | undefined;
  readonly onOpen: () => void;
  readonly onRelease: (tag: string, from: HTMLElement) => void;
}) {
  const merged = `Merged #${String(number)}`;
  return (
    <div data-merged-live={number}>
      <Separator>
        {tag === undefined ? (
          <InlineButton
            onClick={onOpen}
          >{`${merged} · ${CHANGE_CARD_WORDS.live.untagged.line}`}</InlineButton>
        ) : (
          <span>
            {`${merged} · ${(again === true ? CHANGE_CARD_WORDS.live.again : CHANGE_CARD_WORDS.live).line} `}
            <InlineButton onClick={(event) => onRelease(tag, event.currentTarget)}>
              {tag}
            </InlineButton>
          </span>
        )}
      </Separator>
    </div>
  );
}

interface ChatCardProps {
  readonly card: WorkCardInput;
  readonly change: ChangeOfRow;
  readonly facts: ChangeCardFacts;
  readonly mateProjectId: string | undefined;
  readonly reader: ProcessReader;
  readonly minimised: boolean;
  readonly onMinimised: (minimised: boolean) => void;
  readonly waits: boolean;
  readonly picked: boolean;
  /** The crew whose run works in it now, its line under the path; none once that run ended. */
  readonly crew: CrewOnCard | undefined;
  /** What its crew's line does when pressed: its pieces open their review. */
  readonly crewActions: CrewCardActions | undefined;
}

/**
 * What the change card reads beside its moment: the application's name for its phase tips, how
 * long its check usually takes there, for the bar of a running one, and its Mate's main's previews
 * that did not build.
 */
function useChangeCardFacts(
  change: ChangeOfRow,
  mateProjectId: string | undefined,
): ChangeCardFacts {
  const { link } = change;
  const app = useProjectName(link.appId) ?? change.repository;
  const production = change.work.production;
  const orgId = useAccountOrgId();
  const checkUsualMs = useProjection(
    previewCheckUsual,
    orgId === null ? null : { orgId, appId: link.appId, repo: change.repository },
    NOT_TIMED,
  );
  const appProduction = useProjection(
    projectProduction,
    orgId === null ? null : { orgId, appId: link.appId },
    UNTOLD_PRODUCTION,
  );
  const mainFailed = useProjection(mainPreviewFailed, mateProjectId ?? null, MAIN_BUILT);
  const buildingKey = useMemo(
    () =>
      orgId === null || mateProjectId === undefined
        ? null
        : { orgId, appId: link.appId, mateProjectId },
    [link.appId, mateProjectId, orgId],
  );
  const mainBuilding = useProjection(mainPreviewBuilding, buildingKey, NOT_WAITING);
  const sitesKey = useMemo(
    () =>
      orgId === null || mateProjectId === undefined
        ? null
        : { orgId, appId: link.appId, mateProjectId, number: link.number },
    [link.appId, link.number, mateProjectId, orgId],
  );
  const links = useProjection(changeCardLinksOf, sitesKey, NO_LINKS);
  // Its way to its release stands only where HQ's offer lets the reader release (`releaseWayOf`).
  const releaseGate = useMergedGate(link.appId);
  const mainMerge = useProjection(mergedMainOf, sitesKey, NO_MAIN_MERGE);
  // Held at the version before it: whether the reader may update it, read only then.
  const mainMayUpdate = useProjection(
    mateMainPreviewOf,
    mainMerge === "held" ? buildingKey : null,
    NO_MAIN_PREVIEW,
  ).mayUpdate;
  return useMemo(
    () => ({
      number: link.number,
      app,
      production,
      ...(appProduction === undefined ? {} : { appProduction }),
      ...(checkUsualMs === undefined ? {} : { checkUsualMs }),
      ...(mainFailed === undefined ? {} : { mainFailed }),
      ...(mainBuilding ? { mainBuilding: true as const } : {}),
      ...(links === undefined ? {} : { links }),
      ...(mainMerge === undefined ? {} : { mainMerge }),
      ...(mainMayUpdate ? { mainMayUpdate: true as const } : {}),
      ...(releaseGate.g === "unread" ? {} : { releaseGate }),
    }),
    [
      releaseGate,
      mainMayUpdate,
      app,
      appProduction,
      checkUsualMs,
      link.number,
      mainBuilding,
      mainFailed,
      mainMerge,
      links,
      production,
    ],
  );
}

/**
 * Its card folded with no press of the reader's, or outside a session: it reads no review of the
 * change, and a press opens its sheet.
 */
function SettledChatChangeCard({
  card,
  change,
  facts,
  reader,
  minimised,
  onMinimised,
  waits,
  picked,
  crew,
  crewActions,
}: ChatCardProps) {
  const openReview = useOpenReview();
  const target = targetOf(change);
  return (
    <ChangeCard
      crew={crew}
      crewActions={crewActions}
      facts={facts}
      minimised={minimised}
      number={change.link.number}
      onMinimised={onMinimised}
      onOpen={() => openReview(target)}
      onPress={() => openReview(target)}
      process={card.process}
      reader={reader}
      onRelated={(number) =>
        openReview({
          kind: "change",
          groupId: change.link.appId,
          number,
        })
      }
      title={card.title}
      waits={waits}
      picked={picked}
    />
  );
}

/** Its card open in a session: it acts on the change in place. */
function PressingChatChangeCard({
  card,
  change,
  facts,
  mateProjectId,
  reader,
  minimised,
  onMinimised,
  waits,
  picked,
  crew,
  crewActions,
}: ChatCardProps) {
  const { link } = change;
  const target = targetOf(change);
  const openReview = useOpenReview();
  const hqAddress = useHqAddress();
  const { copyToClipboard } = useCopyToClipboard({ target: "link" });
  const { pressing, busy, standingOf, said, mayDrop, onAct, fixMain } = useChangePresses({
    card,
    change,
    mateProjectId,
  });
  const process = useMemo(
    () => acceptPressed(mergePressed(card.process, pressing), pressing),
    [card.process, pressing],
  );
  const { mainFailed } = facts;
  return (
    <ChangeCard
      crew={crew}
      crewActions={crewActions}
      facts={facts}
      minimised={minimised}
      number={link.number}
      onDrop={mayDrop ? () => openReview(target, { confirmDrop: true }) : undefined}
      onCopyLink={() => copyToClipboard(changeUrl(hqAddress, link.appId, link.number), undefined)}
      onFixMain={mainFailed === undefined ? undefined : () => fixMain(mainFailed)}
      onMinimised={onMinimised}
      onOpen={() => openReview(target)}
      onPress={onAct}
      standingOf={standingOf}
      pressing={busy}
      process={process}
      said={said}
      reader={reader}
      onRelated={(number) =>
        openReview({
          kind: "change",
          groupId: change.link.appId,
          number,
        })
      }
      title={card.title}
      waits={waits}
      picked={picked}
    />
  );
}
