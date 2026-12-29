/**
 * A crew task's side panel over the page: its card expanded (`CrewChangeSheet`). The review's
 * `crew-card` is drawn from what the card hands it while it is shown (`useCrewTaskPanel`), so the
 * panel says and offers what the card does, press for press. Its `crew-run` is the task of a crew's
 * run that no Draft or Board task holds, opened where its card is not shown (`useCrewRunSheet`).
 */
import { Loading } from "../ui/loading";
import { CrewChangeSheet } from "./CrewChangeSheet";
import { useCrewTaskPanel } from "./crewTaskPanel";
import { type CrewRunSheetTarget, useCrewRunSheet } from "./useCrewRunSheet";

export function CrewTaskReview({
  target,
  onClose,
}: {
  readonly target: { readonly key: string };
  readonly onClose: () => void;
}) {
  const read = useCrewTaskPanel(target.key);
  if (read === null) return <Loading label="The task" shape="room" />;
  return (
    <CrewChangeSheet
      actions={read.actions}
      brief={read.brief}
      crew={read.crew}
      app={read.frame.app}
      mate={read.frame.mate}
      onClose={onClose}
      reader={read.frame.reader}
      refused={read.refused}
      title={read.title}
      usage={read.usage}
    />
  );
}

export function CrewRunReview({
  target,
  onClose,
}: {
  readonly target: CrewRunSheetTarget;
  readonly onClose: () => void;
}) {
  const { read, dialog } = useCrewRunSheet(target, onClose);
  if (read === null) return <Loading label="The task" shape="room" />;
  return (
    <>
      <CrewChangeSheet
        actions={read.actions}
        brief={read.brief}
        crew={read.crew}
        app={read.frame.app}
        mate={read.frame.mate}
        onClose={onClose}
        reader={read.frame.reader}
        refused={read.refused}
        title={read.title}
        usage={read.usage}
      />
      {dialog}
    </>
  );
}
