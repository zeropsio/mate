/**
 * A change's card in its Mate's conversation: the change card (`ChangeCard`, `changeCard`), one
 * card from its Draft to Live wherever it stands, under a chat answer and in a taken task's
 * chapter alike: `#N`, its path with Accept and Merge, the check running in it; it minimises by
 * hand and by itself once the person asks again, and stands folded to its one row in an older
 * chapter. Its moment is the one its turn's result read (`changeRow`), the one its task's head
 * stands at, with the crew that built it; a press runs where the review sheet
 * runs it: Accept and Merge through HQ (`useChangeReviewPress`), Stop as the Preview build's stop,
 * Close and Drop on the review's confirmation, "Ask <Mate> to change it" written into this
 * conversation's composer, unsent, and Reconnect GitHub to where the sheet's own goes. A Draft
 * that carries a builder's own piece stands in the builder's conversation as the same card
 * (`piece`), named after the builder who built it, its steps in its side panel.
 */
import { useAtomValue } from "@effect/atom-react";
import { changeWaitsOnYou, shownHqNavigationAtom } from "@t3tools/client-runtime/data";
import { mainPreviewFailed } from "@t3tools/client-runtime/data/projections/mate";
import { previewCheckUsual } from "@t3tools/client-runtime/data/projections/work";
import { changeReviewActions, reviewAddresses } from "@t3tools/client-runtime/zerops";
import { changeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import {
  MAIN_PREVIEW_WORDS,
  type MainPreviewFailure,
} from "@t3tools/client-runtime/zerops/mainPreview";
import type { ChangeCardFacts } from "@t3tools/client-runtime/zerops/work/changeCard";
import type {
  ProcessPart,
  ProcessPress,
  ProcessReader,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import { stepPressOpens } from "@t3tools/client-runtime/zerops/work/sheetPresses";
import { mergePressed, type WorkCardInput } from "@t3tools/client-runtime/zerops/work/workCard";
import { workTitleOf } from "@t3tools/client-runtime/zerops/work/workTitle";
import { changeUrl, type HqChangePress } from "@t3tools/shared/hqChanges";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";
import { useNavigate } from "@tanstack/react-router";
import { Atom } from "effect/reactivity";
import { use, useContext, useEffect, useMemo, useRef, useState } from "react";

import { JumpToLatestContext } from "./jumpToLatest";
import { useCopyToClipboard } from "../../hooks/useCopyToClipboard";
import { formatDayAwareTimestamp } from "../../timestampFormat";
import { useHqAddress } from "../../zerops/projectFlows";
import { useChangeReviewPress } from "../../zerops/changeActs";
import { openSiteInPanel } from "../../zerops/openInMatePanel";
import { useOpenReview, useReviewShowsChange, type ReviewTarget } from "../../zerops/review";
import { useAskMate } from "../../zerops/useAskMate";
import { useCrewOfDraft } from "../../zerops/crew/useCrew";
import { useWorkChange } from "../../zerops/useAppWork";
import { useAccountOrgId, useProjection } from "../../zerops/accountData";
import { useStopPreviewBuild } from "../../zerops/useStopPreviewBuild";
import { useZeropsSessionOptional } from "../../zerops/sessionContext";
import { changeCardId } from "../ask/askReveal";
import { SightedCard } from "../ask/SightedCard";
import { githubConnectLocation } from "../zerops/gitMirror.logic";
import { ChangeCard } from "../zerops/process/ChangeCard";
import { useChangeReviewRead } from "~/zerops/useChangeSheet";
import { useProjectName } from "../../zerops/projectDoor";
import { useApplicationAddresses } from "../zerops/system/useApplicationAddresses";
import { useApplicationPlaces } from "~/components/zerops/system/useApplicationPlaces";
import type { ResultRow } from "./runResult.logic";
import { TimelineRowCtx, type TimelineRowSharedState } from "./timelineContext";
import { QuietDraftNote } from "./QuietDraftNote";

type ChangeOfRow = NonNullable<ResultRow["change"]>;

type ChangeTarget = Extract<ReviewTarget, { readonly kind: "change" }>;

const NOT_WAITING = Atom.make(false);
const NOT_TIMED = Atom.make<number | undefined>(undefined);
const MAIN_BUILT = Atom.make<MainPreviewFailure | undefined>(undefined);

type PressMap = Partial<Record<ProcessPress["act"], ReadonlyArray<HqChangePress>>>;

/** A change card's: its Accept is HQ's plain Accept, its Merge on a Draft HQ's Accept and merge. */
const CARD_PRESSES: PressMap = {
  "accept-draft": ["accept"],
  "accept-merge": ["accept-merge"],
  merge: ["merge"],
  "ask-mate": ["ask-mate"],
  "try-again": ["try-again"],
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

export function ChangeWorkCard({
  change,
  mateProjectId,
  folded,
  askedSince,
  piece,
}: ChangeWorkCardProps) {
  const timeline = useContext(TimelineRowCtx) as TimelineRowSharedState | null;
  const timestampFormat = timeline?.timestampFormat ?? "locale";
  const [now] = useState(() => Date.now());
  const session = useZeropsSessionOptional();
  const { work, link } = change;
  // A Draft its Mate's crew worked in names the crew on its Built row.
  const crew = useCrewOfDraft(timeline?.threadRef?.environmentId ?? null, link);
  const title = workTitleOf(link, useWorkChange(link.appId, link));
  const card = useMemo((): WorkCardInput | null => {
    const moment = work.process;
    if (moment === null) return null;
    const process = {
      ...moment,
      ...(crew === undefined ? {} : { crew }),
      ...(piece === undefined ? {} : { part: piece.part }),
    };
    return { title, draft: link.number, process };
  }, [crew, link.number, piece, title, work.process]);
  const reader = useMemo<ProcessReader>(
    () => ({
      person: work.reader,
      now,
      clock: (iso) => formatDayAwareTimestamp(iso, timestampFormat),
    }),
    [now, timestampFormat, work.reader],
  );
  // A Draft another holds draws no card of its own: its holder's says it includes it.
  if (card === null || (card.process.at === "draft" && card.process.heldBy !== undefined))
    return null;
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
 * maps each act to HQ's), Stop, Drop, "Ask <Mate> to change it", its sites and Reconnect GitHub.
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
  const askMate = useAskMate();
  const navigate = useNavigate();
  const stop = useStopPreviewBuild();
  const timeline = useContext(TimelineRowCtx) as TimelineRowSharedState | null;
  const review = useChangeReviewRead(link);
  const work = useWorkChange(link.appId, link);
  const operation = useChangeReviewPress(review.read);
  const pressing = operation.request?.action.press;
  const places = useApplicationPlaces(link.appId);
  const { addresses } = useApplicationAddresses(link.appId, places);
  const detail = review.read.kind === "read" ? review.read.detail.change : undefined;
  const reviewed = useMemo(() => {
    if (detail === undefined) return undefined;
    const current = work === undefined ? detail : { ...detail, work };
    const look = changeReviewLook(current, undefined);
    return {
      actions: changeReviewActions(current, look),
      sites: reviewAddresses(addresses, current, look),
    };
  }, [addresses, detail, work]);
  const conversation = timeline?.threadRef;
  const draft = reviewed?.sites.draft;
  const live = reviewed?.sites.live;
  const openSite = (site: { readonly url: string } | undefined) =>
    conversation == null || site === undefined
      ? undefined
      : () => openSiteInPanel(conversation, site.url);
  const openDraftSite = openSite(draft);
  const write = (offered: ReadonlyArray<HqChangePress>) => {
    const action = reviewed?.actions.find(
      (candidate) => offered.includes(candidate.press as HqChangePress) && "write" in candidate,
    );
    if (action === undefined || !("write" in action) || operation.blocked) {
      openReview(target);
      return;
    }
    void operation.press(action);
  };
  // The live site opens beside the chat as its Draft's does; its review while it is not known.
  const openLiveSite = openSite(live);
  // Aims the composer at the Draft: the aim says which, so the words are the person's, or the
  // failed check's request to fix it.
  const askAbout = (failedCheck?: { readonly reason: string | undefined }) =>
    askMate(mateProjectId, "", {
      send: false,
      threadId: timeline?.threadRef?.threadId,
      about: { kind: "change", number: link.number },
      failedCheck,
    });
  // Leaves the request to fix main's preview in its Mate's composer: main is no Draft to aim at.
  const fixMain = (failure: MainPreviewFailure) =>
    askMate(mateProjectId, MAIN_PREVIEW_WORDS.ask(failure), {
      send: false,
      threadId: timeline?.threadRef?.threadId,
    });
  const hold = "hold" in card.process ? card.process.hold : undefined;
  const pin = change.status.stop;
  const onAct = (act: ProcessPress["act"]) => {
    const opens = stepPressOpens(act, link.appId);
    if (opens !== undefined) return openReview(opens);
    const offered = CARD_PRESSES[act];
    if (offered !== undefined) return write(offered);
    switch (act) {
      case "stop-check":
        if (stop === undefined || pin === undefined) return openReview(target);
        return void stop(link, pin);
      case "drop":
        return openReview(target, { confirmDrop: true });
      case "ask-to-change":
        return askAbout();
      case "ask-to-fix":
        return askAbout({ reason: hold?.reason });
      case "open-draft-site":
        return openDraftSite?.();
      case "open-site":
        return openLiveSite === undefined ? openReview(target) : openLiveSite();
      case "what-changed":
        return openReview(target, { openFold: "what-changed" });
      case "reconnect-github":
        return void navigate(githubConnectLocation(link.appId, change.repository));
      default:
        return openReview(target);
    }
  };
  // One-draft's Release: HQ's Accept and merge with the wish to put it live.
  const release = () => {
    const action = reviewed?.actions.find(
      (candidate) => candidate.press === "accept-merge" && "write" in candidate,
    );
    if (action === undefined || !("write" in action) || operation.blocked) {
      openReview(target);
      return;
    }
    void operation.press({ ...action, write: { ...action.write, wish: "live" } } as typeof action);
  };
  return {
    pressing,
    release,
    // HQ offers the reader Drop.
    mayDrop: reviewed?.actions.some((action) => action.press === "drop") === true,
    onAct,
    fixMain,
    canStop: stop !== undefined && pin !== undefined,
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
  // While its side panel is open it stays open where it stands, on the picked ground.
  const picked = useReviewShowsChange({ groupId: change.link.appId, number: change.link.number });
  const minimised =
    !picked &&
    (own !== undefined && own.askedSince === askedSince ? own.minimised : askedSince !== undefined);
  const onMinimised = (next: boolean) => setOwn({ minimised: next, askedSince });
  // HQ asks the reader for its next step: the stop it stands at wears their mark.
  const { appId, number } = change.link;
  const waits = useProjection(changeWaitsOnYou, { appId, number }, NOT_WAITING);
  const props = { card, change, mateProjectId, reader, minimised, onMinimised, waits, picked };
  const quiet = useQuietDraft(card, change, reader);
  if (quiet) return <QuietChatChangeCard {...props} session={session} />;
  // Folded, it reads no review of the change unless its row carries the reader's press.
  return !session || (minimised && !waits) ? (
    <SettledChatChangeCard {...props} />
  ) : (
    <PressingChatChangeCard {...props} />
  );
}

interface ChatCardProps {
  readonly card: WorkCardInput;
  readonly change: ChangeOfRow;
  readonly mateProjectId: string | undefined;
  readonly reader: ProcessReader;
  readonly minimised: boolean;
  readonly onMinimised: (minimised: boolean) => void;
  readonly waits: boolean;
  readonly picked: boolean;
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
  const mainFailed = useProjection(mainPreviewFailed, mateProjectId ?? null, MAIN_BUILT);
  return useMemo(
    () => ({
      number: link.number,
      app,
      production,
      ...(checkUsualMs === undefined ? {} : { checkUsualMs }),
      ...(mainFailed === undefined ? {} : { mainFailed }),
    }),
    [app, checkUsualMs, link.number, mainFailed, production],
  );
}

/**
 * Its card folded with no press of the reader's, or outside a session: it reads no review of the
 * change, and a press opens its sheet.
 */
function SettledChatChangeCard({
  card,
  change,
  mateProjectId,
  reader,
  minimised,
  onMinimised,
  waits,
  picked,
}: ChatCardProps) {
  const openReview = useOpenReview();
  const target = targetOf(change);
  const facts = useChangeCardFacts(change, mateProjectId);
  const jumpToLatest = use(JumpToLatestContext) ?? undefined;
  return (
    <ChangeCard
      facts={facts}
      minimised={minimised}
      number={change.link.number}
      onLatest={jumpToLatest}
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
  mateProjectId,
  reader,
  minimised,
  onMinimised,
  waits,
  picked,
}: ChatCardProps) {
  const { link } = change;
  const target = targetOf(change);
  const openReview = useOpenReview();
  const hqAddress = useHqAddress();
  const { copyToClipboard } = useCopyToClipboard({ target: "link" });
  const { pressing, mayDrop, onAct, fixMain, canStop } = useChangePresses({
    card,
    change,
    mateProjectId,
  });
  const process = useMemo(() => mergePressed(card.process, pressing), [card.process, pressing]);
  const facts = useChangeCardFacts(change, mateProjectId);
  const { mainFailed } = facts;
  const jumpToLatest = use(JumpToLatestContext) ?? undefined;
  return (
    <ChangeCard
      facts={facts}
      minimised={minimised}
      number={link.number}
      onLatest={jumpToLatest}
      onDrop={mayDrop ? () => openReview(target, { confirmDrop: true }) : undefined}
      onCopyLink={() => copyToClipboard(changeUrl(hqAddress, link.appId, link.number), undefined)}
      onFixMain={mainFailed === undefined ? undefined : () => fixMain(mainFailed)}
      onMinimised={onMinimised}
      onOpen={() => openReview(target)}
      onPress={onAct}
      onStop={canStop ? () => onAct("stop-check") : undefined}
      pressing={pressing !== undefined}
      process={process}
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

/**
 * One-draft mode: the reader's own code Draft waiting for their Accept stands as a quiet note
 * (`QuietDraftNote`) instead of the card. A recipe change keeps today's card.
 */
function useQuietDraft(card: WorkCardInput, change: ChangeOfRow, reader: ProcessReader): boolean {
  const mode = useAtomValue(
    shownHqNavigationAtom,
    (read) => read.structure?.apps.find((app) => app.id === change.link.appId)?.draftMode?.value,
  );
  const process = card.process;
  return (
    mode === "one-draft" &&
    process.at === "draft" &&
    process.owner.id === reader.person.id &&
    process.hold === undefined &&
    process.changing === undefined &&
    change.repository !== RECIPE_REPO
  );
}

/** The nearest ancestor that scrolls: the conversation's list. */
function scrollerOf(element: HTMLElement): HTMLElement | null {
  for (let at = element.parentElement; at !== null; at = at.parentElement) {
    const { overflowY } = getComputedStyle(at);
    if ((overflowY === "auto" || overflowY === "scroll") && at.scrollHeight > at.clientHeight)
      return at;
  }
  return null;
}

/**
 * The quiet note; Open, or any press, unfolds today's card, where the press plays on. Outside a
 * Zerops session (a harness) it unfolds the settled card and its presses only unfold.
 */
function QuietChatChangeCard(props: ChatCardProps & { readonly session: boolean }) {
  const { session, ...card } = props;
  const [unfolded, setUnfolded] = useState(false);
  const opened = useRef<HTMLDivElement>(null);
  // Unfolded at the conversation's end, the card would stand under the composer on a phone: it
  // scrolls up to the top of the view.
  useEffect(() => {
    if (!unfolded) return;
    const lift = () => {
      const element = opened.current;
      const scroller = element === null ? null : scrollerOf(element);
      if (element === null || scroller === null) return;
      const top = element.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
      scroller.scrollBy({ top: top - 64 });
    };
    // Once now, and again after the list has measured the grown row.
    const timers = [60, 450].map((ms) => window.setTimeout(lift, ms));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [unfolded]);
  if (unfolded)
    return (
      <div ref={opened}>
        {session ? (
          <PressingChatChangeCard {...card} minimised={false} />
        ) : (
          <SettledChatChangeCard {...card} minimised={false} />
        )}
      </div>
    );
  const unfold = () => setUnfolded(true);
  return session ? (
    <PressingQuietNote {...card} onUnfold={unfold} />
  ) : (
    <QuietNoteOf {...card} onUnfold={unfold} presses={undefined} />
  );
}

/** The note in a Zerops session: its presses act, then unfold the card. */
function PressingQuietNote(props: ChatCardProps & { readonly onUnfold: () => void }) {
  const { card, change, mateProjectId } = props;
  const { onAct, release } = useChangePresses({ card, change, mateProjectId });
  return <QuietNoteOf {...props} presses={{ onAct, release }} />;
}

function QuietNoteOf({
  card,
  change,
  onUnfold,
  presses,
}: ChatCardProps & {
  readonly onUnfold: () => void;
  readonly presses:
    | {
        readonly onAct: (act: "accept-draft" | "accept-merge") => void;
        readonly release: () => void;
      }
    | undefined;
}) {
  const accepts = card.process.at === "draft" ? (card.process.accepts ?? []) : [];
  const mayMerge = accepts.some((accept) => accept.act === "accept-merge");
  const unfold = (then: (() => void) | undefined) => () => {
    onUnfold();
    then?.();
  };
  return (
    <QuietDraftNote
      mayMerge={mayMerge}
      number={change.link.number}
      onAccept={unfold(presses && (() => presses.onAct("accept-draft")))}
      onMerge={unfold(presses && (() => presses.onAct("accept-merge")))}
      onOpen={onUnfold}
      onRelease={unfold(presses?.release)}
      title={card.title}
    />
  );
}
