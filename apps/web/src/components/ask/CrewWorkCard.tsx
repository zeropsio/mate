/**
 * A crew's run as its task's work card (`WorkCard`), read off the Mate's crew (`crewWorkProcess`):
 * the lead's plan with Accept, then Build with a row per piece, each question, failed check or
 * finished piece answered where it stands. Its presses are the crew engine's own commands: Accept
 * on the plan `planAccept`, an answer `answer`, Accept on a piece `land` (which accepts a piece in
 * review and adds it), Ask <builder> to fix it the failed row's own ask (`askFix` on a failed
 * check), the run's Stop in its ···, and Finish (`finish`) once every piece is in: behind ··· while
 * its lead finishes, the step itself for a crew with no lead. A piece's title opens its sheet, Open its site its copy's
 * address, and a crewmate's face, or Ask <builder> to change it with the piece named in the
 * composer, that crewmate's own conversation.
 *
 * A run the card does not draw (starting, paused, at a limit, stopped, ended) has no card here:
 * `card` is `null`, and the crew's run card stands for it.
 */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { crewWorkMenu, crewWorkProcess } from "@t3tools/client-runtime/zerops/crew/crewWork";
import { CREW_PROCESS_WORDS, CREW_RUN_PRESS } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { ProcessPress, ProcessReader } from "@t3tools/client-runtime/zerops/work/processSteps";
import type { WorkCardInput, WorkCardPlace } from "@t3tools/client-runtime/zerops/work/workCard";
import type { CrewCommand, ScopedThreadRef } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";

import { useClientSettings } from "../../hooks/useSettings";

import { useComposerDraftStore } from "~/composerDraftStore";
import { buildThreadRouteParams } from "~/threadRoutes";
import { useCrew } from "~/zerops/crew/useCrew";
import { useCrewAccess } from "~/zerops/crew/useCrewAccess";
import { useCrewCommand } from "~/zerops/crew/useCrewCommand";
import { useOpenReview } from "~/zerops/review";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { useNowMs } from "~/zerops/useNowMs";
import { useEnvironmentProjectRef } from "~/zerops/useZeropsFeeds";
import { useHqProjectPerson, zeropsMateOwnerOf } from "~/zerops/useZeropsMateOwners";
import { useZeropsMate } from "~/zerops/useZeropsMates";
import { askedDraft } from "~/zerops/useAskMate";
import { Failure } from "../ui/failure";
import { crewModePressLock } from "../zerops/crew/CrewHead.logic";
import { crewNeedActions } from "../zerops/crew/CrewRows.logic";
import { crewProcessReader } from "../zerops/crew/CrewSetupProcess.logic";
import { useCrewReader } from "../zerops/crew/useCrewReader";
import { useCrewTry } from "../zerops/crew/useCrewTry";
import { WorkCard, type WorkCardMenuItem } from "../zerops/process/WorkCard";
import { crewLandCommand } from "../zerops/review/ZeropsReview.logic";
import { crewPressFailedWords } from "./crewCard.logic";

/** The crew's run as its task's card, with its presses wired; `card` is `null` where it draws none. */
export interface CrewWork {
  readonly card: WorkCardInput | null;
  readonly reader: ProcessReader;
  readonly onPress: (press: ProcessPress) => void;
  readonly menu: ReadonlyArray<WorkCardMenuItem>;
  /** Why the last press did not take, until the next press. */
  readonly refused: string | null;
}

