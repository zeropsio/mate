import { createFileRoute } from "@tanstack/react-router";

import { ConnectAssistantPage } from "../components/zerops/ConnectAssistantPage";

/** HQ sends a person here from an app's sign-in, the request it made in the address. */
export const Route = createFileRoute("/connect-assistant")({
  validateSearch: (raw: Record<string, unknown>): { readonly request?: string | undefined } => ({
    request: typeof raw.request === "string" && raw.request !== "" ? raw.request : undefined,
  }),
  component: ConnectAssistantRoute,
});

function ConnectAssistantRoute() {
  const { request } = Route.useSearch();
  return <ConnectAssistantPage request={request ?? null} />;
}
