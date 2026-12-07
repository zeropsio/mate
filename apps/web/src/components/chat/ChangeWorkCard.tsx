/**
 * A change's work card in its Mate's conversation (`WorkCard`), or folded to its one row in an older
 * chapter (`FoldedWorkRow`). Its moment is `changeWorkProcess`' over the facts its turn's result
 * read; a press runs where the review sheet runs it: Accept and Merge through HQ
 * (`useChangeReviewPress`), Stop as the Preview build's stop, Drop on the review's confirmation,
 * "Ask <Mate> to change it" written into this conversation's composer, unsent, and Reconnect GitHub
 * to where the sheet's own goes. A Draft that carries a builder's own piece stands in the builder's
 * conversation as the piece's card (`piece`): Built by the builder, its check on the builder's part,
 * Draft opened by the Mate, then the Draft's moment.
 */
import { changeReviewActions, reviewAddresses } from "@t3tools/client-runtime/zerops";
import { changeReviewLook } from "@t3tools/client-runtime/zerops/draftLook";
import { WORK_CARD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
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
import type { HqChangePress } from "@t3tools/shared/hqChanges";
import { useNavigate } from "@tanstack/react-router";
import { useContext, useMemo, useState } from "react";

import { formatDayAwareTimestamp } from "../../timestampFormat";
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
import { FoldedWorkRow, WorkCard, type WorkCardMenuItem } from "../zerops/process/WorkCard";
import { useChangeReviewRead } from "../zerops/review/reviewReads";
import { useApplicationAddresses } from "../zerops/system/useApplicationAddresses";
import { useApplicationPlaces } from "../zerops/system/useApplicationPlaces";
import { ChapterTaskContext } from "./chapterTask";
import type { ResultRow } from "./runResult.logic";
import { TimelineRowCtx, type TimelineRowSharedState } from "./timelineContext";

type ChangeOfRow = NonNullable<ResultRow["change"]>;
type ChangeTarget = Extract<ReviewTarget, { readonly kind: "change" }>;

/** What `onPress` runs for each act HQ answers: the first of HQ's presses it offers. */
const HQ_PRESSES: Partial<Record<ProcessPress["act"], ReadonlyArray<HqChangePress>>> = {
  "accept-draft": ["accept", "accept-merge"],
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
  const title = workTitleOf(
    { repo: link.repo, title: change.title },
    useWorkChange(link.appId, link),
  );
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
    open && session !== null ? <PressingWorkCard {...props} /> : <SettledWorkCard {...props} />;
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

/** An open change: Accept, Merge, Stop and Drop act on it here, as its review sheet acts. */
function PressingWorkCard({ card, change, mateProjectId, reader, folded }: CardProps) {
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
  const openDraftSite =
    conversation == null || draft === undefined
      ? undefined
      : () => openSiteInPanel(conversation, draft.key, draft.url);
  const hasDraftSite = openDraftSite !== undefined;
  const hasPreview = reviewed !== undefined && reviewed.sites.previews.length > 0;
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
  const write = (presses: ReadonlyArray<HqChangePress>) => {
    const action = reviewed?.actions.find(
      (candidate) => presses.includes(candidate.press as HqChangePress) && "write" in candidate,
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
  const onPress = (press: ProcessPress) => {
    const presses = HQ_PRESSES[press.act];
    if (presses !== undefined) return write(presses);
    switch (press.act) {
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
        return openPreview(reviewed?.sites.previews[0]?.url);
      case "what-changed":
        return openReview(target, { openFold: "what-changed" });
      case "reconnect-github":
        return void navigate(githubConnectLocation(link.appId, link.repo));
      default:
        return openReview(target);
    }
  };
  const onOpen = () => openReview(target);
  // Drop where HQ offers it this reader.
  const menu: ReadonlyArray<WorkCardMenuItem> =
    reviewed?.actions.some((action) => action.press === "drop") === true
      ? [{ label: `${DROP_WORK}…`, onSelect: () => openReview(target, { confirmDrop: true }) }]
      : [];
  return folded ? (
    <FoldedWorkRow card={shown} onOpen={onOpen} onPress={onPress} reader={reader} />
  ) : (
    <WorkCard card={shown} menu={menu} named onOpen={onOpen} onPress={onPress} reader={reader} />
  );
}