export function useCrewWork({
  threadRef,
  ask,
  crewId = "",
  title,
  place,
}: {
  readonly threadRef: ScopedThreadRef;
  /** The card whose run it is; `null` for the crew's current run, which no card started. */
  readonly ask: string | null;
  /** The crew whose run it is, as its feed is read; by default the Mate's crew at work. */
  readonly crewId?: string;
  /** The request's words, or the task's title in its chapter. */
  readonly title: string;
  readonly place: WorkCardPlace;
}): CrewWork {
  const { environmentId } = threadRef;
  const { snapshot, view, current } = useCrew(environmentId, crewId);
  const access = useCrewAccess(environmentId, snapshot);
  const commands = useCrewCommand(environmentId, undefined, crewId);
  const openReview = useOpenReview();
  const navigate = useNavigate();
  const whoLivesHere = useZeropsMate(environmentId);
  const mate = whoLivesHere.kind === "mate" ? whoLivesHere.mate : undefined;
  const person = useCrewReader();
  const viewerSubject = useZeropsSessionOptional()?.user?.id;
  const project = useEnvironmentProjectRef(environmentId);
  const owner = zeropsMateOwnerOf(
    useHqProjectPerson(project?.projectId ?? "")?.owner,
    viewerSubject,
  );
  const [refused, setRefused] = useState<string | null>(null);
  const run = snapshot?.run ?? null;
  // How long a row has waited moves on by the minute while the run works.
  const nowMs = useNowMs(run?.state === "running");
  const timestampFormat = useClientSettings((s) => s.timestampFormat);
  const reader = useMemo(
    () => crewProcessReader(person, nowMs, timestampFormat),
    [nowMs, person, timestampFormat],
  );
  const workingKey =
    view?.crewmates
      .filter((row) => row.working)
      .map((row) => row.crewmate.handle)
      .join("\n") ?? "";
  // A reader who may run the crew answers it and accepts its work; one who reads along watches.
  const acts = current && !access.reading && access.reach({ kind: "crew" }) === null;
  const mateName = mate?.name ?? "";
  const mateTint = mate?.tint ?? "slate";
  const mateShape = mate?.shape;
  const ownerName = owner?.name ?? "";
  const process = useMemo(() => {
    if (snapshot === null || snapshot.crew === null) return null;
    return crewWorkProcess({
      snapshot,
      ask,
      mate: { id: environmentId, name: mateName, tint: mateTint, shape: mateShape },
      owner: acts ? reader.person : { id: `owner:${environmentId}`, name: ownerName },
      working: new Set(workingKey === "" ? [] : workingKey.split("\n")),
      nowMs,
    });
  }, [
    acts,
    ask,
    environmentId,
    mateName,
    mateShape,
    mateTint,
    nowMs,
    ownerName,
    reader.person,
    snapshot,
    workingKey,
  ]);
  const card = useMemo(
    (): WorkCardInput | null => (process === null ? null : { place, title, process }),
    [place, process, title],
  );
  // Open its site: the copy of the piece waiting longest for the person's Accept.
  const reviewing =
    process?.at === "building"
      ? process.pieces?.find((piece) => piece.state === "review")
      : undefined;
  const tries = useCrewTry(environmentId, reviewing?.builder.id ?? null);

  const send = (command: CrewCommand) => {
    setRefused(null);
    void commands.send(command).then((result) => {
      if (result === null) setRefused(crewPressFailedWords(commands.lastFailure()));
    });
  };
  /** A crewmate's own conversation, with `ask` left in its composer where given. */
  const openConversation = (handle: string | undefined, ask?: string) => {
    const chat = view?.crewmates.find((row) => row.crewmate.handle === handle)?.shell?.id;
    if (chat === undefined) return;
    const ref = scopeThreadRef(environmentId, chat);
    if (ask !== undefined) {
      const drafts = useComposerDraftStore.getState();
      drafts.setPrompt(ref, askedDraft(drafts.getComposerDraft(ref)?.prompt, ask));
    }
    void navigate({ to: "/$environmentId/$threadId", params: buildThreadRouteParams(ref) });
  };
  const onPress = (press: ProcessPress) => {
    if (snapshot === null) return;
    const taskOf = (id: string | undefined) => snapshot.board.tasks.find((task) => task.id === id);
    switch (press.act) {
      case "accept-plan": {
        const proposed = (process?.at === "plan" ? process.pieces : []).map(({ id }) => id);
        const [first, ...rest] = proposed;
        if (first !== undefined) send({ _tag: "planAccept", taskIds: [first, ...rest] });
        return;
      }
      case "answer": {
        const row = snapshot.attention.find((need) => need.id === press.target);
        const text = press.choice?.trim() ?? "";
        if (row?.handle == null || text.length === 0) return;
        send({ _tag: "answer", handle: row.handle, taskId: row.taskId, text });
        return;
      }
      case "ask-to-fix": {
        const task = taskOf(press.target);
        if (task === undefined) return;
        const need = snapshot.attention.find((row) => row.taskId === task.id);
        const fix =
          need === undefined
            ? undefined
            : crewNeedActions(need, snapshot, mateName).find((action) => action.kind === "command");
        // A piece that stopped with nothing on the crew's rows queues again.
        send(fix?.kind === "command" ? fix.command : { _tag: "taskRetry", taskId: task.id });
        return;
      }
      case "accept-piece": {
        const task = taskOf(press.target);
        if (task !== undefined) send(crewLandCommand(task));
        return;
      }
      case "open-piece":
        if (press.target !== undefined)
          openReview({ kind: "crew-task", environmentId, taskId: press.target });
        return;
      case "open-piece-site": {
        const task = taskOf(press.target);
        if (tries !== null && task?.owner === reviewing?.builder.id) tries.press();
        else if (press.target !== undefined)
          openReview({ kind: "crew-task", environmentId, taskId: press.target });
        return;
      }
      case "ask-to-change": {
        const task = taskOf(press.target);
        if (task !== undefined)
          openConversation(task.owner, CREW_PROCESS_WORDS.changeAbout(task.title));
        return;
      }
      case "open-conversation":
        openConversation(press.target);
        return;
      case "finish-run":
        if (run !== null) send({ _tag: "finish", runId: run.id });
        return;
      default:
        return;
    }
  };
  const menu: ReadonlyArray<WorkCardMenuItem> =
    run === null
      ? []
      : crewWorkMenu(process, {
          stop: crewModePressLock("stop", run, access) === null && !access.reading,
          finish: acts,
        }).map((item) =>
          item === "stop"
            ? { label: CREW_RUN_PRESS.stop, onSelect: () => send({ _tag: "stop", runId: run.id }) }
            : {
                label: CREW_PROCESS_WORDS.finishRun,
                onSelect: () => send({ _tag: "finish", runId: run.id }),
              },
        );
  return { card, reader, onPress, menu, refused };
}

/** The work card `useCrewWork` reads, with why its last press did not take under it. */
export function CrewWorkCard({
  work,
  card,
}: {
  readonly work: CrewWork;
  /** `work.card`, once it draws one. */
  readonly card: WorkCardInput;
}) {
  return (
    <div className="grid gap-2">
      <WorkCard card={card} menu={work.menu} onPress={work.onPress} reader={work.reader} />
      {work.refused === null ? null : <Failure cause={work.refused} role="alert" size="line" />}
    </div>
  );
}
