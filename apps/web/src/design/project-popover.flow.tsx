import type { ComponentProps } from "react";
import { ProjectPlacesPopup } from "~/components/zerops/ProjectPlacesPanel";
import { ZeropsReviewProvider } from "~/components/zerops/review/ZeropsReviewProvider";

import { defineFlow } from "./mount";
import { projectPopoverFixtures } from "./project-popover.fixtures";
import states from "./project-popover.states";

/** The popover as the app holds it: inside the review its change rows open. */
function ProjectPopoverInApp(props: ComponentProps<typeof ProjectPlacesPopup>) {
  return (
    <ZeropsReviewProvider>
      <ProjectPlacesPopup {...props} />
    </ZeropsReviewProvider>
  );
}

export default defineFlow(states, {
  view: ProjectPopoverInApp,
  frame: "page",
  states: projectPopoverFixtures,
});
