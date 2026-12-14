/**
 * The crew whose run works in a Draft (`ProcessCrew.run`), as the Draft's card and its sheet draw
 * it: read off the crew's own feed as the run's own sheet reads it (`useCrewRunSheet`), so the
 * Draft says what the crew's card says. On the card, its line under the path with who works and its
 * pieces done of planned, the pieces behind the meter; in the sheet, the same line with the pieces
 * open and, where something of the crew waits on the reader, their part between them.
 */
import { CREW_TASK_WORDS } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { ProcessCrew } from "@t3tools/client-runtime/zerops/work/processSteps";
import { type ReactNode, useState } from "react";

import { CrewLineBlock } from "../zerops/process/ChangeCard";
import type { CrewCardActions, CrewCardReply, CrewOnCard } from "./crewOnCard.logic";
import { CrewReplyField, CrewTurn } from "./CrewWorker";
import { useCrewRunSheet } from "./useCrewRunSheet";

type CrewRunIn = NonNullable<ProcessCrew["run"]>;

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

/** The Draft's sheet with its crew at work: the crew's line under the path, its pieces open. */
export function CrewInDraftNote({
  run,
  onClose,
}: {
  readonly run: CrewRunIn;
  /** Closes the sheet: a crewmate's conversation it opens takes its place. */
  readonly onClose: () => void;
}) {
  const { read, dialog } = useCrewInDraft(run, onClose);
  const [open, setOpen] = useState(true);
  if (read === null) return dialog;
  const { crew, actions } = read;
  return (
    <>
      <div className="pt-2">
        <CrewLineBlock
          actions={actions}
          crew={crew}
          onFold={() => setOpen(!open)}
          open={open}
          yours={crew.waits ? <CrewTurn actions={actions} crew={crew} /> : null}
        />
      </div>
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
