import { createFileRoute } from "@tanstack/react-router";

import { MacInstallPage } from "../components/mac/MacInstallPage";

// It renders before the account (`-accountGate.ts`): the address goes to people not signed in.
export const Route = createFileRoute("/mac")({
  component: MacInstallPage,
});
