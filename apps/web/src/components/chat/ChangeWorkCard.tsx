/**
 * A change's card in its Mate's conversation. Under a chat answer it is the change card
 * (`ChangeCard`, `changeCard`): its site's picture, `#N`, its path with Accept and Merge, the check
 * running in it and what follows a merge; it minimises by hand and by itself once the person asks
 * again. In a taken task's chapter it is the work card (`WorkCard`), or folded to its one row in an
 * older chapter (`FoldedWorkRow`). Its moment is `changeWorkProcess`' over the facts its turn's
 * result read; a press runs where the review sheet runs it: Accept and Merge through HQ
 * (`useChangeReviewPress`), Stop as the Preview build's stop, Close and Drop on the review's
 * confirmation, "Ask <Mate> to change it" written into this conversation's composer, unsent, and
 * Reconnect GitHub to where the sheet's own goes. A Draft that carries a builder's own piece stands
 * in the builder's conversation as the piece's card (`piece`): Built by the builder, its check on
 * the builder's part, Draft opened by the Mate, then the Draft's moment.
 */
import { changeReviewActions, reviewAddresses } from "@t3tools/client-runtime/zerops";
import { changeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import { WORK_CARD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import type {
  ChangeCardFacts,
  ChangeCardOffer,
} from "@t3tools/client-runtime/zerops/work/changeCard";
import {
  draftSiteAct,
  type ProcessMate,
  type ProcessPart,
  type ProcessPress,
  type ProcessReader,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import {
  changeWorkProcess,
  chatWorkCard,
  mergePressed,
  type WorkCardInput,
} from "@t3tools/client-runtime/zerops/work/workCard";
import { workTitleOf } from "@t3tools/client-runtime/zerops/work/workTitle";
import { DROP_WORK } from "@t3tools/client-runtime/zerops/work/workDrop";
import { changeUrl, type HqChangePress } from "@t3tools/shared/hqChanges";
import { useNavigate } from "@tanstack/react-router";
import { useContext, useMemo, useState } from "react";

import { useCopyToClipboard } from "../../hooks/useCopyToClipboard";
import { formatDayAwareTimestamp } from "../../timestampFormat";
import { useHqAddress } from "../../zerops/projectFlows";
import { useOpenPutLive } from "../../zerops/putLive";
import { useAddEnvironment, useEnvironmentOffers } from "../../zerops/useAddEnvironment";
import { useChangeReviewPress } from "../../zerops/changeActs";
import { openSiteInPanel } from "../../zerops/openInMatePanel";
import { useOpenReview, type ReviewTarget } from "../../zerops/review";
import { useAskMate } from "../../zerops/useAskMate";
import { useCrewOfDraft } from "../../zerops/crew/useCrew";
import { useWorkChange } from "../../zerops/useAppWork";
import { useStopPreviewBuild } from "../../zerops/useStopPreviewBuild";
import { useZeropsSessionOptional } from "../../zerops/sessionContext";
import { changeCardId } from "../ask/askReveal";
import { SightedCard } from "../ask/SightedCard";
import { githubConnectLocation } from "../zerops/gitMirror.logic";
import { ChangeCard } from "../zerops/process/ChangeCard";
import { FoldedWorkRow, WorkCard, type WorkCardMenuItem } from "../zerops/process/WorkCard";
import { useChangeReviewRead } from "../zerops/review/reviewReads";
import { useProjectName } from "../../zerops/projectDoor";
import { useApplicationAddresses } from "../zerops/system/useApplicationAddresses";
import { useApplicationPlaces } from "../zerops/system/useApplicationPlaces";
import { ChapterTaskContext } from "./chapterTask";
import type { ResultRow } from "./runResult.logic";
import { TimelineRowCtx, type TimelineRowSharedState } from "./timelineContext";
import { useProjectOffers, useProjectRelease } from "~/zerops/projectDoor";

type ChangeOfRow = NonNullable<ResultRow["change"]>;
type ChangeTarget = Extract<ReviewTarget, { readonly kind: "change" }>;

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
};

export interface ChangeWorkCardProps {
  readonly change: ChangeOfRow;
  /** Its Mate's project, whose composer "Ask <Mate> to change it" writes into. */
  readonly mateProjectId: string | undefined;
  /** It stands in a taken task's chapter, whose head names the work. */
  readonly inChapter: boolean;
  /** An older chapter's: one row. */
  readonly folded: boolean;
  /**
   * The person's request asked after the answer it stands under: a chat's card minimises by itself,
   * again at each newer request.
   */
  readonly askedSince?: string | undefined;
  /**
   * The builder's own piece this Draft carries, drawn in the builder's conversation: the Mate that
   * opened the Draft (the conversation speaks as the builder), the piece's part and its build time.
   */
  readonly piece?:
    | {
        readonly mate: ProcessMate;
        readonly part: ProcessPart;
        readonly builtMs: number | undefined;
      }
    | undefined;
}

export function ChangeWorkCard({
  change,
  mateProjectId,
  inChapter,
  folded,
  askedSince,
  piece,
}: ChangeWorkCardProps) {
  const timeline = useContext(TimelineRowCtx) as TimelineRowSharedState | null;
  const chapter = useContext(ChapterTaskContext);
  const speaker = timeline?.speaker;
  const timestampFormat = timeline?.timestampFormat ?? "locale";
  const [now] = useState(() => Date.now());
  const session = useZeropsSessionOptional();
  const { work, link } = change;
  // A Draft its Mate's crew worked in names the crew on its Built row.
  const crew = useCrewOfDraft(timeline?.threadRef?.environmentId ?? null, link);
  const title = workTitleOf(link, useWorkChange(link.appId, link));
  // It stands in the chapter only as the work HQ links to the chapter's task; any other change its
  // turn left is the chat's, titled and open, whatever heading it follows.
  const chaptered = inChapter && chapter !== null && work.taskId === chapter.taskId;
  const card = useMemo((): WorkCardInput | null => {
    const mate: ProcessMate = piece?.mate ?? {
      id: mateProjectId ?? speaker?.name ?? "",
      name: speaker?.name ?? "",
      tint: speaker?.tint ?? "slate",
      shape: speaker?.shape,
    };
    const frame = { mate, owner: work.owner, crew };
    const drawn = changeWorkProcess(
      frame,
      piece === undefined ? work.facts : { ...work.facts, builtMs: piece.builtMs },
    );
    const process = drawn === null || piece === undefined ? drawn : { ...drawn, part: piece.part };
    // A chat request's card is the one `chatWorkCard` decides; a chapter's is its task's.
    if (!chaptered) {
      const request = chatWorkCard({
        ...frame,
        title,
        changedCode: true,
        running: false,
        change: { number: link.number, process },
      });
      return request === null ? null : { ...request, goesLive: work.goesLive };
    }
    if (process === null) return null;
    return { place: "chapter", title, draft: link.number, process, goesLive: work.goesLive };
  }, [chaptered, crew, link.number, mateProjectId, piece, speaker, title, work]);
  const reader = useMemo<ProcessReader>(
    () => ({
      person: work.reader,
      now,
      clock: (iso) => formatDayAwareTimestamp(iso, timestampFormat),
    }),
    [now, timestampFormat, work.reader],
  );
  if (card === null) return null;
  const open =
    card.process.at === "draft" || card.process.at === "checking" || card.process.at === "checked";
  const props = { card, change, mateProjectId, reader, folded: folded && chaptered };
  // Its presses act through the Zerops session; outside one (a harness) they open its sheet.
  const drawn =
    card.place === "chat" && piece === undefined ? (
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
  readonly folded: boolean;
}

function targetOf(change: ChangeOfRow): ChangeTarget {
  return {
    kind: "change",
    groupId: change.link.appId,
    repository: change.link.repo,
    number: change.link.number,
    builtMs: change.work.facts.builtMs,
  };
}

/** A merged or live change, or one outside a session: its presses open its release or its sheet. */
function SettledWorkCard({ card, change, reader, folded }: CardProps) {
  const openReview = useOpenReview();
  const target = targetOf(change);
  const onPress = (press: ProcessPress) => {
    if (press.act === "open-release") openReview({ kind: "release", groupId: target.groupId });
    else if (press.act === "what-changed") openReview(target, { openFold: "what-changed" });
    else openReview(target);
  };
  const onOpen = () => openReview(target);
  return folded ? (
    <FoldedWorkRow card={card} onOpen={onOpen} onPress={onPress} reader={reader} />
  ) : (
    <WorkCard card={card} named onOpen={onOpen} onPress={onPress} reader={reader} />
  );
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
  const preview = reviewed?.sites.previews[0];
  const openSite = (site: { readonly url: string } | undefined) =>
    conversation == null || site === undefined
      ? undefined
      : () => openSiteInPanel(conversation, site.url);
  const openDraftSite = openSite(draft);
  const openPreviewSite = openSite(preview);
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
  const openPreview = (url: string | undefined) => {
    if (url === undefined) openReview(target);
    else window.open(url, "_blank", "noopener,noreferrer");
  };
  const askToChange = () =>
    askMate(mateProjectId, WORK_CARD_WORDS.askAbout(link.number, card.title), {
      send: false,
      threadId: timeline?.threadRef?.threadId,
      about: { kind: "change", repo: link.repo, number: link.number },
    });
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
      case "ask-to-open-draft":
        return askToChange();
      case "open-draft-site":
        return openDraftSite?.();
      case "open-site":
        return openPreview(preview?.url);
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
function PressingWorkCard({ card, change, mateProjectId, reader, folded }: CardProps) {
  const target = targetOf(change);
  const openReview = useOpenReview();
  const { pressing, mayDrop, sites, onAct } = useChangePresses({
    card,
    change,
    mateProjectId,
    presses: HQ_PRESSES,
  });
  const hasDraftSite = sites.openDraftSite !== undefined;
  const hasPreview = sites.preview !== undefined;
  const shown = useMemo(() => {
    const process = mergePressed(card.process, pressing);
    return {
      ...card,
      process:
        process.at === "draft"
          ? { ...process, site: draftSiteAct(hasDraftSite, hasPreview) }
          : process,
    };
  }, [card, pressing, hasDraftSite, hasPreview]);
  const onPress = (press: ProcessPress) => onAct(press.act);
  const onOpen = () => openReview(target);
  // Drop where HQ offers it this reader.
  const menu: ReadonlyArray<WorkCardMenuItem> = mayDrop
    ? [{ label: `${DROP_WORK}…`, onSelect: () => openReview(target, { confirmDrop: true }) }]
    : [];
  return folded ? (
    <FoldedWorkRow card={shown} onOpen={onOpen} onPress={onPress} reader={reader} />
  ) : (
    <WorkCard card={shown} menu={menu} named onOpen={onOpen} onPress={onPress} reader={reader} />
  );
}

/** An older chapter's chat card minimises as one asked past: no newer request names it. */
const OLDER_CHAPTER = "older-chapter";

/**
 * A chat answer's change card (`ChangeCard`): minimised by hand, and by itself at each request the
 * person sends after it (a hand's choice stands until the next one). Open, it reads what it shows
 * and acts on the change.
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
  const minimised =
    own !== undefined && own.askedSince === askedSince ? own.minimised : askedSince !== undefined;
  const onMinimised = (next: boolean) => setOwn({ minimised: next, askedSince });
  const props = { card, change, mateProjectId, reader, minimised, onMinimised };
  return minimised || !session ? (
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
}

/** What the change card reads beside its moment: the application's name and what it offers next. */
function useChangeCardFacts(change: ChangeOfRow): ChangeCardFacts {
  const { link } = change;
  const app = useProjectName(link.appId) ?? link.repo;
  const releaseOffered = useProjectRelease(link.appId).offered;
  const putLiveOffered = useProjectOffers(link.appId).putLive;
  // HQ offers the release (`projectRelease`), else setting Production up (`projectOffers`).
  const releaseAction = releaseOffered ? "release" : putLiveOffered ? "put-live" : undefined;
  const stage = useEnvironmentOffers()(link.appId)?.stage === true;
  const production = change.work.goesLive === true;
  return useMemo(
    () => ({ number: link.number, app, production, release: releaseAction, stage }),
    [app, link.number, production, releaseAction, stage],
  );
}

/** What the card's offers after a merge open: the put-live sheet, its release, a Stage's form. */
function useOnOffer(appId: string) {
  const openPutLive = useOpenPutLive();
  const addEnvironment = useAddEnvironment();
  const openReview = useOpenReview();
  return (act: ChangeCardOffer["act"]) => {
    if (act === "put-live") openPutLive(appId);
    else if (act === "release" || act === "open-release")
      openReview({ kind: "release", groupId: appId });
    else addEnvironment(appId, "stage");
  };
}

/** Its card minimised, or outside a session: it reads no review of the change, and a press opens its sheet. */
function SettledChatChangeCard({ card, change, reader, minimised, onMinimised }: ChatCardProps) {
  const openReview = useOpenReview();
  const target = targetOf(change);
  const facts = useChangeCardFacts(change);
  const onOffer = useOnOffer(change.link.appId);
  return (
    <ChangeCard
      facts={facts}
      minimised={minimised}
      number={change.link.number}
      onMinimised={onMinimised}
      onOffer={onOffer}
      onOpen={() => openReview(target)}
      onPress={() => openReview(target)}
      process={card.process}
      reader={reader}
      site={NO_SITE}
      title={card.title}
    />
  );
}

const NO_SITE = {};

/** Its card open in a session: it shows its site and acts on the change in place. */
function PressingChatChangeCard({
  card,
  change,
  mateProjectId,
  reader,
  minimised,
  onMinimised,
}: ChatCardProps) {
  const { link } = change;
  const target = targetOf(change);
  const openReview = useOpenReview();
  const hqAddress = useHqAddress();
  const { copyToClipboard } = useCopyToClipboard({ target: "link" });
  const { pressing, mayDrop, sites, onAct, canStop } = useChangePresses({
    card,
    change,
    mateProjectId,
    presses: CARD_PRESSES,
  });
  const process = useMemo(() => mergePressed(card.process, pressing), [card.process, pressing]);
  const facts = useChangeCardFacts(change);
  const onOffer = useOnOffer(link.appId);
  // Its Draft's site until it is accepted, then its Preview's.
  const site =
    process.at === "draft" && sites.draft !== undefined
      ? { url: sites.draft.url, onOpen: sites.openDraftSite }
      : sites.preview !== undefined
        ? { url: sites.preview.url, onOpen: sites.openPreviewSite }
        : { url: sites.draft?.url, onOpen: sites.openDraftSite, reading: sites.reading };
  return (
    <ChangeCard
      facts={facts}
      minimised={minimised}
      number={link.number}
      onClose={mayDrop ? () => openReview(target, { confirmDrop: true }) : undefined}
      onCopyLink={() =>
        copyToClipboard(changeUrl(hqAddress, link.appId, link.repo, link.number), undefined)
      }
      onMinimised={onMinimised}
      onOffer={onOffer}
      onOpen={() => openReview(target)}
      onPress={onAct}
      onStop={canStop ? () => onAct("stop-check") : undefined}
      pressing={pressing !== undefined}
      process={process}
      reader={reader}
      site={site}
      title={card.title}
    />
  );
}
