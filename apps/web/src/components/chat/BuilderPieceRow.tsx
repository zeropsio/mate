/**
 * A builder's piece in its own conversation, read from the crew's board the conversation carries
 * (`CrewTimelineContext`). Its Work counts the seconds while it builds.
 *
 * - One the person's message opened (`builderPieceProcess`) stands under the turn that message
 *   began: Work by the builder, its check on the builder's part, then Open a Draft by the Mate — a
 *   builder opens no Draft. Its ··· holds Drop it (the crew's `discard`) until it lands, for a
 *   reader the crew's door lets. Once the Mate's open Draft carries it (`pieceDraft`), that Draft
 *   is its card (`ChangeWorkCard`): numbered, its Accept, the Draft's site and "Ask <builder> to
 *   change it" there.
 * - One it was handed (`handedPieceProcess`) stands at its chapter's foot as its own card: Work by
 *   the builder, then the person's Review. Its title opens its sheet; Accept adds it to the task's
 *   work (`land`), Open its site opens its sheet, and Ask <builder> to change it leaves the piece
 *   named in this conversation's composer.
 */
import {
  builderPieceBuilds,
  builderPiecePart,
  builderPieceProcess,
  handedPieceProcess,
  pieceDraft,
} from "@t3tools/client-runtime/zerops/crew/builderWork";
import {
  CREW_PROCESS_WORDS,
  CREW_ROW_VERBS,
  crewTaskName,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { ProcessPress, ProcessReader } from "@t3tools/client-runtime/zerops/work/processSteps";
import { workReading, type WorkReading } from "@t3tools/client-runtime/data/projections/work";
import { CREW_FINISHED_TASK_STATES, type CrewCommand } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { use, useMemo, useState } from "react";

import { useComposerDraftStore } from "../../composerDraftStore";
import { formatDayAwareTimestamp } from "../../timestampFormat";
import { useAccountOrgId, useProjection } from "../../zerops/accountData";
import { useOpenReview } from "../../zerops/review";
import { askedDraft } from "../../zerops/useAskMate";
import { useHqPersonNames } from "../../zerops/useZeropsMateOwners";
import { useZeropsSessionOptional } from "../../zerops/sessionContext";
import { zeropsMateAt } from "../../zerops/mateIdentities";
import { useZeropsMateDirectory } from "../../zerops/useZeropsMates";
import { useCrewValue } from "../../zerops/crew/useCrew";
import { useCrewAccess } from "../../zerops/crew/useCrewAccess";
import { useCrewCommand } from "../../zerops/crew/useCrewCommand";
import { useHeldHqAppDetail } from "../../zerops/useHqAppDetail";
import { useSecondsNowMs } from "../../zerops/useNowMs";
import { CrewTimelineContext } from "../zerops/crew/CrewTaskCard";
import { WorkCard, type WorkCardMenuItem } from "../zerops/process/WorkCard";
import { crewLandCommand } from "../zerops/review/ZeropsReview.logic";
import { ChangeWorkCard } from "./ChangeWorkCard";
import type { MessagesTimelineRow } from "./MessagesTimeline.logic";
import { changeRow } from "./runResult.logic";
import { useRunMate } from "./runResultFacts";
import { TEXT_EDGE_OUT } from "./runTray";

const NO_WORK = Atom.make<WorkReading | undefined>(undefined);

export function BuilderPieceRow({
  row: piece,
}: {
  readonly row: Extract<MessagesTimelineRow, { kind: "builder-piece" }>;
}) {
  const crew = use(CrewTimelineContext);
  const { row, environmentId, projectId, groupId } = useRunMate();
  const directory = useZeropsMateDirectory();
  const session = useZeropsSessionOptional();
  const person = useHqPersonNames(session?.activeOrganization?.id);
  const commands = useCrewCommand(environmentId);
  const openReview = useOpenReview();
  const [mounted] = useState(() => Date.now());
  const task = crew?.tasks.find((entry) => entry.id === piece.taskId);
  const handed = task !== undefined && task.direct !== true;
  const timestampFormat = row?.timestampFormat ?? "locale";
  const userId = session?.user?.id;
  const you = useMemo(
    () => ({
      id: userId ?? "",
      name: (userId === undefined ? undefined : person(userId)) ?? "You",
    }),
    [person, userId],
  );
  const reader = useMemo<ProcessReader>(
    () => ({
      person: you,
      now: mounted,
      clock: (iso) => formatDayAwareTimestamp(iso, timestampFormat),
    }),
    [mounted, timestampFormat, you],
  );
  const who = environmentId === null ? null : zeropsMateAt(directory, environmentId);
  const mate = who?.kind === "mate" ? who.mate : null;
  const builder = crew?.crewmate.profile ?? null;
  // Work's time moves on by the second while the piece builds.
  const nowMs = useSecondsNowMs(task !== undefined && builderPieceBuilds(task));
  const open = task !== undefined && !CREW_FINISHED_TASK_STATES.has(task.state);
  const { snapshot } = useCrewValue(environmentId);
  const door = useCrewAccess(environmentId, snapshot);
  // The Mate's open Draft that carries its own piece, as the conversation holds its application.
  const openDrafts = useHeldHqAppDetail(groupId ?? null).openChanges;
  const draft =
    task === undefined || handed || projectId === undefined || openDrafts === undefined
      ? undefined
      : pieceDraft(task, projectId, openDrafts);
  // The Draft's work as HQ reads it for the reader (`workReading`).
  const orgId = useAccountOrgId();
  const reading = useProjection(
    workReading,
    orgId === null || groupId === undefined || projectId === undefined || draft === undefined
      ? null
      : {
          orgId,
          appId: groupId,
          mateProjectId: projectId,
          changes: [{ repo: draft.repo, number: draft.number }],
          userId,
          viewer: session?.activeOrganization ?? undefined,
        },
    NO_WORK,
  );
  const piecePart = useMemo(
    () => (task === undefined || builder === null ? null : builderPiecePart(task, builder, nowMs)),
    [builder, nowMs, task],
  );
  // The Draft's moment, its build the piece's.
  const builtMs = piecePart?.tookMs;
  const drafted = useMemo(
    () =>
      draft === undefined || reading === undefined || groupId === undefined
        ? undefined
        : changeRow(
            { repository: draft.repo, number: draft.number },
            { groupId, reading, clock: reader.clock },
            builtMs,
          )?.change,
    [builtMs, draft, groupId, reader.clock, reading],
  );
  const mateOf = useMemo(
    () =>
      mate === null
        ? null
        : {
            id: mate.projectId ?? mate.name,
            name: mate.name,
            tint: mate.tint,
            shape: mate.shape,
          },
    [mate],
  );
  const carried = useMemo(
    () => (piecePart === null ? undefined : { part: piecePart.part }),
    [piecePart],
  );
  if (task === undefined || builder === null) return null;
  if (handed) {
    const openSheet = () => {
      if (environmentId !== null) openReview({ kind: "crew-task", environmentId, taskId: task.id });
    };
    const onPress = (press: ProcessPress) => {
      switch (press.act) {
        case "accept-piece":
          void commands.send(crewLandCommand(task));
          return;
        case "open-piece-site":
          openSheet();
          return;
        case "ask-to-change": {
          const threadRef = row?.threadRef ?? null;
          if (threadRef === null) return;
          const drafts = useComposerDraftStore.getState();
          drafts.setPrompt(
            threadRef,
            askedDraft(
              drafts.getComposerDraft(threadRef)?.prompt,
              CREW_PROCESS_WORDS.changeAbout(task.title),
            ),
          );
          return;
        }
        default:
          return;
      }
    };
    const card = {
      // Named as the Mate's card names the piece.
      title: crewTaskName(task.title),
      process: handedPieceProcess({
        task,
        builder: { id: builder.handle, name: builder.displayName, tint: builder.tint },
        owner: you,
        nowMs,
      }),
    };
    return (
      <div className={TEXT_EDGE_OUT}>
        <WorkCard card={card} onOpen={openSheet} onPress={onPress} reader={reader} />
      </div>
    );
  }
  if (mate === null || mateOf === null) return null;
  if (drafted !== undefined && carried !== undefined)
    return (
      <div className={TEXT_EDGE_OUT}>
        <ChangeWorkCard
          change={drafted}
          folded={false}
          inChapter={false}
          mateProjectId={projectId}
          piece={carried}
        />
      </div>
    );
  const drop: CrewCommand = { _tag: "discard", taskId: task.id };
  const menu: ReadonlyArray<WorkCardMenuItem> =
    open && !door.reading && door.command(drop) === null
      ? [{ label: CREW_ROW_VERBS.dropIt, onSelect: () => void commands.send(drop) }]
      : [];
  const card = {
    place: "chat" as const,
    title: task.title,
    process: builderPieceProcess({ task, builder, mate: mateOf, owner: you, nowMs }),
  };
  return (
    <div className={TEXT_EDGE_OUT}>
      <WorkCard card={card} menu={menu} reader={reader} />
    </div>
  );
}
