import { SettingsNext } from "~/components/settingsNext/SettingsNext";
import { ZeropsReviewProvider } from "~/components/zerops/review/ZeropsReviewProvider";
import type { SettingsTab } from "~/components/settingsNext/settingsNext.logic";
import type { ComponentProps } from "react";

import { defineFlow } from "./mount";
import { projectHomeFixtures } from "./project-home.fixtures";
import states from "./project-home.states";

export type ProjectHomeProps = ComponentProps<typeof SettingsNext>;

export function ProjectHome(props: ProjectHomeProps) {
  return (
    // Let the document scroll so a full-page look includes each section at the chosen width.
    <div className="grid min-h-dvh min-w-0 flex-none grid-cols-[435px_minmax(0,1fr)] max-md:grid-cols-1 [&_[data-slot=sidebar-inset]]:h-auto [&_[data-slot=scroll-area-viewport]]:h-auto">
      <div aria-hidden="true" className="bg-sidebar max-md:hidden" />
      {/* As the app holds it: inside the review its change rows open. */}
      <ZeropsReviewProvider>
        <SettingsNext {...props} />
      </ZeropsReviewProvider>
    </div>
  );
}

export default defineFlow<(typeof states.states)[number], ProjectHomeProps, SettingsTab>(states, {
  frame: "page",
  states: projectHomeFixtures,
  view: ProjectHome,
});
