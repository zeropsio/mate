/**
 * A change's card in its Mate's conversation: the change card (`ChangeCard`, `changeCard`), one
 * card from its Draft to Live wherever it stands, under a chat answer and in a taken task's
 * chapter alike: `#N`, its path with Accept and Merge, the check running in it; it minimises by
 * hand and by itself once the person asks again, and stands folded to its one row in an older
 * chapter. Its moment is the one its turn's result read (`changeRow`), the one its task's head
 * stands at, with the crew that built it; a press runs where the review sheet
 * runs it: Accept and Merge through HQ (`useChangeReviewPress`), Stop as the Preview build's stop,
 * Close and Drop on the review's confirmation, "Ask <Mate> to change it" written into this
 * conversation's composer, unsent, and Reconnect GitHub to where the sheet's own goes. A Draft that carries a builder's own piece stands
 * in the builder's conversation as the piece's card (`piece`): Built by the builder, its check on
 * the builder's part, Draft opened by the Mate, then the Draft's moment.
 */
import { changeWaitsOnYou } from "@t3tools/client-runtime/data";
import { changeReviewActions, reviewAddresses } from "@t3tools/client-runtime/zerops";
import { changeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import type { ChangeCardFacts } from "@t3tools/client-runtime/zerops/work/changeCard";
import {
  draftSiteAct,
  type ProcessPart,
  type ProcessPress,
  type ProcessReader,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import { mergePressed, type WorkCardInput } from "@t3tools/client-runtime/zerops/work/workCard";
import { workTitleOf } from "@t3tools/client-runtime/zerops/work/workTitle";
import { DROP_WORK } from "@t3tools/client-runtime/zerops/work/workDrop";
import { changeUrl, type HqChangePress } from "@t3tools/shared/hqChanges";
import { useNavigate } from "@tanstack/react-router";
import { Atom } from "effect/reactivity";
import { use, useContext, useMemo, useState } from "react";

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
import { useProjection } from "../../zerops/accountData";
import { useStopPreviewBuild } from "../../zerops/useStopPreviewBuild";
import { useZeropsSessionOptional } from "../../zerops/sessionContext";
import { changeCardId } from "../ask/askReveal";
import { SightedCard } from "../ask/SightedCard";
import { githubConnectLocation } from "../zerops/gitMirror.logic";
import { ChangeCard } from "../zerops/process/ChangeCard";
import { WorkCard, type WorkCardMenuItem } from "../zerops/process/WorkCard";
import { useChangeReviewRead } from "../zerops/review/reviewReads";
import { useProjectName } from "../../zerops/projectDoor";
import { useApplicationAddresses } from "../zerops/system/useApplicationAddresses";
import { useApplicationPlaces } from "~/components/zerops/system/useApplicationPlaces";
import type { ResultRow } from "./runResult.logic";
import { TimelineRowCtx, type TimelineRowSharedState } from "./timelineContext";

type ChangeOfRow = NonNullable<ResultRow["change"]>;

type ChangeTarget = Extract<ReviewTarget, { readonly kind: "change" }>;

const NOT_WAITING = Atom.make(false);

type PressMap = Partial<Record<ProcessPress["act"], ReadonlyArray<HqChangePress>>>;

/** What a work card's press runs for each act HQ answers: the first of HQ's presses it offers. */
const HQ_PRESSES: PressMap = {
  "accept-draft": ["accept", "accept-merge"],
  "accept-merge": ["accept-merge"],
  merge: ["merge"],
};

/** A change card's: its Accept is HQ's plain Accept, its Merge on a Draft HQ's Accept and merge. */
const CARD_PRESSES: PressMap = {
  "accept-draft": ["accept"],
  "accept-merge": ["accept-merge"],
  merge: ["merge"],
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
    return { place: "chat", title, draft: link.number, process };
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
  const open =
    card.process.at === "draft" || card.process.at === "checking" || card.process.at === "checked";
  const props = { card, change, mateProjectId, reader };
  // Its presses act through the Zerops session; outside one (a harness) they open its sheet. A
  // builder's piece keeps its work card: its builder and its part's check are the card's facts.
  const drawn =
    piece === undefined ? (
      <ChatChangeCard
        {...props}
        askedSince={askedSince ?? (folded ? OLDER_CHAPTER : undefined)}
        session={session !== null}
      />
    ) : open && session !== null ? (
      <PressingWorkCard {...props} />
    ) : (
      <SettledWorkCard {...props} />
    );
  if (folded) return drawn;
  return (
    <SightedCard
      cardId={changeCardId({ groupId: link.appId, repository: link.repo, number: link.number })}
    >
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
    repository: change.link.repo,
    number: change.link.number,
    builtMs: change.work.builtMs,
  };
}

/** A merged or live change, or one outside a session: its presses open its release or its sheet. */
function SettledWorkCard({ card, change, reader }: CardProps) {
  const openReview = useOpenReview();
  const target = targetOf(change);
  const onPress = (press: ProcessPress) => {
    if (press.act === "open-release") openReview({ kind: "release", groupId: target.groupId });
    else if (press.act === "what-changed") openReview(target, { openFold: "what-changed" });
    else openReview(target);
  };
  const onOpen = () => openReview(target);
  return <WorkCard card={card} named onOpen={onOpen} onPress={onPress} reader={reader} />;
}

/**
 * An open change's presses, as its review sheet acts: Accept and Merge through HQ (`presses` maps
 * each act to HQ's), Stop, Drop, "Ask <Mate> to change it", its sites and Reconnect GitHub.
 */
function useChangePresses({
  card,
  change,
  mateProjectId,
  presses,
}: {
  readonly card: WorkCardInput;
  readonly change: ChangeOfRow;
  readonly mateProjectId: string | undefined;
  readonly presses: PressMap;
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
  const preview = reviewed?.sites.preview;
  const live = reviewed?.sites.live;
  const openSite = (site: { readonly url: string } | undefined) =>
    conversation == null || site === undefined
      ? undefined
      : () => openSiteInPanel(conversation, site.url);
  const openDraftSite = openSite(draft);
  const openPreviewSite = openSite(preview);
  // Its one Open: the Draft's dev version before Accept, its Preview after.
  const open = reviewed?.sites.open;
  const openChange = openSite(open?.address);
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
      about: { kind: "change", repo: link.repo, number: link.number },
      failedCheck,
    });
  const hold = "hold" in card.process ? card.process.hold : undefined;
  const pin = change.status.stop;
  const onAct = (act: ProcessPress["act"]) => {
    const offered = presses[act];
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
      case "open-change":
        return openChange === undefined ? openReview(target) : openChange();
      case "open-site":
        return openLiveSite === undefined ? openReview(target) : openLiveSite();
      case "what-changed":
        return openReview(target, { openFold: "what-changed" });
      case "reconnect-github":
        return void navigate(githubConnectLocation(link.appId, link.repo));
      default:
        return openReview(target);
    }
  };
  return {
    pressing,
    // HQ offers the reader Drop.
    mayDrop: reviewed?.actions.some((action) => action.press === "drop") === true,
    // Where its one Open goes, beside the conversation it stands in.
    opens: openChange === undefined ? undefined : open?.slot,
    // Its review is still being read: where its sites stand is not known yet.
    sites: {
      draft,
      preview,
      openDraftSite,
      openPreviewSite,
      reading: review.read.kind === "reading",
    },
    onAct,
    canStop: stop !== undefined && pin !== undefined,
  };
}

