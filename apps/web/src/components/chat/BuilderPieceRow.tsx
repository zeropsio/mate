/**
 * A builder's piece in its own conversation, read from the crew's board the conversation carries
 * (`CrewTimelineContext`). Its time counts the seconds while it builds.
 *
 * - One the person's message opened (`builderPieceProcess`) is the Mate's work, so it is the change
 *   card (`ChangeCard`) under the turn that message began: at Draft with its seat's mark where a Draft's `#N` will stand, its line
 *   the builder at work, its check on the builder's part, then the Mate opening its Draft; its
 *   head opens the piece's sheet. Once the Mate's open Draft carries it (`pieceDraft`), that Draft
 *   is its card (`ChangeWorkCard`), named after its builder.
 * - One it was handed (`handedPieceProcess`) is a piece of its crew's run: at its chapter's foot,
 *   the conversation's card with its builder's face, its title (which opens its sheet), one line of
 *   where it stands, and Accept, which adds it to the task's work (`land`), where it waits on a
 *   reader who may run the crew. Stopped, it says why and offers its way on as the crew's card
 *   says them (`CrewRunPiece`): Ask its builder to try again.
 */
import { useNowMs } from "~/zerops/useNowMs";
import {
  builderPieceBuilds,
  builderPiecePart,
  crewAcceptWaits,
  builderPieceProcess,
  handedPieceProcess,
  pieceDraft,
} from "@t3tools/client-runtime/zerops/crew/builderWork";
import {
  CREW_PROCESS_WORDS,
  crewAcceptWaitsWords,
  crewTaskName,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import { STOPPED_WORD, WORK_PRESS_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import type {
  PieceProcess,
  ProcessReader,
  WorkProcess,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import { crewPieceOrdinal } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { crewPulseWho } from "@t3tools/client-runtime/zerops/crew/crewPulse";
import { workReading, type WorkReading } from "@t3tools/client-runtime/data/projections/work";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { Atom } from "effect/reactivity";
import { use, useMemo, useState } from "react";

import { formatDayAwareTimestamp } from "../../timestampFormat";
import { useAccountOrgId, useProjection } from "../../zerops/accountData";
import { useProjectName } from "../../zerops/projectDoor";
import { useOpenReview } from "../../zerops/review";
import { writePieceChangeAsk } from "../../zerops/useCrewTaskSheet";
import { useEnvironmentProjectRef } from "../../zerops/useZeropsFeeds";
import {
  useHqPersonNames,
  useHqProjectPerson,
  zeropsMateOwnerOf,
} from "../../zerops/useZeropsMateOwners";
import { useZeropsSessionOptional } from "../../zerops/sessionContext";
import { zeropsMateAt } from "../../zerops/mateIdentities";
import { useZeropsMateDirectory } from "../../zerops/useZeropsMates";
import { useCrewValue } from "../../zerops/crew/useCrew";
import { type CrewPieceStopped, CrewStoppedPiece } from "../ask/CrewRunCard";
import { useCrewAccess } from "../../zerops/crew/useCrewAccess";
import { useCrewCommand } from "../../zerops/crew/useCrewCommand";
import { useHeldHqAppDetail } from "../../zerops/useHqAppDetail";
import { useSecondsNowMs } from "../../zerops/useNowMs";
import { ConversationCard } from "../ask/AskCard";
import { Button, InlineButton } from "../ui/button";
import { Card } from "../ui/card";
import { Chip } from "../ui/chip";
import { Text } from "../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { CrewFace } from "../zerops/crew/CrewFace";
import { CrewTimelineContext } from "../zerops/crew/CrewTaskCard";
import { ChangeCard } from "../zerops/process/ChangeCard";
import { crewLandCommand } from "../zerops/review/ZeropsReview.logic";
import { ChangeWorkCard } from "./ChangeWorkCard";
import type { MessagesTimelineRow } from "./MessagesTimeline.logic";
import { changeRow } from "./runResult.logic";
import { useRunMate } from "./runResultFacts";
import { TEXT_EDGE_OUT } from "./runTray";

const NO_WORK = Atom.make<WorkReading | undefined>(undefined);

/** Its Mate where the directory has not named it yet. */
const MATE_FALLBACK = "its Mate";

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
  // The conversation's own crew, pressed by name: a press naming none reaches the Mate's first.
  const crewId = crew?.crewId ?? "";
  const commands = useCrewCommand(environmentId, undefined, crewId);
  const openReview = useOpenReview();
  const mounted = useNowMs(false);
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
  const { snapshot, view } = useCrewValue(environmentId, crewId);
  // Who of the crew has a turn running, as its pulse says: only they build anything now.
  const pulseWho = snapshot === null ? null : crewPulseWho(snapshot);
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
          changes: [draft.number],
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
        : changeRow({ number: draft.number }, { groupId, reading, clock: reader.clock }, builtMs)
            ?.change,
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
  const appName = useProjectName(groupId);
  // The Mate's owner, whose Accept a piece waits for where this reader reads along.
  const project = useEnvironmentProjectRef(environmentId);
  const owner = zeropsMateOwnerOf(useHqProjectPerson(project?.projectId ?? "")?.owner, userId);
  if (task === undefined || builder === null || environmentId === null) return null;
  const openSheet = () => openReview({ kind: "crew-task", environmentId, crewId, taskId: task.id });
  if (handed) {
    // Whoever may run the crew accepts its pieces; one who reads along watches.
    const land = crewLandCommand(task);
    const acts = !door.reading && door.command(land) === null;
    const process = handedPieceProcess({
      task,
      builder: { id: builder.handle, name: builder.displayName, tint: builder.tint },
      owner: you,
      nowMs,
      crew: snapshot,
      mate: mate?.name ?? MATE_FALLBACK,
      heldForUpdate: builder.heldForUpdate === true,
      working: pulseWho === null ? null : pulseWho.has(builder.handle),
    });
    const card = (stopped: CrewPieceStopped | null) => (
      <HandedPieceCard
        acts={acts}
        acceptWaits={(() => {
          if (view === null) return null;
          const waits = crewAcceptWaits(
            task,
            view.crewmates.map((row) => ({
              handle: row.crewmate.handle,
              name: row.crewmate.displayName,
              working: row.working,
            })),
          );
          return waits === null ? null : crewAcceptWaitsWords(waits);
        })()}
        onAccept={() => void commands.send(land)}
        // The piece's builder is this conversation's: the ask is written into its composer.
        onChange={() => {
          const threadRef = row?.threadRef ?? null;
          if (threadRef !== null) writePieceChangeAsk(threadRef, task.title);
        }}
        onOpen={openSheet}
        ordinal={
          snapshot === null ? null : crewPieceOrdinal(snapshot.board.tasks, snapshot.run, task.id)
        }
        doneAt={task.landedAt === null ? null : reader.clock(task.landedAt)}
        process={process}
        owner={owner?.name ?? null}
        stopped={stopped}
        // Named as the Mate's card names the piece.
        title={crewTaskName(task.title)}
      />
    );
    return (
      <div className={TEXT_EDGE_OUT}>
        {process.at === "stopped" ? (
          <CrewStoppedPiece run={{ environmentId, crewId }} taskId={task.id}>
            {card}
          </CrewStoppedPiece>
        ) : (
          card(null)
        )}
      </div>
    );
  }
  if (mate === null || mateOf === null) return null;
  if (drafted !== undefined && carried !== undefined)
    return (
      <div className={TEXT_EDGE_OUT}>
        <ChangeWorkCard change={drafted} folded={false} mateProjectId={projectId} piece={carried} />
      </div>
    );
  return (
    <div className={TEXT_EDGE_OUT}>
      <OwnPieceCard
        app={appName ?? ""}
        onOpen={openSheet}
        process={builderPieceProcess({ task, builder, mate: mateOf, owner: you, nowMs })}
        reader={reader}
        title={task.title}
      />
    </div>
  );
}

const NO_PRESS = () => {};

/** A builder's own piece before a Draft carries it: the change card with no number yet, minimised by hand. */
function OwnPieceCard({
  process,
  reader,
  title,
  app,
  onOpen,
}: {
  readonly process: WorkProcess;
  readonly reader: ProcessReader;
  readonly title: string;
  readonly app: string;
  readonly onOpen: () => void;
}) {
  const [minimised, setMinimised] = useState(false);
  const facts = useMemo(() => ({ number: undefined, app, production: undefined }), [app]);
  return (
    <ChangeCard
      facts={facts}
      minimised={minimised}
      number={undefined}
      onMinimised={setMinimised}
      onOpen={onOpen}
      onPress={NO_PRESS}
      process={process}
      reader={reader}
      title={title}
    />
  );
}

/**
 * A piece the builder was handed, as one card of its crew's run (the card audit's "one piece, one
 * card"): its place in the plan leading its title, as a change's number does; while it builds or a
 * reviewer has it, who is at it, a ring on their face; built and the reader's, its presses alone,
 * Accept and Ask its builder to change it; read along, whose Accept it waits for. Done, it is one
 * row with when it went in.
 */
export function HandedPieceCard({
  process,
  title,
  acts,
  owner,
  onOpen,
  onAccept,
  onChange,
  acceptWaits = null,
  ordinal = null,
  doneAt = null,
  stopped = null,
}: {
  readonly process: PieceProcess;
  readonly title: string;
  /** Why its Accept waits (`crewAcceptWaits`) where no reviewer has it; none where it may be pressed. */
  readonly acceptWaits?: string | null;
  /** This reader may run the crew: the piece's Accept is theirs. */
  readonly acts: boolean;
  /** The Mate's owner by name, whose Accept it waits for where the reader reads along. */
  readonly owner: string | null;
  readonly onOpen: () => void;
  readonly onAccept: () => void;
  /** Asks its builder to change it, written into the builder's composer for the reader to finish. */
  readonly onChange: () => void;
  /** Its place among its run's pieces (`crewPieceOrdinal`); `null` off the plan. */
  readonly ordinal?: { readonly at: number; readonly of: number } | null;
  /** When it went into the task's work, said on its row; `null` while unknown. */
  readonly doneAt?: string | null;
  /** Stopped: why, and its way on, as its crew's card says them; `null` where none is read. */
  readonly stopped?: CrewPieceStopped | null;
}) {
  const { at, builder, reviewer } = process;
  const lead =
    ordinal === null ? null : (
      <Chip form="change" muted>{`${String(ordinal.at)} of ${String(ordinal.of)}`}</Chip>
    );
  const name = (
    <InlineButton onClick={onOpen} tone="plain">
      {title}
    </InlineButton>
  );
  if (at === "done")
    return (
      <Card data-handed-piece="done" variant="default">
        <div className="flex min-h-12 min-w-0 items-center gap-3 px-3 py-2 sm:px-4">
          {lead}
          <Text className="min-w-0 flex-1" truncate variant="heading">
            {name}
          </Text>
          <Text className="shrink-0 whitespace-nowrap" variant="note">
            <span className="text-foreground">
              {doneAt === null
                ? CREW_PROCESS_WORDS.pieceDone
                : `${CREW_PROCESS_WORDS.pieceDone} ${doneAt}`}
            </span>
          </Text>
        </div>
      </Card>
    );
  const yours = acts && at === "review" && acceptWaits === null && reviewer === undefined;
  const fix = at === "stopped" ? (stopped?.fix ?? null) : null;
  const line =
    at === "building" ? (
      <WhoIsAt
        face={{ tint: builder.tint, shape: builder.shape }}
        words={CREW_PROCESS_WORDS.pieceBuilding(builder.name)}
      />
    ) : at === "waits" ? (
      // It asked and builds nothing until answered: its Mate's answer, or the person's.
      <Text render={<p />} variant="remark">
        {CREW_PROCESS_WORDS.pieceWaits(process.waitsFor ?? null)}
      </Text>
    ) : at === "held" ? (
      // Its next turn waits for its Mate's update: it builds nothing until then.
      <Text render={<p />} variant="remark">
        {CREW_PROCESS_WORDS.pieceHeld(process.waitsFor ?? MATE_FALLBACK)}
      </Text>
    ) : at === "next-turn" ? (
      // Under way, its builder in no turn: nothing of it is built this moment.
      <Text render={<p />} variant="remark">
        {CREW_PROCESS_WORDS.pieceNextTurn}
      </Text>
    ) : at === "queued" ? (
      <Text render={<p />} variant="remark">
        {CREW_PROCESS_WORDS.pieceQueued(builder.name)}
      </Text>
    ) : at === "stopped" ? (
      <Text render={<p />} variant="remark">
        {stopped?.words ?? STOPPED_WORD}
      </Text>
    ) : reviewer !== undefined ? (
      <WhoIsAt face={reviewer} words={CREW_PROCESS_WORDS.pieceReviewing(reviewer.name)} />
    ) : acceptWaits !== null ? (
      <Text render={<p />} variant="remark">
        {acceptWaits}
      </Text>
    ) : yours ? null : (
      <Text render={<p />} variant="remark">
        {CREW_PROCESS_WORDS.pieceBuilt(acts ? "you" : (owner ?? "its owner"))}
      </Text>
    );
  return (
    <ConversationCard
      end={
        yours ? (
          <>
            <Tooltip>
              <TooltipTrigger
                render={<Button className="@max-md:flex-1" onClick={onAccept} size="md" />}
              >
                {WORK_PRESS_WORDS.accept}
              </TooltipTrigger>
              <TooltipPopup className="max-w-xs">
                {CREW_PROCESS_WORDS.acceptPieceTip(builder.name)}
              </TooltipPopup>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    className="@max-md:basis-full"
                    onClick={onChange}
                    size="md"
                    variant="ghost"
                  />
                }
              >
                {WORK_PRESS_WORDS.change(builder.name)}
              </TooltipTrigger>
              <TooltipPopup className="max-w-xs">
                {CREW_PROCESS_WORDS.changePieceTip(builder.name)}
              </TooltipPopup>
            </Tooltip>
          </>
        ) : fix !== null ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  className="@max-md:flex-1"
                  disabled={fix.disabled}
                  onClick={(event) => fix.onPress(event.currentTarget)}
                  size="md"
                />
              }
            >
              {fix.label}
            </TooltipTrigger>
            <TooltipPopup className="max-w-xs">{fix.does}</TooltipPopup>
          </Tooltip>
        ) : null
      }
      mark={lead}
      marks={{ role: "group", "aria-label": title }}
      onGround={onOpen}
      title={name}
      told={false}
    >
      {line}
    </ConversationCard>
  );
}

/** Who is at a piece now: their face, ringed, and the words. */
function WhoIsAt({
  face,
  words,
}: {
  readonly face: { readonly tint: MateTintId; readonly shape?: MateShapeId | undefined };
  readonly words: string;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <CrewFace corner="working" shape={face.shape} tint={face.tint} />
      <Text className="min-w-0" render={<p />} truncate variant="remark">
        {words}
      </Text>
    </div>
  );
}
