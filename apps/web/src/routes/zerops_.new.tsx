import { createFileRoute } from "@tanstack/react-router";

import { ZeropsNewProjectRoute } from "../components/zerops/ZeropsNewProjectHost";

/**
 * `/zerops/new`: New project, as a page in the main column beside the menu. New project actions
 * open this address directly.
 */
export const Route = createFileRoute("/zerops_/new")({
  component: ZeropsNewProjectRoute,
});
