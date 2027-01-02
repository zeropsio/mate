import type { HqAppDetailRead } from "@t3tools/client-runtime/data";

import { BoardPage } from "~/components/zerops/projectAutomation/BoardPage";

import { defineFlow } from "./mount";
import { projectBoardFixtures, type ProjectBoardProps } from "./project-board.fixtures";
import states from "./project-board.states";

export default defineFlow<
  (typeof states.states)[number],
  ProjectBoardProps,
  HqAppDetailRead["read"]
>(states, {
  view: BoardPage,
  frame: "page",
  states: projectBoardFixtures,
});
