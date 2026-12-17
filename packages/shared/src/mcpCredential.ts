/**
 * Whether an MCP server's error refuses the credential a session dialled it with (its key or
 * token), in the words servers use. The Mate reads a refused sign-in as one needed again; Tools,
 * for a Mate that says no login's sign-in, offers Add key or Sign in again on it.
 */
const REFUSED_CREDENTIAL = /\b40[13]\b|unauthori[sz]ed|forbidden|invalid[_ ]token|expired/i;

export function mcpCredentialRefused(error: string): boolean {
  return REFUSED_CREDENTIAL.test(error);
}
