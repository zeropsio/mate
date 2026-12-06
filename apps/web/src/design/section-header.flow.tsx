import { Button } from "~/components/ui/button";
import { SectionHeader } from "~/components/ui/section";

import { defineFlow } from "./mount";
import states from "./section-header.states";

const header = {
  className: "mx-4 mt-4 sm:mx-8 sm:mt-8",
  title: "Who merges and releases",
  action: (
    <>
      <Button size="sm" variant="ghost">
        View access
      </Button>
      <Button size="sm" variant="secondary">
        Change
      </Button>
    </>
  ),
};

const line =
  "Everyone working here can merge and release. Changes to this setting apply to the whole project.";

export default defineFlow(states, {
  view: SectionHeader,
  frame: "page",
  states: {
    "line-action-wraps": { ...header, line, actionWraps: true },
    "line-only": { ...header, line },
    "action-wraps-only": { ...header, actionWraps: true },
  },
});
