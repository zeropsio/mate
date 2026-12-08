/**
 * The open conversation's indicator above the composer (`WaitingIndicator`), fed from what waits on
 * the person with its Mate: each change whose work card asks (Needs you's Work asks, in the
 * conversations their Work row lists, else in its Mate's main one), each Board task whose chapter
 * here asks or is held, the work the Mate left with no Draft yet, the Mate's start question, what
 * the conversation's asks hold open (a value, a connection, a server to add, a Board proposal:
 * `useConversationAsks`), and a release the person pressed that failed, which has no card here:
 * going to it opens the release's sheet, as the bar's Release failed does. Where each card stands
 * comes from the card itself (`SightedCard`); the order is the conversation's, as its list drew the
 * cards (`useConversationCards`); a row of the list goes to its card the way any ask is shown
 * (`showAskInConversation`), a change's to its sheet while no turn read holds its card.
 *
 * Another source joins through `more`: its waits each name their card's anchor, which the card's
 * row yields in `rowCardAnchors`, and its card reports where it stands under the wait's key
 * (`SightedCard`, or `useReportAskOnScreen`).
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { changeWorkKey, workReference } from "@t3tools/client-runtime/data";
import { mateStartQuestion } from "@t3tools/client-runtime/zerops";
import { NEED_WORDS, PROCESS_STEP_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { workNeedWord } from "@t3tools/client-runtime/zerops/work/workStep";
import type { ProcessMate } from "@t3tools/client-runtime/zerops/work/processSteps";
import { workTitleOf } from "@t3tools/client-runtime/zerops/work/workTitle";
import type { ScopedThreadRef } from "@t3tools/contracts";
import type { OrchestrationThreadActivity } from "@t3tools/contracts";
import { useCallback, useMemo } from "react";

import { useThreadDetail } from "~/state/entities";

import { mateProjectPage, type ZeropsMateIdentity } from "../../zerops/mateIdentities";
import { useOpenReview } from "../../zerops/review";
import { useBoardWaits } from "../../zerops/useTaskSourceSettings";
import { useMateMainConversation } from "../../zerops/useBoardTasks";
import { useMateNeedsYou } from "../../zerops/useNeedsYou";
import { useNamedWork } from "../../zerops/useAppWork";
import {
  changeCardId,
  showAskInConversation,
  useAskCardSides,
  useOfferedAsks,
} from "../ask/askReveal";
import { boardAsksWaiting } from "../zerops/board/boardAsk.logic";
import { vaultAsksOpen } from "../zerops/vault/vaultRequest.logic";
import type { StartAskPlace } from "../ask/startAsk.logic";
import { useConversationCards } from "./conversationCards";
import {
  changeAnchor,
  type ConversationAsk,
  type ConversationWait,
  conversationOrder,
  DRAFTLESS_ANCHOR,
  draftlessCardId,
  rowCardAnchors,
  taskCardId,
} from "./conversationCards.logic";
import { RELEASE_SHEET_WORDS } from "../zerops/review/releaseSheet.logic";
import { useChatDraftlessWork } from "./runResultFacts";
import { WaitingIndicator } from "./WaitingIndicator";

const NO_MORE: ReadonlyArray<ConversationWait<ProcessMate>> = [];
const NO_ASKS: ReadonlyArray<ConversationAsk> = [];

/** The asks the engine keeps open in the conversation, as one string: a change elsewhere draws nothing. */
const selectOpenAsks = (detail: { readonly activities?: unknown } | null): string => {
  const activities = detail?.activities as ReadonlyArray<OrchestrationThreadActivity> | undefined;
  const asks = [...vaultAsksOpen(activities), ...boardAsksWaiting(activities)];
  return asks.length === 0 ? "" : JSON.stringify(asks);
};

/**
 * What the conversation's asks hold open for the person, each answered on its card: the values and
 * Board proposals the engine keeps open, and what its watches and cards offer (a connection HQ shows
 * no remote for, a server not added yet). Nothing for a reader who does not answer here.
 */
function useConversationAsks(
  threadRef: ScopedThreadRef,
  answers: boolean,
): ReadonlyArray<ConversationAsk> {
  const open = useThreadDetail(answers ? threadRef : null, selectOpenAsks);
  const offered = useOfferedAsks(answers ? scopedThreadKey(threadRef) : null);
  return useMemo(() => {
    const held = open === "" ? NO_ASKS : (JSON.parse(open) as ReadonlyArray<ConversationAsk>);
    return offered.length === 0 ? held : [...held, ...offered];
  }, [offered, open]);
}

