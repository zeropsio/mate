import { expect, it } from "vite-plus/test";

import { mcpServerFinished } from "./mcpFinished.ts";

// witness: packages/client-runtime/src/zerops/mcpFinished.ts | if (input.auth === "oauth" || input.auth === "oauth-app") { → if (input.auth === "oauth") {
it("ZV-MCPFINISHED: A card for a server that signs in is finished for an agent only once that agent reports it connected or its login's sign-in done, and any other card once the agent has it, connected, connecting or unable to say; breaks: a server needing a sign-in reads finished at Add while no session runs, and the Mate is told before the person signed in", () => {
  const rows = [
    { auth: "oauth", state: "configured", signIn: undefined, finished: false },
    { auth: "oauth-app", state: "configured", signIn: undefined, finished: false },
    { auth: "oauth", state: "connecting", signIn: undefined, finished: false },
    { auth: "oauth", state: "needs-auth", signIn: "needed", finished: false },
    { auth: "oauth", state: "connected", signIn: undefined, finished: true },
    { auth: "oauth-app", state: "configured", signIn: "signed-in", finished: true },
    { auth: "header", state: "configured", signIn: undefined, finished: true },
    { auth: "header", state: "connecting", signIn: undefined, finished: true },
    { auth: "none", state: "connected", signIn: undefined, finished: true },
    { auth: "header", state: "failed", signIn: undefined, finished: false },
    { auth: "none", state: "disabled", signIn: undefined, finished: false },
    { auth: "header", state: undefined, signIn: undefined, finished: false },
  ] as const;
  expect(rows.map(({ auth, state, signIn }) => mcpServerFinished({ auth, state, signIn }))).toEqual(
    rows.map((row) => row.finished),
  );
});
