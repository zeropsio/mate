import { InlineButton } from "~/components/ui/button";
import { Text } from "~/components/ui/text";
import { type CrewNotTaken, useCrewNotTaken } from "~/zerops/crew/useCrewNotTaken";

/**
 * A task's card where the crew its Take named did not take it: one quiet line under where the task
 * came from, with the press that opens that crew (`useCrewNotTaken`).
 */
export function CrewNotTakenLine(props: CrewNotTaken) {
  const { words, open } = useCrewNotTaken(props);
  return (
    <Text data-zerops-surface="crew-not-taken" render={<p />} variant="remark">
      {words}
      {open === null ? null : (
        <>
          {" "}
          <InlineButton onClick={open} tone="muted">
            Open the crew
          </InlineButton>
        </>
      )}
    </Text>
  );
}
