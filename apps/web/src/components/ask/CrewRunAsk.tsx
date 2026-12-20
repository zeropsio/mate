/**
 * A Mate's crew run ask (`crew-run` fence) as its task's lifecycle card (`CrewRunChangeCard`): the
 * task in its goal's own words, the Mate's crew offered for it with what this task may use, and
 * one press, Start with <crew>, with Edit crew (that crew in the Crew tab) beside it and the Mate
 * alone behind ···; Start with saves the goal as the crew's brief and starts the crew on it
 * from this conversation, which the run reports to when it ends. The run names this card, so the
 * card follows it in place (`crewRunCard`) to how it ended. A card in a taken Board task's chapter
 * is that task's, and Start names it, or the taken task its fence names (`useCrewCardTask`). It is for the crew its fence names, and with
 * several crews and none named the person picks on the card (`crewRunCrewOf`).
 */
import {
  CREW_TASK_WORDS,
  crewAloneWord,
  crewLandingAsk,
  crewShipAsk,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import { crewStartHeld } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { type ReactNode, use, useMemo, useState } from "react";

import { type ChapterTask, ChapterTaskContext, WordsItemContext } from "../chat/chapterTask";
import { TimelineChangesLeftCtx } from "../chat/timelineContext";
import { useCrew, useCrewOfRunAsk } from "~/zerops/crew/useCrew";
import { useCrewLandingRead } from "~/zerops/crew/useCrewLandingRead";
import { useCrewCardTask } from "~/zerops/crew/crewCardTask";
import { useMateOpenDrafts } from "~/zerops/useMateOpenDrafts";
import { useZeropsMate } from "~/zerops/useZeropsMates";
import { CrewRunChangeCard, useCrewRunCard, useCrewTaskCardHold } from "./CrewRunCard";
import { SightedCard } from "./SightedCard";
import { TaskHeadWays, type TaskWaysRead } from "../zerops/TaskHeadWays";
import { crewTaskCardId } from "../chat/conversationCards.logic";
import {
  editStandingCrew,
  saveCrewGoal,
  useCrewCardAsk,
  useCrewCardNotNow,
  useCrewRunOffer,
  useCrewTaskFrame,
} from "./useCrewTaskCard";
import { crewDraftLine } from "./crewAsk.logic";
import { crewRunBase } from "@t3tools/client-runtime/zerops/crew/crewRunBase";
import {
  type CrewRunAsk,
  crewCardCrew,
  crewRunBrief,
  crewRunFrom,
  parseCrewRunAsk,
} from "./crewRunAsk.logic";

/** A fence's card once its words are whole; words that give the crew no work stay the code they are. */
export function CrewRunAskFence({
  code,
  isStreaming,
  threadRef,
  children,
}: {
  readonly code: string;
  readonly isStreaming: boolean;
  readonly threadRef: ScopedThreadRef | undefined;
  readonly children: ReactNode;
}) {
  const ask = useMemo(() => (isStreaming ? null : parseCrewRunAsk(code)), [code, isStreaming]);
  const chapter = use(ChapterTaskContext);
  const item = use(WordsItemContext);
  // Half-written JSON is nothing to read: the card appears once the Mate finished it.
  if (isStreaming) return null;
  if (ask === null || threadRef === undefined) return children;
  return (
    // The card sits in an answer's words; it keeps its own rhythm, not the answer's paragraphs.
    <div className="chat-markdown-island my-4">
      {/* Found by its key where a crew's task is shown (`crewTaskCardOf`). */}
      <SightedCard cardId={crewTaskCardId(ask.key)}>
        <CrewRunAskCard ask={ask} chapter={chapter} item={item} threadRef={threadRef} />
      </SightedCard>
    </div>
  );
}

function CrewRunAskCard({
  ask,
  chapter,
  item,
  threadRef,
}: {
  readonly ask: CrewRunAsk;
  /** The taken Board task whose chapter the card stands in; `null` for none. */
  readonly chapter: ChapterTask | null;
  readonly threadRef: ScopedThreadRef;
  /** The conversation's item the card stands in (`WordsItemContext`). */
  readonly item: string | null;
}) {
  const { environmentId } = threadRef;
  // A client's thread is its engine conversation, which the run reports to.
  const task = useCrewCardTask(environmentId, threadRef.threadId, ask.task, chapter);
  const from = crewRunFrom(threadRef.threadId, task, item);
  const whoLivesHere = useZeropsMate(environmentId);
  const mate = whoLivesHere.kind === "mate" ? whoLivesHere.mate : undefined;
  const openDrafts = useMateOpenDrafts(mate);
  const runsIn = crewRunBase(ask.draft, openDrafts, use(TimelineChangesLeftCtx));
  // The crew it is for: the one that holds it, else the one it offers (picked on it, its fence's,
  // else the one it can only be). A card a crew took is never an offer again.
  const [picked, setPicked] = useState<string | null>(null);
  const held = useCrewTaskCardHold(environmentId, {
    key: ask.key,
    crew: crewCardCrew(ask.crew),
    item,
  });
  const offered = useCrewOfRunAsk(environmentId, ask, picked);
  const offers = held.hold.kind === "offer";
  // Its start waits up next: the crew it offered stands on it, behind the crew whose turn it is.
  const upNext = held.hold.kind === "upNext" ? { behind: held.hold.behind } : null;
  // Its start waited, and could not begin when its turn came: that crew is offered again, saying so.
  const missed = held.hold.kind === "missed";
  const crewId = offers ? offered.feed : held.feed;
  const pick = offers && offered.crew.kind === "pick" ? offered.crew.crews : undefined;
  const shown = useCrew(environmentId, crewId).snapshot;
  const run = shown?.run;
  const ours = run?.ask === ask.key ? run : undefined;
  const draft = crewDraftLine(
    ours === undefined
      ? runsIn.draft
      : ours.draft === undefined
        ? undefined
        : { number: ours.draft.number },
    openDrafts,
    ours?.lands,
  );
  const { card, dialog, refused, ...actions } = useCrewRunCard({
    threadRef,
    crewId,
    picks: pick !== undefined,
    ask: ask.key,
    proposal: { why: ask.why ?? null, goal: ask.goal },
    draftClosed: draft?.closed === true,
    start: {
      key: ask.key,
      from,
      ...(runsIn.draft === undefined ? {} : { draft: runsIn.draft }),
      before: saveCrewGoal(ask),
      after: null,
    },
  });
  const offer = useCrewRunOffer({
    environmentId,
    crewId,
    ask,
    from,
    draft: runsIn.draft,
    where: draft,
  });
  const frame = useCrewTaskFrame(environmentId);
  // What the card asks of its Mate here: the crew's last work shipped, so it can start on main.
  const mateAsk = useCrewCardAsk(threadRef, frame.mate.name);
  // Put off with the Mate alone: the card settles to its row and offers nothing.
  const putOffKey = `${environmentId}:${ask.key}`;
  const putOff = useCrewCardNotNow((state) => state.put.has(putOffKey));
  // Proposed again in a later answer, nobody having started it: it settles to its row.
  const proposedAgain = held.hold.kind === "proposedAgain";
  // What its start waits on the Mate for, as the crew says it before any press.
  const startHeld = proposedAgain
    ? null
    : crewStartHeld(shown, ask.key, runsIn.draft !== undefined);
  useCrewLandingRead(
    environmentId,
    shown?.crewId,
    startHeld?.kind === "offMain" ? startHeld.refusal : null,
  );
  const drawn = (taskWays: TaskWaysRead | undefined) => (
    <CrewRunChangeCard
      {...actions}
      taskWays={taskWays}
      card={card}
      frame={frame}
      onPropose={(act) => {
        if (act.kind === "use") offer.start();
        if (act.kind === "pick") setPicked(act.crewId);
        // The crew offered, as it stands, in the Crew tab.
        if (act.kind === "edit" && shown?.crewId !== undefined)
          editStandingCrew(threadRef, shown.crewId);
        if (act.kind === "alone") useCrewCardNotNow.getState().putOff(putOffKey);
        if (act.kind === "ship") mateAsk.ask(crewShipAsk(act.refusal));
        if (act.kind === "move") mateAsk.ask(crewLandingAsk(act.refusal));
      }}
      pick={pick}
      pressed={offer.pressed}
      proposal={offers || upNext !== null || missed ? offer.proposal : null}
      upNext={upNext}
      missed={missed}
      putOff={
        proposedAgain
          ? CREW_TASK_WORDS.proposedAgain
          : offers && putOff
            ? crewAloneWord(frame.mate.name)
            : null
      }
      // What the crew holds the start on is said with its press: a press it refused adds nothing.
      refused={startHeld === null ? (offer.refused ?? mateAsk.refused ?? refused) : mateAsk.refused}
      removed={held.removed}
      held={startHeld}
      // A task taken from the Board keeps its own title; a chat's is its goal's first words.
      title={chapter?.title ?? offer.title}
      task={{
        key: `${environmentId}:${ask.key}`,
        chapterTask: chapter?.taskId ?? null,
        brief: crewRunBrief(ask).text,
      }}
    />
  );
  return (
    <>
      {/* In a taken Board task's chapter it is that task's one card: the task's ways are its. */}
      {chapter === null ? (
        drawn(undefined)
      ) : (
        <TaskHeadWays
          conversationId={threadRef.threadId}
          environmentId={environmentId}
          task={chapter.source}
          taskId={chapter.taskId}
        >
          {drawn}
        </TaskHeadWays>
      )}
      {dialog}
    </>
  );
}
