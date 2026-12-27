/**
 * Each login's sign-in to a server, as the Mate says it (`McpServerAgent.signIns`, from that
 * login's running sessions): the web reads it here and never works it out from the agents'
 * states. A Mate that says no login's own gives none, and the conversation's agent alone signs in.
 * A login is named by its agent, and by its label too where the agent has more than one.
 */
import {
  driverKindForAgent,
  PROVIDER_DISPLAY_NAMES,
  type McpLoginSignIn,
  type McpServerEntry,
  type McpServersList,
  type ProviderDriverKind,
  type ProviderInstanceId,
  type ZeropsLogin,
} from "@t3tools/contracts";

/** A login the Mate signs in or out of a server, and its name for people. */
export interface McpSigner {
  readonly instanceId: ProviderInstanceId;
  readonly driver: ProviderDriverKind;
  readonly agent: string;
}

/** One login's sign-in to a server: it needs one, or holds one. */
export type McpSignInVerdict = McpLoginSignIn["signIn"];

export interface McpAgentSignIn {
  readonly signer: McpSigner;
  readonly signIn: McpSignInVerdict;
}

/** The Mate's logins as its agent-auth feed lists them: what names a login. */
export type McpLogins = ReadonlyArray<Pick<ZeropsLogin, "id" | "agent" | "label">>;

/** A login's name: its agent's, and its label after it where the agent has more than one. */
function signerName(driver: ProviderDriverKind, instanceId: string, logins: McpLogins): string {
  const agent = PROVIDER_DISPLAY_NAMES[driver] ?? driver;
  const own = logins.filter((login) => driverKindForAgent(login.agent) === driver);
  const label = own.find((login) => login.id === instanceId)?.label.trim() ?? "";
  return own.length > 1 && label !== "" ? `${agent} · ${label}` : agent;
}

/**
 * Each login the Mate says the sign-in of: the conversation's own (`instanceId`) first, then its
 * agent's others (`driver`).
 */
export function mcpAgentSignIns(
  entry: McpServerEntry | undefined,
  driver: ProviderDriverKind | null,
  logins: McpLogins,
  instanceId: ProviderInstanceId | null = null,
): ReadonlyArray<McpAgentSignIn> {
  const near = ({ signer }: McpAgentSignIn) =>
    signer.instanceId === instanceId ? 2 : signer.driver === driver ? 1 : 0;
  return (entry?.agents ?? [])
    .flatMap((found) =>
      (found.signIns ?? []).map((each): McpAgentSignIn => ({
        signer: {
          instanceId: each.instanceId,
          driver: found.driver,
          agent: signerName(found.driver, each.instanceId, logins),
        },
        signIn: each.signIn,
      })),
    )
    .toSorted((a, b) => near(b) - near(a));
}

/** Each login's sign-in to the server of `name` in a Mate's list (`mcpAgentSignIns`). */
export function mcpServerSignIns(
  list: McpServersList | null,
  name: string,
  driver: ProviderDriverKind | null,
  logins: McpLogins,
  instanceId: ProviderInstanceId | null = null,
): ReadonlyArray<McpAgentSignIn> {
  return mcpAgentSignIns(
    list?.servers.find((server) => server.name === name),
    driver,
    logins,
    instanceId,
  );
}

/** Whether `signer` still needs a sign-in, as the Mate last said: its dialog stands while it does. */
export function mcpSignInWaits(signIns: ReadonlyArray<McpAgentSignIn>, signer: McpSigner): boolean {
  return signIns.some(
    (item) => item.signer.instanceId === signer.instanceId && item.signIn === "needed",
  );
}
