/**
 * Whether a login needs a sign-in to an MCP server, as only the agent can say: from what that
 * login's running sessions on the Mate report, any conversation's, a crewmate's included. A login
 * with no running session that lists the server has no answer: nothing is guessed from its files.
 *
 * @module mcpSignIn
 */
import type { McpLoginSignIn, McpServerAuthView } from "@t3tools/contracts";

import type { McpLiveServer } from "../../spi/mcpLive.ts";

/** What the agents' configs say of how a server signs in. */
export interface McpSignInServer {
  /** A URL server: only those sign in. */
  readonly remote: boolean;
  readonly auth: McpServerAuthView | undefined;
  /** It sends headers: a key, unless an agent says it holds an OAuth sign-in. */
  readonly headers: boolean;
}

/** A server's refusal of the credential a session dialled it with. */
const REFUSED_CREDENTIAL = /\b40[13]\b|unauthori[sz]ed|forbidden|invalid[_ ]token|expired/i;

/**
 * Whether a server signs in: its config says it does (OAuth, or the person's own app), or a
 * running session of any agent reports it asking for one or holding one. A public address, a key
 * and a command don't.
 */
export function mcpServerSignsIn(
  server: McpSignInServer,
  reports: ReadonlyArray<McpLiveServer>,
): boolean {
  if (!server.remote || server.auth?.kind === "none") return false;
  const holds = reports.some((report) => report.signedIn === true);
  if (server.headers && !holds) return false;
  return (
    server.auth?.kind === "oauth" ||
    server.auth?.kind === "oauth-app" ||
    holds ||
    reports.some((report) => report.state === "needs-auth")
  );
}

/**
 * One login's sign-in to a server that signs in (`mcpServerSignsIn`), from the server as each of
 * its running sessions reports it; `undefined` where none reports it, or the login can't sign in
 * from Mate (`signs`: `ProviderAdapterMcp.signIn`). A session the server refused with its
 * credential needs a sign-in again.
 */
export function mcpLoginSignIn(
  signsIn: boolean,
  reports: ReadonlyArray<McpLiveServer>,
  signs: boolean,
): McpLoginSignIn["signIn"] | undefined {
  if (!signsIn || !signs || reports.length === 0) return undefined;
  const refused = (report: McpLiveServer) =>
    report.state === "failed" && REFUSED_CREDENTIAL.test(report.error ?? "");
  if (reports.some((report) => report.state === "needs-auth" || refused(report))) return "needed";
  // An agent that can't say whether it holds a sign-in (Claude Code) holds one once connected.
  const holds = reports.some(
    (report) =>
      report.signedIn === true || (report.state === "connected" && report.signedIn !== false),
  );
  return holds ? "signed-in" : undefined;
}
