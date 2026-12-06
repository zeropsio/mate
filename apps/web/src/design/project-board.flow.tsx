import type { HqAppDetailRead } from "@t3tools/client-runtime/data";

import { ZeropsHostedFrame } from "~/components/zerops/landing/ZeropsHostedFrame";
import { BoardPage, BoardPageView } from "~/components/zerops/projectAutomation/BoardPage";
import { ProjectAutomationView } from "~/components/zerops/projectAutomation/ProjectAutomation";
import { PageTrail } from "~/components/zerops/system/Crumbs";

import { defineFlow } from "./mount";
import {
  projectBoardFixtures,
  type ProjectBoardProps,
  type ReaderBoardProps,
} from "./project-board.fixtures";
import states from "./project-board.states";

function ProjectBoardState(props: ProjectBoardProps | ReaderBoardProps) {
  if ("groupId" in props) return <BoardPage {...props} />;
  const { board, projectName, sources } = props;
  return (
    <ZeropsHostedFrame bar={false} width="full">
      <BoardPageView
        board={board}
        groupId={null}
        list={
          <ProjectAutomationView
            board={board}
            sources={{ rows: sources, reading: false, withheld: false }}
          />
        }
        newTask={null}
        onClose={() => {}}
        trail={
          <PageTrail trail={[{ label: "Overview" }, { label: projectName }, { label: "Board" }]} />
        }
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