export function ConversationWaitingIndicator({
  threadRef,
  mate,
  mine,
  start,
  more = NO_MORE,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly mate: ZeropsMateIdentity;
  /** The reader is the Mate's own person: what it left with no Draft waits on them. */
  readonly mine: boolean;
  /** The start question still open in this conversation, where the person may answer it. */
  readonly start: StartAskPlace | undefined;
  /** What else waits on the person in this conversation (a crew's asks, a failed release). */
  readonly more?: ReadonlyArray<ConversationWait<ProcessMate>>;
}) {
  const items = useMateNeedsYou(mate.projectId);
  const page = mateProjectPage(mate);
  const groupId = page.kind === "page" ? page.groupId : null;
  const boardWaits = useBoardWaits(groupId ?? undefined).items;
  // The changes waiting here are named by their own records' Work before its Work row is read.
  const namedKeys = useMemo(
    () =>
      items.flatMap((item) => {
        if (item.kind !== "work" || item.appId !== groupId) return [];
        const change = workReference(item.sourceKey).change;
        return change === null ? [] : [changeWorkKey(change.repo, change.number)];
      }),
    [groupId, items],
  );
  const named = useNamedWork(groupId, namedKeys);
  const failed =
    groupId === null ? undefined : boardWaits.find((item) => item.kind === "release-failed");
  const openReview = useOpenReview();
  const main = useMateMainConversation(threadRef.environmentId);
  const { threadId } = threadRef;
  const drawn = useConversationCards(scopedThreadKey(threadRef));
  const lines = useChatDraftlessWork(mate.projectId ?? undefined, threadId);
  const asks = useConversationAsks(threadRef, mine);
  const conversation = useMemo(() => ({ id: threadId, main: main === threadId }), [main, threadId]);
  const waits = useMemo(() => {
    const who: ProcessMate = {
      id: mate.projectId ?? threadRef.environmentId,
      name: mate.name,
      tint: mate.tint,
      shape: mate.shape,
    };
    const found: Array<ConversationWait<ProcessMate>> = items.flatMap(
      (item): ReadonlyArray<ConversationWait<ProcessMate>> => {
        // A task's wait counts once its Work row names it and the conversations its chapter is in.
        if (item.kind === "board") {
          if (item.card === undefined) return [];
          const id = taskCardId(item.sourceKey.slice("t:".length));
          return [
            {
              key: id,
              anchor: id,
              who,
              title: item.card.title,
              need: workNeedWord(item.need),
              since: item.at ?? "",
              conversations: item.card.conversations,
            },
          ];
        }
        const change = item.kind === "work" ? workReference(item.sourceKey).change : null;
        if (item.kind !== "work" || change === null) return [];
        const { repo, number } = change;
        return [
          {
            key: changeCardId({ groupId: item.appId, repository: repo, number }),
            anchor: changeAnchor(repo, number),
            who,
            title: workTitleOf(
              number,
              item.card ??
                (item.appId === groupId ? named.get(changeWorkKey(repo, number)) : undefined),
            ),
            need: workNeedWord(item.ask.kind),
            since: item.ask.since,
            conversations: item.card?.conversations ?? null,
            sheet: { kind: "change", groupId: item.appId, repository: repo, number },
          },
        ];
      },
    );
    // The work the Mate stopped on before a Draft: the person's step is to ask for one.
    if (mine && drawn.left !== null)
      for (const line of lines)
        found.push({
          key: draftlessCardId(line),
          anchor: DRAFTLESS_ANCHOR,
          who,
          title: drawn.left,
          need: PROCESS_STEP_WORDS.openDraft,
          since: line.at,
          conversations: [threadId],
        });
    const question = start === undefined ? undefined : mateStartQuestion("start", true);
    if (start !== undefined && question !== undefined)
      found.push({
        key: start.requestId,
        anchor: start.requestId,
        who,
        title: question.words,
        need: NEED_WORDS.answer,
        since: start.createdAt,
        conversations: [threadId],
      });
    for (const ask of asks) found.push({ ...ask, who, conversations: [threadId] });
    if (failed?.kind === "release-failed")
      found.push({
        key: failed.key,
        anchor: failed.key,
        who,
        title: RELEASE_SHEET_WORDS.named(failed.tag),
        need: NEED_WORDS.releaseAgain,
        since: "",
        conversations: [threadId],
        cardless: true,
      });
    return [...found, ...more];
  }, [
    asks,
    drawn.left,
    failed,
    groupId,
    items,
    lines,
    mate,
    mine,
    more,
    named,
    start,
    threadId,
    threadRef.environmentId,
  ]);
  const order = useMemo(() => conversationOrder(drawn.anchors, waits), [drawn.anchors, waits]);
  const keys = useMemo(() => waits.map(({ key }) => key), [waits]);
  const sides = useAskCardSides(keys);
  const onGo = useCallback(
    (key: string) => {
      if (groupId !== null && key === failed?.key) {
        openReview({ kind: "release", groupId });
        return;
      }
      const wait = waits.find((each) => each.key === key);
      if (wait === undefined) return;
      const { anchor, sheet } = wait;
      showAskInConversation({
        askId: key,
        holds: (row) => rowCardAnchors(row).includes(anchor),
        elsewhere: sheet === undefined ? undefined : () => openReview(sheet),
        known: wait.conversations?.includes(threadId) === true,
      });
    },
    [failed?.key, groupId, openReview, threadId, waits],
  );
  return (
    <WaitingIndicator
      conversation={conversation}
      onGo={onGo}
      order={order}
      sides={sides}
      waits={waits}
    />
  );
}
