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
 *   one line of where it stands, and the conversation's card with Accept, which adds it to the
 *   task's work (`land`), where it waits on a reader who may run the crew. Stopped, the card says
 *   why and offers its way on as the crew's card says them (`CrewRunPiece`): Ask its builder to try
 *   again.
 */
import { useNowMs } from "~/zerops/useNowMs";
import {
  builderPieceBuilds,
  builderPiecePart,
  crewAcceptWaits,
  handedAcceptWaits,
  builderPieceProcess,
  handedPieceProcess,
  pieceDraft,
} from "@t3tools/client-runtime/zerops/crew/builderWork";
import {
  CREW_CHECKING_ITS_WORK,
  CREW_PROCESS_WORDS,
  crewTaskName,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import { STOPPED_WORD, WORK_PRESS_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import type {
  PieceProcess,
  ProcessReader,
  WorkProcess,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import { crewPulseWho } from "@t3tools/client-runtime/zerops/crew/crewPulse";
import { workReading, type WorkReading } from "@t3tools/client-runtime/data/projections/work";
import { Atom } from "effect/reactivity";
import { CheckIcon } from "lucide-react";
import { use, useMemo, useState } from "react";

import { formatDayAwareTimestamp } from "../../timestampFormat";
import { useAccountOrgId, useProjection } from "../../zerops/accountData";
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
import { useCrewAcceptWaits, useCrewValue } from "../../zerops/crew/useCrew";
import { useBuilderTurn } from "../zerops/crew/crewPulseReads";
import { type CrewPieceStopped, CrewStoppedPiece } from "../ask/CrewRunCard";
import { useCrewAccess } from "../../zerops/crew/useCrewAccess";
import { useCrewCommand } from "../../zerops/crew/useCrewCommand";
import { useHeldHqAppDetail } from "../../zerops/useHqAppDetail";
import { useProjectName } from "../../zerops/projectDoor";
import { useSecondsNowMs } from "../../zerops/useNowMs";
import { ConversationCard } from "../ask/AskCard";
import { Button, InlineButton } from "../ui/button";
import { Dot } from "../ui/dot";
import { Text } from "../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { CrewEventLine } from "../zerops/crew/CrewSeamLine";
import { CrewTimelineContext } from "../zerops/crew/CrewTaskCard";
import { MateFace } from "../zerops/primitives";
import { ChangeCard } from "../zerops/process/ChangeCard";
import { crewLandCommand } from "../zerops/review/ZeropsReview.logic";
import { ChangeWorkCard } from "./ChangeWorkCard";
import type { MessagesTimelineRow } from "./timelineRows/row";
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
  const held = useCrewValue(environmentId, crewId);
  const { snapshot, view } = held;
  const acceptWaits = useCrewAcceptWaits(
    environmentId,
    crewId,
    held,
    task,
    mate?.name ?? MATE_FALLBACK,
  );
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
  const turn = useBuilderTurn(environmentId, crewId, builder?.handle ?? null);
  const piecePart = useMemo(
    () =>
      task === undefined || builder === null ? null : builderPiecePart(task, builder, nowMs, turn),
    [builder, nowMs, task, turn],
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
  // The Mate's owner, whose Accept a piece waits for where this reader reads along.
  const project = useEnvironmentProjectRef(environmentId);
  const owner = zeropsMateOwnerOf(useHqProjectPerson(project?.projectId ?? "")?.owner, userId);
  const appName = useProjectName(groupId);
  if (task === undefined || builder === null || environmentId === null) return null;
  const openSheet = () => openReview({ kind: "crew-task", environmentId, crewId, taskId: task.id });
  if (handed) {
    // Whoever may run the crew accepts its pieces; one who reads along watches.
    const land = crewLandCommand(task);
    const acts =
      snapshot !== null &&
      view !== null &&
      task.accept !== null &&
      !door.reading &&
      door.command(land) === null;
    const process = handedPieceProcess({
      task,
      builder: { id: builder.handle, name: builder.displayName, tint: builder.tint },
      owner: you,
      nowMs,
      crew: snapshot,
      mate: mate?.name ?? MATE_FALLBACK,
      heldForUpdate: builder.heldForUpdate === true,
      // With no pulse to read, no run of this conversation's builds it: its foot stands only then.
      working: pulseWho !== null && pulseWho.has(builder.handle),
    });
    const card = (stopped: CrewPieceStopped | null) => (
      <HandedPieceCard
        acts={acts}
        acceptWaits={handedAcceptWaits(task, process, acceptWaits)}
        onAccept={() => void commands.send(land)}
        // The piece's builder is this conversation's: the ask is written into its composer.
        onChange={() => {
          const threadRef = row?.threadRef ?? null;
          if (threadRef !== null) writePieceChangeAsk(threadRef, task.title);
        }}
        onOpen={openSheet}
        doneAt={task.landedAt === null ? null : reader.clock(task.landedAt)}
        process={process}
        owner={owner?.name ?? null}
        unseen={turn === "unseen"}
        stopped={stopped}
        mateName={mate?.name ?? MATE_FALLBACK}
        title={task.title}
      />
    );
    return process.at === "stopped" ? (
      <CrewStoppedPiece run={{ environmentId, crewId }} taskId={task.id}>
        {card}
      </CrewStoppedPiece>
    ) : (
      card(null)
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
        process={builderPieceProcess({ task, builder, mate: mateOf, owner: you, nowMs, turn })}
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
  app,
  title,
  onOpen,
}: {
  readonly process: WorkProcess;
  readonly reader: ProcessReader;
  /** The application's name, for the path's tips. */
  readonly app: string;
  readonly title: string;
  readonly onOpen: () => void;
}) {
  const [minimised, setMinimised] = useState(false);
  const facts = useMemo(() => ({ app }), [app]);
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
 * A piece the builder was handed, at the foot of its chapter. While nothing of it waits on the
 * reader it is one line, as its row on the crew's list is: whoever is at it leads, a check once it
 * is over, then the piece (its sheet a press away) and where it stands. It becomes a card where the
 * reader may press: built and theirs, Accept and Ask its builder to change it; stopped, why and its
 * way on.
 */
export function HandedPieceCard({
  process,
  title,
  mateName,
  acts,
  owner,
  onOpen,
  onAccept,
  onChange,
  acceptWaits = null,
  doneAt = null,
  stopped = null,
  unseen = false,
}: {
  readonly process: PieceProcess;
  readonly title: string;
  /** The Mate whose code it goes into. */
  readonly mateName: string;
  readonly acceptWaits?: ReturnType<typeof crewAcceptWaits>;
  /** This reader may run the crew: the piece's Accept is theirs. */
  readonly acts: boolean;
  /** The Mate's owner by name, whose Accept it waits for where the reader reads along. */
  readonly owner: string | null;
  readonly onOpen: () => void;
  readonly onAccept: () => void;
  /** Asks its builder to change it, written into the builder's composer for the reader to finish. */
  readonly onChange: () => void;
  /** When it went into the task's work, said on its line; `null` while it is on its way in. */
  readonly doneAt?: string | null;
  /** Stopped: why, and its way on, as its crew's card says them; `null` where none is read. */
  readonly stopped?: CrewPieceStopped | null;
  /** Its crew's frame is not current: what it last said stands, and nobody's face works. */
  readonly unseen?: boolean;
}) {
  const { at, builder, reviewer } = process;
  // Who is at it: whoever judges it now, and its builder while its check runs.
  const working = (reviewer?.now === true || at === "checks") && !unseen;
  const yours = acts && at === "review" && (reviewer === undefined || acceptWaits !== null);
  const fix = at === "stopped" ? (stopped?.fix ?? null) : null;
  if (!yours && fix === null)
    return (
      <CrewEventLine
        mark={
          at === "done" ? (
            <CheckIcon />
          ) : (
            // Whose it is, as its row on the crew's list leads; the red dot where it broke.
            <span className="relative flex">
              <MateFace
                ring={working}
                size={16}
                state={working ? "working" : "idle"}
                tint={(reviewer ?? builder).tint}
              />
              {at === "stopped" ? <Dot corner="top-end" size="sm" tone="danger" /> : null}
            </span>
          )
        }
        text={
          <>
            <InlineButton onClick={onOpen} tone="plain">
              {crewTaskName(title)}
            </InlineButton>
            <span aria-hidden="true"> · </span>
            {pieceStands({
              process,
              mateName,
              owner,
              acts,
              acceptWaits: acceptWaits?.line ?? null,
              doneAt,
              stopped,
            })}
          </>
        }
      />
    );
  return (
    <div className={TEXT_EDGE_OUT}>
      <ConversationCard
        end={
          fix === null ? (
            <>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      className="@max-md:flex-1"
                      disabled={acceptWaits?.disabled === true}
                      onClick={onAccept}
                      size="md"
                    />
                  }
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
          ) : (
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
          )
        }
        mark={null}
        marks={{ role: "group", "aria-label": title }}
        onGround={onOpen}
        title={
          <InlineButton onClick={onOpen} tone="plain">
            {title}
          </InlineButton>
        }
        told={false}
      >
        {fix === null && acceptWaits !== null ? (
          <Text render={<p />} variant="remark">
            {acceptWaits.line}
          </Text>
        ) : null}
        {fix === null ? null : (
          <Text render={<p />} variant="remark">
            {stopped?.words ?? STOPPED_WORD}
          </Text>
        )}
      </ConversationCard>
    </div>
  );
}

/** Where a piece nothing of which the reader may press stands, after its title. */
function pieceStands({
  process: { at, builder, reviewer, waitsFor },
  mateName,
  owner,
  acts,
  acceptWaits,
  doneAt,
  stopped,
}: {
  readonly process: PieceProcess;
  readonly mateName: string;
  readonly owner: string | null;
  readonly acts: boolean;
  readonly acceptWaits: string | null;
  readonly doneAt: string | null;
  readonly stopped: CrewPieceStopped | null;
}): string {
  switch (at) {
    case "building":
      return CREW_PROCESS_WORDS.pieceBuilding(builder.name);
    // It asked and builds nothing until answered: its Mate's answer, or the person's.
    case "waits":
      return CREW_PROCESS_WORDS.pieceWaits(waitsFor ?? null);
    // Its next turn waits for its Mate's update: it builds nothing until then.
    case "held":
      return CREW_PROCESS_WORDS.pieceHeld(waitsFor ?? MATE_FALLBACK);
    case "next-turn":
      return CREW_PROCESS_WORDS.pieceNextTurn;
    case "queued":
      return CREW_PROCESS_WORDS.pieceQueued(builder.name);
    case "checks":
      return CREW_CHECKING_ITS_WORK;
    case "goes-in":
      return CREW_PROCESS_WORDS.pieceGoesIn(mateName);
    case "stopped":
      return stopped?.words ?? STOPPED_WORD;
    case "done":
      return doneAt === null
        ? CREW_PROCESS_WORDS.pieceGoesIn(mateName)
        : `${CREW_PROCESS_WORDS.pieceWentIn(mateName)} · ${doneAt}`;
    case "review":
      if (reviewer !== undefined) return reviewer.words;
      return acceptWaits ?? CREW_PROCESS_WORDS.pieceBuilt(acts ? "you" : (owner ?? "its owner"));
  }
}
