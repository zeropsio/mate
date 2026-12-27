import type { ComponentProps } from "react";
import { BoardPage } from "~/components/zerops/projectAutomation/BoardPage";
import { TaskReview } from "~/components/zerops/projectAutomation/TaskSheet";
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
 * draws it: over the Board's page, or its sheet over its conversation.
 */
function WorkSheetStage(props: WorkSheetStageProps) {
  if ("target" in props) return <TaskOverPage {...props} />;
  if ("groupId" in props) return <BoardPage {...props} />;
  return <SheetCard {...props} />;
}

function TaskOverPage(props: ComponentProps<typeof TaskReview>) {
  const wide = useWorkSheetWide(props.target.taskId);
  return (
    <WorkSheetCard label="Task" onClose={() => {}} wide={wide}>
      <TaskReview {...props} />
    </WorkSheetCard>
  );
}

function SheetCard({ sheet, label, opensWide, kit }: WorkSheetStateProps) {
  const wide = useWorkSheetWide(label, opensWide);
  const card = (
    <WorkSheetCard label={label} onClose={() => {}} wide={wide}>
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
