import {
  type McpLoginSignIn,
  type McpServerState,
  ProviderDriverKind,
  ProviderInstanceId,
} from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { mcpServerFinished } from "./mcpFinished.ts";

const agent = {
  driver: ProviderDriverKind.make("codex"),
  instanceId: ProviderInstanceId.make("codex"),
};

function entry(
  state: McpServerState | undefined,
  signIn: McpLoginSignIn["signIn"] | undefined,
  reportsState: boolean | undefined,
) {
  if (state === undefined) return { agents: [] };
  return {
    agents: [
      {
        driver: agent.driver,
        state,
        ...(signIn === undefined ? {} : { signIns: [{ instanceId: agent.instanceId, signIn }] }),
        ...(reportsState === undefined ? {} : { reportsState }),
      },
    ],
  };
}

// witness: packages/client-runtime/src/zerops/mcpFinished.ts | input.auth === "oauth" || input.auth === "oauth-app" → input.auth === "oauth"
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
  expect(
    rows.map(
      ({ auth, state, signIn }) =>
        mcpServerFinished({ auth, agent, entry: entry(state, signIn, true) }).finished,
    ),
  ).toEqual(rows.map((row) => row.finished));
});

// witness: packages/client-runtime/src/zerops/mcpFinished.ts | agent?.reportsState === false → agent?.reportsState !== true
it("ZV-MCPUNREPORTED: A server that signs in is finished at configured for an agent that reports no server state at all, since it can never say more, and never where the Mate doesn't say whether the agent reports; breaks: Grok Build's or Antigravity's card waits forever and the Mate is never told, or an older Mate's card reads done before the sign-in", () => {
  const rows = [
    { auth: "oauth", state: "configured", reportsState: false, finished: true },
    { auth: "oauth-app", state: "configured", reportsState: false, finished: true },
    { auth: "oauth", state: "disabled", reportsState: false, finished: false },
    { auth: "oauth", state: "configured", reportsState: undefined, finished: false },
    { auth: "oauth", state: "configured", reportsState: true, finished: false },
  ] as const;
  expect(
    rows.map(
      ({ auth, state, reportsState }) =>
        mcpServerFinished({ auth, agent, entry: entry(state, undefined, reportsState) }).finished,
    ),
  ).toEqual(rows.map((row) => row.finished));
});
