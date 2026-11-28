import { ZeropsGitPage, type GitPageState } from "~/components/zerops/ZeropsGitPage";

import { gitFixtures, type GitProps } from "./git.fixtures";
import states from "./git.states";
import { defineFlow } from "./mount";

export default defineFlow<(typeof states.states)[number], GitProps, GitPageState["kind"]>(states, {
  view: ZeropsGitPage,
  frame: "page",
  states: gitFixtures,
});
