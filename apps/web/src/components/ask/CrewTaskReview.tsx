/**
 * A crew task's side panel over the page (the review's `crew-card`): its card expanded
 * (`CrewChangeSheet`), drawn from what the card hands it while it is shown (`useCrewTaskPanel`),
 * so the panel says and offers what the card does, press for press.
 */
import { Loading } from "../ui/loading";
import { CrewChangeSheet } from "./CrewChangeSheet";
import { useCrewTaskPanel } from "./crewTaskPanel";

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
      app={read.frame.app}
      brief={read.brief}
      crew={read.crew}
      mate={read.frame.mate}
      onClose={onClose}
      reader={read.frame.reader}
      title={read.title}
      usage={read.usage}
      you={read.frame.you}
    />
  );
}
