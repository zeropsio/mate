/**
 * The Mate's work in this conversation that no Draft holds yet (`draftlessWorkCards`): a card per
 * work line HQ reports, under the turn that began it. Under a taken task's heading it is that
 * chapter's card, called by the task. While the Mate's turn runs it is being built;
 * once the Mate stops, "Ask <Mate> to open a Draft" sends the Mate that request. Drop, in the card's
 * ··· from the start and in its block once the Mate stops, writes the request to discard it into
 * the composer, unsent: no operation drops work a Draft does not hold.
 */
import { changePressWords } from "@t3tools/client-runtime/zerops";
import { WORK_CARD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import type { ProcessPress, ProcessReader } from "@t3tools/client-runtime/zerops/work/processSteps";
import { draftlessWorkCards } from "@t3tools/client-runtime/zerops/work/workCard";
import { useMemo, useState } from "react";

import { formatDayAwareTimestamp } from "../../timestampFormat";
import { useAskMate } from "../../zerops/useAskMate";
import { useHqPersonNames } from "../../zerops/useZeropsMateOwners";
import { useZeropsSessionOptional } from "../../zerops/sessionContext";
import { SightedCard } from "../ask/SightedCard";
import { WorkCard } from "../zerops/process/WorkCard";
import { draftlessCardId } from "./conversationCards.logic";
import type { MessagesTimelineRow } from "./MessagesTimeline.logic";
import { useChatDraftlessWork, useRunMate } from "./runResultFacts";
import { TEXT_EDGE_OUT } from "./runTray";
import { cn } from "~/lib/utils";

export function DraftlessWorkRow({
  row: draftless,
}: {
  readonly row: Extract<MessagesTimelineRow, { kind: "draftless-work" }>;
}) {
  const { row, projectId } = useRunMate();
  const threadId = row?.threadRef?.threadId;
  const lines = useChatDraftlessWork(projectId, threadId);
  const session = useZeropsSessionOptional();
  const person = useHqPersonNames(session?.activeOrganization?.id);
  const askMate = useAskMate();
  const [now] = useState(() => Date.now());
  const speaker = row?.speaker;
  // A taken task's work is called by the task, never by the first line of its brief.
  const title = draftless.chapterTitle ?? draftless.title;
  const timestampFormat = row?.timestampFormat ?? "locale";
  const userId = session?.user?.id;
  const you = useMemo(
    () => ({
      id: userId ?? "",
      name: (userId === undefined ? undefined : person(userId)) ?? "You",
    }),
    [person, userId],
  );
  const cards = useMemo(
    () =>
      threadId === undefined
        ? []
        : draftlessWorkCards({
            mate: {
              id: projectId ?? speaker?.name ?? "",
              name: speaker?.name ?? "",
              tint: speaker?.tint ?? "slate",
              shape: speaker?.shape,
            },
            owner: you,
            lines,
            conversationId: threadId,
            place: draftless.chapterTitle === undefined ? "chat" : "chapter",
            title,
            running: draftless.running,
          }),
    [draftless.chapterTitle, draftless.running, lines, projectId, speaker, threadId, title, you],
  );
  const reader = useMemo<ProcessReader>(
    () => ({ person: you, now, clock: (iso) => formatDayAwareTimestamp(iso, timestampFormat) }),
    [now, timestampFormat, you],
  );
  if (cards.length === 0) return null;
  const drop = () => askMate(projectId, WORK_CARD_WORDS.dropAsk(title), { send: false, threadId });
  const onPress = (press: ProcessPress) => {
    if (press.act === "ask-to-open-draft")
      askMate(projectId, WORK_CARD_WORDS.openDraftAsk(title), { threadId });
    else if (press.act === "drop") drop();
  };
  const menu = [{ label: changePressWords("drop").label, onSelect: drop }];
  return (
    <div className={cn(TEXT_EDGE_OUT, "grid gap-3")}>
      {cards.map(({ line, card }) => (
        <SightedCard cardId={draftlessCardId(line)} key={draftlessCardId(line)}>
          <WorkCard card={card} menu={menu} onPress={onPress} reader={reader} />
        </SightedCard>
      ))}
    </div>
  );
}
