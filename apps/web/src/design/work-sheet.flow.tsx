import { BoardPage } from "~/components/zerops/projectAutomation/BoardPage";
import { TaskSheetBeside } from "~/components/zerops/projectAutomation/TaskSheet";
import { useWorkSheetWide, WorkSheetCard } from "~/components/zerops/review/WorkSheet";

import { defineFlow } from "./mount";
import states from "./work-sheet.states";
import {
  workSheetFixtures,
  type WorkSheetStageProps,
  type WorkSheetStateProps,
} from "./work-sheet.fixtures";

/**
 * A step's change sheet in its card over the page, beside or opened wide; a task's step as the app
 * draws it: over the Board's page, or beside its conversation in the side panel's width.
 */
function WorkSheetStage(props: WorkSheetStageProps) {
  if ("taskId" in props)
    return (
      <div className="ms-auto flex h-dvh w-full max-w-110 min-w-0 flex-col overflow-hidden border-s border-rule bg-background">
        <TaskSheetBeside {...props} />
      </div>
    );
  if ("groupId" in props) return <BoardPage {...props} />;
  return <SheetCard {...props} />;
}

function SheetCard({ sheet, label, opensWide, kit }: WorkSheetStateProps) {
  const wide = useWorkSheetWide(label, opensWide);
  const card = (
    <WorkSheetCard label={label} wide={wide}>
      {sheet}
    </WorkSheetCard>
  );
  return kit === undefined ? card : <div data-kit-state={kit}>{card}</div>;
}

export default defineFlow<(typeof states.states)[number], WorkSheetStageProps>(states, {
  view: WorkSheetStage,
  frame: "page",
  states: workSheetFixtures,
});
