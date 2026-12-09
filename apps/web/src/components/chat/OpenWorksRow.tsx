/**
 * The quiet row of open works above the composer (`openWorks`): a token per work this conversation's
 * cards hold short of Live, its stop's glyph, `#N` in its stop's ink, its title and where it stands.
 * A press takes the person to the work's card the way any card is shown (`showAskInConversation`),
 * its sheet while no turn read holds it. The works are the ones the conversation's list drew
 * (`useConversationCards`), standing as their cards stand (`useChangeMoments`).
 */
import { changeWorkKey } from "@t3tools/client-runtime/data";
import { openWorks } from "@t3tools/client-runtime/zerops/work/openWorks";
import { workTitleOf } from "@t3tools/client-runtime/zerops/work/workTitle";
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useMemo } from "react";

import { Button } from "~/components/ui/button";
import { StopGlyph, stopInk, type StopIndex } from "~/components/ui/stops";
import { cn } from "~/lib/utils";
import { useOpenReview } from "../../zerops/review";
import { useNamedWork } from "../../zerops/useAppWork";
import { changeCardId, showAskInConversation } from "../ask/askReveal";
import { useConversationCards } from "./conversationCards";
import { changeAnchor, changeOfAnchor, rowCardAnchors } from "./conversationCards.logic";
import { useChangeMoments, useMateGroup } from "./runResultFacts";
import { useMateOfEnvironment } from "../../zerops/accountEnvironments";

const glyphStop = (stop: number): StopIndex => Math.min(4, Math.max(1, stop)) as StopIndex;

export function OpenWorksRow({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const drawn = useConversationCards(scopedThreadKey(threadRef));
  // Each work once, where the conversation first drew its card.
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
      openWorks(
        asked.map((change, index) => ({
          ...change,
          title: workTitleOf(change.number, named.get(keys[index] ?? "")),
          process: processes[index] ?? null,
        })),
        reader,
      ),
    [asked, keys, named, processes, reader],
  );
  const openReview = useOpenReview();
  if (works.length === 0 || groupId === null) return null;
  const go = (repo: string, number: number) => {
    const anchor = changeAnchor(repo, number);
    showAskInConversation({
      askId: changeCardId({ groupId, repository: repo, number }),
      holds: (row) => rowCardAnchors(row).includes(anchor),
      elsewhere: () => openReview({ kind: "change", groupId, repository: repo, number }),
      known: true,
    });
  };
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden" data-open-works="">
      {works.map(({ repo, number, title, standing }) => {
        const stop = glyphStop(standing.stop);
        const tone = standing.tone === "failed" ? "failed" : "own";
        return (
          <Button
            className="pointer-events-auto h-7 min-w-0 shrink gap-1.5 px-2 font-normal"
            data-open-work={number}
            key={`${repo}#${String(number)}`}
            onClick={() => go(repo, number)}
            size="sm"
            variant="ghost-muted"
          >
            <StopGlyph label={standing.stopName} stop={stop} tone={tone} waits={standing.waits} />
            <span className={cn("shrink-0 font-semibold tabular-nums", stopInk(stop, tone))}>
              {`#${String(number)}`}
            </span>
            <span className="min-w-0 truncate text-foreground">{title}</span>
            <span className="hidden min-w-0 shrink-[2] truncate text-muted-foreground sm:inline">
              {`· ${standing.word}`}
            </span>
          </Button>
        );
      })}
    </div>
  );
}
