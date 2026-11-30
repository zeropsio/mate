import { ZeropsNewProjectRoute } from "~/components/zerops/ZeropsNewProjectHost";
import { SidebarProvider } from "~/components/ui/sidebar";

import { organizationEvidence } from "./add-mate.fixtures";
import { defineFlow } from "./mount";
import states from "./new-project.states";

function NewProject() {
  return (
    <SidebarProvider>
      <ZeropsNewProjectRoute />
    </SidebarProvider>
  );
}

export default defineFlow<(typeof states.states)[number], Record<string, never>>(states, {
  view: NewProject,
  frame: "page",
  states: { page: { kind: "evidence", props: {}, evidence: organizationEvidence } },
});
