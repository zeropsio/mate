import { createFileRoute } from "@tanstack/react-router";

import { ZeropsHostedLanding } from "../components/zerops/landing/ZeropsHostedLanding";
import { parseProjectsSearch } from "../components/zerops/projects/projectsView.logic";
import { environmentSetUpSearch } from "../zerops/setUpEnvironment";

export const Route = createFileRoute("/zerops")({
  // `?group=<groupId>` opens that project's row and scrolls it into view.
  validateSearch: (raw: Record<string, unknown>) => ({
    ...parseProjectsSearch(raw),
    ...environmentSetUpSearch(raw),
  }),
  component: ZeropsHostedLanding,
});
