import type { HqAppDetailRead } from "@t3tools/client-runtime/data";

import { ZeropsHostedFrame } from "~/components/zerops/landing/ZeropsHostedFrame";
import { BoardPage, BoardPageView } from "~/components/zerops/projectAutomation/BoardPage";
import { TaskSourcesView } from "~/components/zerops/projectAutomation/TaskSourcesPage";
import { useWorkSheetWide } from "~/components/zerops/review/WorkSheet";

import { defineFlow } from "./mount";
import {
  projectBoardFixtures,
  type ProjectBoardProps,
  type ReaderBoardProps,
} from "./project-board.fixtures";
import states from "./project-board.states";

function ProjectBoardState(props: ProjectBoardProps | ReaderBoardProps) {
  // A reader's Board picks no work, so no sheet takes room beside it.
  const wide = useWorkSheetWide(null);
  if ("groupId" in props) return <BoardPage {...props} />;
  const { board, sources } = props;
  return (
    <ZeropsHostedFrame bar={false} width="full">
      <BoardPageView
        board={board}
        wide={wide}
        list={
          <TaskSourcesView
            admin={undefined}
            onBoard={() => {}}
            sources={{ rows: sources, withheld: true }}
          />
        }
        actions={null}
        onClose={() => {}}
      />
    </ZeropsHostedFrame>
  );
}

export default defineFlow<
  (typeof states.states)[number],
  ProjectBoardProps | ReaderBoardProps,
  HqAppDetailRead["read"]
>(states, {
  view: ProjectBoardState,
  frame: "page",
  states: projectBoardFixtures,
});
