import { DraftHeroHeadline } from "~/components/chat/DraftHeroHeadline";

import { defineFlow } from "./mount";
import states from "./draft-headline.states";
import { projectEvidence, zeropsProject } from "./project-page.fixtures";

export const draftHeadlineProject = zeropsProject("sprig", "Sprig");

function headline(projectTitle: string | null, canCreateProjects: boolean) {
  return {
    kind: "evidence",
    props: { activeProjectRef: null, activeProjectTitle: projectTitle },
    evidence: projectEvidence({
      projects: projectTitle === null ? [] : [draftHeadlineProject],
      organization: { build: "fixture", viewer: { firstSignedInAt: null, founder: false } },
      roleCode: "BASIC_USER",
      canCreateProjects,
    }),
  } as const;
}

export default defineFlow(states, {
  view: DraftHeroHeadline,
  frame: "conversation",
  states: {
    "named-cannot-create": headline(draftHeadlineProject.name, false),
    "named-can-create": headline(draftHeadlineProject.name, true),
    "no-project-cannot-create": headline(null, false),
  },
});
