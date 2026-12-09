/**
 * The open works of a conversation and the way to each one's card: the owner of the row above the
 * composer (`OpenWorksRow`). The works are the ones the conversation's list drew
 * (`useConversationCards`), each once where its card first stands, named by HQ's Work title and
 * standing as their cards stand (`useChangeMoments`); `openWorks` decides which of them the row
 * holds. Going to one shows its card the way any card is shown (`showAskInConversation`), its
 * sheet while no turn read holds it.
 */
import { changeWorkKey } from "@t3tools/client-runtime/data";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { openWorks, type OpenWork } from "@t3tools/client-runtime/zerops/work/openWorks";
import { workTitleOf } from "@t3tools/client-runtime/zerops/work/workTitle";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useCallback, useMemo } from "react";

import { useMateOfEnvironment } from "../../zerops/accountEnvironments";
import { useOpenReview } from "../../zerops/review";
import { useNamedWork } from "../../zerops/useAppWork";
import { changeCardId, showAskInConversation } from "../ask/askReveal";
import { useConversationCards } from "./conversationCards";
import { changeAnchor, changeOfAnchor, rowCardAnchors } from "./conversationCards.logic";
import { useChangeMoments, useMateGroup } from "./runResultFacts";

const NO_WORKS: ReadonlyArray<OpenWork> = [];

export function useOpenWorks(threadRef: ScopedThreadRef): {
  readonly works: ReadonlyArray<OpenWork>;
  readonly go: (work: OpenWork) => void;
} {
  const drawn = useConversationCards(scopedThreadKey(threadRef));
  const asked = useMemo(() => {
    const seen = new Set<string>();
    return drawn.anchors.flatMap((anchor) => {
      const change = changeOfAnchor(anchor);
      if (change === null || seen.has(anchor)) return [];
      seen.add(anchor);
      return [change];
    });
  }, [drawn.anchors]);
  const { processes, reader } = useChangeMoments(threadRef.environmentId, asked);
  const projectId = useMateOfEnvironment(threadRef.environmentId)?.projectId;
  const groupId = useMateGroup(projectId).groupId ?? null;
  const keys = useMemo(() => asked.map(({ repo, number }) => changeWorkKey(repo, number)), [asked]);
  const named = useNamedWork(groupId, keys);
  const works = useMemo(
    () =>
      groupId === null
        ? NO_WORKS
        : openWorks(
            asked.map((change, index) => ({
              ...change,
              title: workTitleOf(change.number, named.get(keys[index] ?? "")),
              process: processes[index] ?? null,
            })),
            reader,
          ),
    [asked, groupId, keys, named, processes, reader],
  );
  const openReview = useOpenReview();
  const go = useCallback(
    ({ repo, number }: OpenWork) => {
      if (groupId === null) return;
      const anchor = changeAnchor(repo, number);
      showAskInConversation({
        askId: changeCardId({ groupId, repository: repo, number }),
        holds: (row) => rowCardAnchors(row).includes(anchor),
        elsewhere: () => openReview({ kind: "change", groupId, repository: repo, number }),
        known: true,
      });
    },
    [groupId, openReview],
  );
  return { works, go };
}