/** An open change: Accept, Merge, Stop and Drop act on it here, as its review sheet acts. */
function PressingWorkCard({ card, change, mateProjectId, reader }: CardProps) {
  const target = targetOf(change);
  const openReview = useOpenReview();
  const { pressing, mayDrop, sites, onAct } = useChangePresses({
    card,
    change,
    mateProjectId,
    presses: HQ_PRESSES,
  });
  const hasDraftSite = sites.openDraftSite !== undefined;
  const shown = useMemo(() => {
    const process = mergePressed(card.process, pressing);
    return {
      ...card,
      process:
        process.at === "draft"
          ? { ...process, site: draftSiteAct(hasDraftSite) }
          : // Its live site opens, or its review where that site is not known (`openLiveSite`).
            process.at === "live"
            ? { ...process, site: true as const }
            : process,
    };
  }, [card, pressing, hasDraftSite]);
  const onPress = (press: ProcessPress) => onAct(press.act);
  const onOpen = () => openReview(target);
  // Drop where HQ offers it this reader.
  const menu: ReadonlyArray<WorkCardMenuItem> = mayDrop
    ? [{ label: `${DROP_WORK}…`, onSelect: () => openReview(target, { confirmDrop: true }) }]
    : [];
  return (
    <WorkCard card={shown} menu={menu} named onOpen={onOpen} onPress={onPress} reader={reader} />
  );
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
  const picked = useReviewShowsChange({
    groupId: change.link.appId,
    repository: change.link.repo,
    number: change.link.number,
  });
  const minimised =
    !picked &&
    (own !== undefined && own.askedSince === askedSince ? own.minimised : askedSince !== undefined);
  const onMinimised = (next: boolean) => setOwn({ minimised: next, askedSince });
  // HQ asks the reader for its next step: the stop it stands at wears their mark.
  const { appId, repo, number } = change.link;
  const waits = useProjection(changeWaitsOnYou, { appId, repo, number }, NOT_WAITING);
  const props = { card, change, mateProjectId, reader, minimised, onMinimised, waits, picked };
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
 * What the change card reads beside its moment: the application's name for its phase tips, and
 * where its one Open goes, where it is read.
 */
function useChangeCardFacts(
  change: ChangeOfRow,
  opens?: ChangeCardFacts["opens"],
): ChangeCardFacts {
  const { link } = change;
  const app = useProjectName(link.appId) ?? link.repo;
  const production = change.work.production;
  return useMemo(
    () => ({ number: link.number, app, production, ...(opens === undefined ? {} : { opens }) }),
    [app, link.number, opens, production],
  );
}

/**
 * Its card folded with no press of the reader's, or outside a session: it reads no review of the
 * change, and a press opens its sheet.
 */
function SettledChatChangeCard({
  card,
  change,
  reader,
  minimised,
  onMinimised,
  waits,
  picked,
}: ChatCardProps) {
  const openReview = useOpenReview();
  const target = targetOf(change);
  const facts = useChangeCardFacts(change);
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
          repository: change.link.repo,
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
  const { pressing, mayDrop, onAct, canStop, opens } = useChangePresses({
    card,
    change,
    mateProjectId,
    presses: CARD_PRESSES,
  });
  const process = useMemo(() => mergePressed(card.process, pressing), [card.process, pressing]);
  const facts = useChangeCardFacts(change, opens);
  const jumpToLatest = use(JumpToLatestContext) ?? undefined;
  return (
    <ChangeCard
      facts={facts}
      minimised={minimised}
      number={link.number}
      onLatest={jumpToLatest}
      onClose={mayDrop ? () => openReview(target, { confirmDrop: true }) : undefined}
      onCopyLink={() =>
        copyToClipboard(changeUrl(hqAddress, link.appId, link.repo, link.number), undefined)
      }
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
          repository: change.link.repo,
          number,
        })
      }
      title={card.title}
      waits={waits}
      picked={picked}
    />
  );
}
