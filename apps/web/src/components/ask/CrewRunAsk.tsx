/**
 * A Mate's crew run ask (`crew-run` fence) as its card: the crew run's one card for its whole life
 * (`CrewRunCardView`), from the Mate's proposal — the run's title, the Mate's why, the crew it
 * starts and the limits it keeps — to how the run ended. Its press opens the run's limits right
 * here, in the conversation (`CrewRunDialog`); Start saves the goal as the crew's brief, starts the
 * crew from this conversation, which the run reports to when it ends, and tells its lead to plan
 * the goal (`crewRunTell`). The run names this card, so the card follows it (`crewRunCard`). A card
 * in a taken Board task's chapter says the run is for that task, and Start names it, where the Mate
 * keeps it (`crewRunFrom`). Its run works in the Draft its fence names, else in the conversation's
 * own open Draft, which its dialog offers main in place of (`crewRunDraftOf`).
 */
import type { ScopedThreadRef } from "@t3tools/contracts";
import {
  CREW_BRIEF_FILE,
  CREW_HOME_FILE,
  parseCrewHome,
  renderCrewHome,
} from "@t3tools/shared/crewHome";
import { type ReactNode, use, useMemo } from "react";

import { type ChapterTask, ChapterTaskContext } from "../chat/chapterTask";
import { TimelineChangesLeftCtx } from "../chat/timelineContext";
import { useServerConfigs } from "~/state/entities";
import { useCrew } from "~/zerops/crew/useCrew";
import { withBrief } from "~/zerops/crew/crewHome";
import type { UseCrewCommand } from "~/zerops/crew/useCrewCommand";
import { useMateOpenDrafts } from "~/zerops/useMateOpenDrafts";
import { useMateAppId } from "~/zerops/useTaskSession";
import { useRouter } from "@tanstack/react-router";
import { openChatWork } from "~/zerops/chatWorkLocation";
import { taskBeside } from "../zerops/board/boardAsk.logic";
import { useZeropsMate } from "~/zerops/useZeropsMates";
import { InlineButton } from "../ui/button";
import { CrewRunCardView, useCrewRunCard } from "./CrewRunCard";
import { type CrewDraftLine, crewDraftLine } from "./crewAsk.logic";
import {
  type CrewRunAsk,
  crewRunBrief,
  crewRunDraftOf,
  crewRunFrom,
  crewRunTell,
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
  // Half-written JSON is nothing to read: the card appears once the Mate finished it.
  if (isStreaming) return null;
  if (ask === null || threadRef === undefined) return children;
  return (
    // The card sits in an answer's words; it keeps its own rhythm, not the answer's paragraphs.
    <div className="chat-markdown-island my-4">
      <CrewRunAskCard ask={ask} chapter={chapter} threadRef={threadRef} />
    </div>
  );
}

/** Start's first step: the goal saved as the crew's brief, which each crewmate reads next. */
const saveGoal =
  (ask: CrewRunAsk) =>
  async (commands: UseCrewCommand): Promise<boolean> => {
    const files = await commands.readFiles();
    if (files === null) return false;
    const definition = parseCrewHome("crew", files.files).definition;
    if (definition === undefined) return false;
    const brief = crewRunBrief(ask);
    const written = renderCrewHome(withBrief(definition, brief.title, brief.text)).filter(
      (file) => file.path === CREW_HOME_FILE || file.path === CREW_BRIEF_FILE,
    );
    if (!(await commands.writeFiles({ files: written }))) return false;
    return (await commands.send({ _tag: "briefSave", apply: "nextTurn" })) !== null;
  };

function CrewRunAskCard({
  ask,
  chapter,
  threadRef,
}: {
  readonly ask: CrewRunAsk;
  /** The taken Board task whose chapter the card stands in; `null` for none. */
  readonly chapter: ChapterTask | null;
  readonly threadRef: ScopedThreadRef;
}) {
  const { environmentId } = threadRef;
  const capabilities = useServerConfigs().get(environmentId)?.environment.capabilities;
  // A client's thread is its engine conversation, which the run reports to.
  const { from, forTask } = crewRunFrom(threadRef.threadId, chapter, capabilities ?? {});
  const router = useRouter();
  const opens = taskBeside(useMateAppId(environmentId), forTask?.taskId ?? null);
  const whoLivesHere = useZeropsMate(environmentId);
  const mate = whoLivesHere.kind === "mate" ? whoLivesHere.mate : undefined;
  const openDrafts = useMateOpenDrafts(mate);
  const runsIn = crewRunDraftOf(ask.draft, openDrafts, use(TimelineChangesLeftCtx));
  // Once the card's run is on, the line says where that run works: its Draft, else the branch it
  // lands on, whatever the card would choose now.
  const run = useCrew(environmentId).snapshot?.run;
  const ours = run?.ask === ask.key ? run : undefined;
  const draft = crewDraftLine(
    ours === undefined
      ? runsIn.draft
      : ours.draft === undefined
        ? undefined
        : { repo: ours.draft.repo, number: ours.draft.number },
    openDrafts,
    ours?.lands,
  );
  const { card, dialog, ...actions } = useCrewRunCard({
    threadRef,
    ask: ask.key,
    proposal: { why: ask.why ?? null, goal: ask.goal },
    draftClosed: draft?.closed === true,
    start: {
      key: ask.key,
      from,
      ...(runsIn.draft === undefined ? {} : { draft: runsIn.draft }),
      ...(runsIn.chosen && draft !== null ? { orMain: draft.words } : {}),
      before: saveGoal(ask),
      after: crewRunTell(ask),
    },
  });
  if (card === null) return null;
  return (
    <>
      <CrewRunCardView
        {...actions}
        card={card}
        line={crewRunCardLine(
          forTask?.title ?? null,
          draft,
          opens === null
            ? undefined
            : () => {
                openChatWork(router, threadRef, {
                  groupId: opens.groupId,
                  work: { taskId: opens.taskId },
                });
              },
        )}
        title={ask.title}
      />
      {dialog}
    </>
  );
}

/**
 * A proposal's words after its limits: the Board task its run is for — its title the press that
 * opens it beside the conversation, where it is known — then where its work goes.
 */
export function crewRunCardLine(
  forTask: string | null,
  draft: CrewDraftLine | null,
  onOpenTask: (() => void) | undefined,
): ReactNode {
  const goes = draft?.words ?? null;
  if (forTask === null) return goes ?? undefined;
  const task =
    onOpenTask === undefined ? (
      `For “${forTask}”`
    ) : (
      <span>
        For “
        <InlineButton aria-label={`Open task ${forTask}`} onClick={onOpenTask} tone="plain">
          {forTask}
        </InlineButton>
        ”
      </span>
    );
  return goes === null ? (
    task
  ) : (
    <>
      {task}
      <span>{goes}</span>
    </>
  );
}
