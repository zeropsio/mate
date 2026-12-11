import { useWorkSheetWide, WorkSheetCard } from "~/components/zerops/review/WorkSheet";

import { defineFlow } from "./mount";
import states from "./work-sheet.states";
import { workSheetFixtures, type WorkSheetStateProps } from "./work-sheet.fixtures";

/** A step's sheet in its card over the page, beside or opened wide; a held one as its holder draws it. */
function WorkSheetStage(props: WorkSheetStateProps) {
  if ("held" in props) return props.sheet;
  return <SheetCard {...props} />;
}

function SheetCard({ sheet, label, opensWide, kit }: Exclude<WorkSheetStateProps, { held: true }>) {
  const wide = useWorkSheetWide(label, opensWide);
  const card = (
    <WorkSheetCard label={label} wide={wide}>
      {sheet}
    </WorkSheetCard>
  );
  return kit === undefined ? card : <div data-kit-state={kit}>{card}</div>;
}

export default defineFlow<(typeof states.states)[number], WorkSheetStateProps>(states, {
  view: WorkSheetStage,
  frame: "page",
  states: workSheetFixtures,
});
