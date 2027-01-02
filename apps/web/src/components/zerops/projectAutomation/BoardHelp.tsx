import { LANE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";

import { SectionHelp } from "~/components/ui/section-help";
import { PROJECT_DOCS } from "~/zerops/zeropsDocs";

const [BACKLOG, DRAFTS, PULL_REQUESTS, MAIN] = LANE_WORDS;

/** The Board's lanes, in the order its drawing runs, each ending in the press that moves work on. */
export const BoardHelp = () => (
  <SectionHelp
    about="Task Board"
    more={{ label: "From Draft to Production", href: PROJECT_DOCS.board }}
    words={[
      { name: BACKLOG, line: "Tasks waiting for a Mate to take them." },
      {
        name: DRAFTS,
        line: "Changes a Mate still works on, running for you to try. Accept one when it’s right.",
      },
      {
        name: PULL_REQUESTS,
        line: "Accepted changes, each built with everyone’s latest code. Merge one to add it to main.",
      },
      { name: MAIN, line: "Everything merged so far. A release puts it live." },
    ]}
  />
);
