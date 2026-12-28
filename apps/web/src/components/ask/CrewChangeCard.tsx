/**
 * A task a crew takes, as its one lifecycle card in the conversation: the change card
 * (`ChangeCard`) with the crew as its worker (`crewOnCard`), from the crew proposed for the task,
 * through its set-up, its lead's plan, its pieces and the reader's reviews, to the Draft its Mate
 * opens, and on to Live as every change goes. One card, one width, one place: the proposal's press
 * turns it into the task's card where it stands, and no second card joins it.
 *
 * Before a Draft holds the work the card stands at Draft on what the crew says; once one does,
 * `change` hands it the Draft's moment and the change leads (Accept, the check, Merge) with the
 * crew's line at rest above. Ended with its crew and no Draft it folds to its ended row. Every
 * change of its height is one eased step that keeps pace with the conversation's list
 * (`useRowHeightSteps`).
 */
import type { CardFacts } from "@t3tools/client-runtime/zerops/work/changeCard";
import type {
  PressedAct,
  ProcessMate,
  ProcessReader,
  WorkProcess,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import { useMemo, useRef, useState } from "react";

import { RowHeightStepsCtx, useRowHeightSteps } from "../chat/useRowHeightSteps";
import { CHANGE_CARD_STEP_MS, ChangeCard } from "../zerops/process/ChangeCard";
import type { PressSaid } from "../zerops/process/ChangeSeat";
import type { CrewCardAct, CrewCardActions, CrewCardReply, CrewOnCard } from "./crewOnCard.logic";
import type { CrewRunPiece } from "./crewRunCard.logic";

/** The Draft that holds the task's work, once its Mate opened one: the change's own moment. */
export interface CrewTaskChange {
  readonly process: WorkProcess;
  readonly number: number;
  readonly facts?: CardFacts | undefined;
  /** HQ asks the reader for its next step. */
  readonly waits: boolean;
  readonly onPress: (press: PressedAct) => void;
}

export interface CrewChangeCardProps {
  /** The task, in its goal's own words: never a fence's verb for setting a crew up. */
  readonly title: string;
  readonly crew: CrewOnCard;
  /** The Mate whose task it is: it opens the Draft once the crew's pieces are in. */
  readonly mate: ProcessMate;
  readonly reader: ProcessReader;
  /** The application's name, for the path's tips. */
  readonly app: string;
  readonly change?: CrewTaskChange | undefined;
  /**
   * The crew's pieces are all in and its run is over, with no Draft yet: its Mate opens one.
   */
  readonly opening?: boolean | undefined;
  /** What a press of the crew's does. */
  readonly onAct: (act: CrewCardAct, from: HTMLElement | null) => void;
  readonly onReply: (reply: CrewCardReply, text: string) => void;
  readonly onPiece: (piece: CrewRunPiece, from: HTMLElement) => void;
  /** Opens the task's side panel: the card expanded. */
  readonly onOpen: () => void;
  readonly faces: CrewCardActions["faces"];
  readonly onOpenChat?: CrewCardActions["onOpenChat"];
  readonly faceOpens?: CrewCardActions["faceOpens"];
  /** Why the reader's last press did not take, said in place until the next one. */
  readonly refused?: string | null | undefined;
  /** An older chapter's: one row. */
  readonly folded?: boolean | undefined;
  /** Its side panel is open: it stands on the picked ground. */
  readonly picked?: boolean | undefined;
  /** The pieces open from the first frame, and the card's own clock: a still picture of it. */
  readonly piecesOpen?: boolean | undefined;
  readonly nowMs?: number | undefined;
}

/**
 * The crew's presses on a task's card, the card's and its side panel's alike: a crewmate's
 * conversation the card opens itself (Ask … to change it), every other press its host's.
 */
export function crewCardActions({
  onAct,
  onReply,
  onPiece,
  faces,
  onOpenChat,
  faceOpens,
}: Pick<
  CrewChangeCardProps,
  "onAct" | "onReply" | "onPiece" | "faces" | "onOpenChat" | "faceOpens"
>): CrewCardActions {
  const act = (pressed: CrewCardAct, from: HTMLElement | null) => {
    if (pressed.kind !== "chat") return onAct(pressed, from);
    const chat = faces.find((face) => face.handle === pressed.handle)?.chat ?? null;
    if (chat !== null) onOpenChat?.(chat);
  };
  return {
    onPress: (press, from) => act(press.act, from),
    onReply,
    onMenu: (pressed) => act(pressed, null),
    onPiece,
    faces,
    onOpenChat,
    faceOpens,
  };
}

export function CrewChangeCard({
  title,
  crew,
  mate,
  reader,
  app,
  change,
  opening = false,
  onAct,
  onReply,
  onPiece,
  onOpen,
  faces,
  onOpenChat,
  faceOpens,
  refused = null,
  folded = false,
  picked = false,
  piecesOpen,
  nowMs,
}: CrewChangeCardProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  useRowHeightSteps(boxRef, true, CHANGE_CARD_STEP_MS);
  // A hand's choice stands; until one, an ended task and an older chapter's are one row.
  const [own, setOwn] = useState<boolean | null>(null);
  // A Draft carries the task on past its crew's run: it is no ended row then.
  const carried = change !== undefined || opening;
  const minimised = own ?? (folded || (crew.ended !== null && !carried));
  // Ask … to change it opens that crewmate's conversation: drawn only where it has one here.
  const shown = useMemo(
    (): CrewOnCard => ({
      ...crew,
      over: carried ? null : crew.over,
      ended: carried ? null : crew.ended,
      // With no Draft to lead it, the card says only what its crew does.
      leads: crew.leads || !carried,
      presses: crew.presses.filter(
        (press) =>
          press.act.kind !== "chat" ||
          (onOpenChat !== undefined &&
            faces.some(
              (face) =>
                press.act.kind === "chat" && face.handle === press.act.handle && face.chat !== null,
            )),
      ),
    }),
    [carried, crew, faces, onOpenChat],
  );
  const actions = crewCardActions({ onAct, onReply, onPiece, faces, onOpenChat, faceOpens });
  // Before a Draft holds it, the task stands at Draft on what the crew says.
  const process = useMemo(
    (): WorkProcess =>
      change?.process ?? {
        process: "work",
        mate,
        owner: reader.person,
        at: opening ? "opening" : "building",
      },
    [change?.process, mate, opening, reader.person],
  );
  const facts = useMemo((): CardFacts => change?.facts ?? { app }, [app, change?.facts]);
  const said: PressSaid | undefined =
    refused === null ? undefined : { line: refused, failed: true };
  return (
    <div data-crew-task-card="" ref={boxRef}>
      <RowHeightStepsCtx value={true}>
        <ChangeCard
          crew={shown}
          crewActions={actions}
          facts={facts}
          minimised={minimised}
          nowMs={nowMs}
          number={change?.number ?? crew.draft ?? undefined}
          onMinimised={setOwn}
          onOpen={onOpen}
          onPress={(pressed) => change?.onPress(pressed)}
          picked={picked}
          piecesOpen={piecesOpen}
          process={process}
          reader={reader}
          said={said}
          title={title}
          waits={change?.waits ?? false}
        />
      </RowHeightStepsCtx>
    </div>
  );
}
