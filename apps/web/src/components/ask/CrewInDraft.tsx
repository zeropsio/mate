/**
 * The crew whose run works in a Draft (`ProcessCrew.run`), as the Draft's card and its sheet draw
 * it: read off the crew's own feed as the run's own sheet reads it (`useCrewRunSheet`), so the
 * Draft says what the crew's card says: its line under the path with who works and its pieces done
 * of planned, the pieces open under it while the run is on, and in the sheet, where something of
 * the crew waits on the reader, their part between them.
 */
import { CREW_TASK_WORDS } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { ProcessCrew } from "@t3tools/client-runtime/zerops/work/processSteps";
import { type ReactNode, useState } from "react";

import { CrewLineBlock } from "../zerops/process/ChangeCard";
import type { CrewCardActions, CrewCardReply, CrewOnCard } from "./crewOnCard.logic";
import { CrewPieces, CrewPiecesFold, CrewReplyField, CrewTurn, useReplyDraft } from "./CrewWorker";
import { PiecesMeter } from "./EndedRunRow";
import { WorkSheetAsk } from "../zerops/review/workSheetDock";
import { useCrewRunSheet } from "./useCrewRunSheet";

type CrewRunIn = Pick<NonNullable<ProcessCrew["run"]>, "environmentId" | "crewId">;

const NOTHING_TO_CLOSE = () => {};

function useCrewInDraft(run: CrewRunIn, onClose: () => void) {
  return useCrewRunSheet({ environmentId: run.environmentId, crewId: run.crewId }, onClose);
}

/**
 * The Draft's card with its crew at work: `children` draws the card with the crew's line, at rest
 * until the crew's feed tells its run (`null`). The card's own line and steps lead: the crew's
 * words and presses stay on the crew's card.
 */
export function CrewInDraftCard({
  run,
  children,
}: {
  readonly run: CrewRunIn;
  readonly children: (
    crew: { readonly crew: CrewOnCard; readonly actions: CrewCardActions } | null,
  ) => ReactNode;
}) {
  const { read } = useCrewInDraft(run, NOTHING_TO_CLOSE);
  return children(
    read === null ? null : { crew: { ...read.crew, leads: false }, actions: read.actions },
  );
}

/**
 * The Draft's sheet with its crew at work: the crew's one line and its pieces open under it, as on
 * its card (`unfolds`): they are what the crew does; what it asks the reader stands over them.
 */
export function CrewInDraftNote({
  run,
  onClose,
}: {
  readonly run: CrewRunIn;
  /** Closes the sheet: a crewmate's conversation it opens takes its place. */
  readonly onClose: () => void;
}) {
  const { read, dialog } = useCrewInDraft(run, onClose);
  const draftState = useReplyDraft();
  const [own, setOwn] = useState<boolean | null>(null);
  if (read === null) return dialog;
  const { crew, actions } = read;
  const open = own ?? crew.unfolds;
  return (
    <>
      {crew.waits ? (
        <WorkSheetAsk>
          <CrewTurn draftState={draftState} actions={actions} crew={crew} listed={open} />
        </WorkSheetAsk>
      ) : null}
      <CrewLineBlock
        actions={actions}
        crew={crew}
        // The sheet's own row under it says who works by name.
        named={false}
        whole
        onFold={() => setOwn(!open)}
        open={open}
        yours={null}
      />
      {dialog}
    </>
  );
}

/**
 * The Draft's Tell the crew…, opened: the crew's own tell field, its words going to the lead as
 * the crew's card sends them (the crew's `tell`). Sent, it closes.
 */
export function CrewTellField({
  crew,
  onClose,
  onDone,
}: {
  readonly crew: ProcessCrew & { readonly run: CrewRunIn };
  /** Closes the sheet: a crewmate's conversation it opens takes its place. */
  readonly onClose: () => void;
  readonly onDone: () => void;
}) {
  const { read, dialog } = useCrewInDraft(crew.run, onClose);
  const lead = crew.lead;
  const reply: CrewCardReply = {
    kind: "tell",
    handle: lead?.id ?? "",
    taskId: null,
    choices: [],
    placeholder: CREW_TASK_WORDS.tellField(lead?.name ?? crew.name),
  };
  if (read === null) return dialog;
  return (
    <>
      <CrewReplyField
        onReply={(sent, text) => {
          read.actions.onReply(sent, text);
          onDone();
        }}
        reply={reply}
      />
      {dialog}
    </>
  );
}

/**
 * What a crew built in a Draft, under its step once its run ended (`ProcessCrew.built`): its pieces
 * done of planned, which open the pieces as the crew's line does, read off the crew's own feed.
 */
export function CrewBuiltPieces({
  built,
  onClose,
}: {
  readonly built: NonNullable<ProcessCrew["built"]>;
  /** Closes the sheet: a crewmate's conversation it opens takes its place. */
  readonly onClose: () => void;
}) {
  const { read } = useCrewInDraft(built, onClose);
  const [open, setOpen] = useState(false);
  const end = read?.crew.end;
  if (read === null || end?.kind !== "meter") return null;
  return (
    <div className="grid min-w-0">
      <span>
        <CrewPiecesFold onFold={() => setOpen(!open)} open={open}>
          <PiecesMeter meter={end.meter} />
        </CrewPiecesFold>
      </span>
      <CrewPieces actions={read.actions} crew={read.crew} open={open} ruled whole />
    </div>
  );
}
