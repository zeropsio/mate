/**
 * What the page that lets an app use Mate decides on its own: which addresses it ever sends the
 * person to, and how it names the app. An app's name is only what it says of itself; the host its
 * sign-in returns to is what HQ checked, so where that host is none of the known makers' the host
 * leads and the name comes second.
 */

/** The makers whose apps people connect, by the hosts their sign-ins return to (and their subdomains). */
const MAKER_HOSTS = ["chatgpt.com", "openai.com", "claude.ai", "claude.com", "grok.com", "x.ai"];

/** The person's own computer: where a command-line tool's sign-in returns to. */
function isLoopback(hostname: string): boolean {
  return (
    hostname === "localhost" || hostname === "[::1]" || /^127(?:\.\d{1,3}){3}$/u.test(hostname)
  );
}

/** A host as HQ says it (`chatgpt.com`, `127.0.0.1:53682`) without its port; `null` for none. */
function hostnameOf(host: string): string | null {
  try {
    return new URL(`http://${host}`).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/** The address the page may send the person to: `https:`, or `http:` on this computer; else `null`. */
export function followedAddress(address: string): string | null {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  if (url.protocol === "https:") return url.href;
  if (url.protocol === "http:" && isLoopback(url.hostname.toLowerCase())) return url.href;
  return null;
}

export interface AssistantNamed {
  /** What the page's question names: the app's name, or the host where that is no maker's. */
  readonly lead: string;
  /** The other of the two, under the question; `null` where there is nothing more to say. */
  readonly line: string | null;
  /** Whether the host backs the name: only then does its mark show a maker's logo. */
  readonly backed: boolean;
}

/** How the page names the app that asks. */
export function assistantNamed(request: {
  readonly name: string;
  readonly returnHost: string;
}): AssistantNamed {
  const name = request.name.trim();
  const host = request.returnHost.trim();
  const hostname = hostnameOf(host);
  if (hostname !== null && name !== "") {
    if (isLoopback(hostname)) return { lead: name, line: "On your computer", backed: true };
    if (MAKER_HOSTS.some((maker) => hostname === maker || hostname.endsWith(`.${maker}`)))
      return { lead: name, line: host, backed: true };
  }
  return { lead: host, line: name === "" ? null : `Calls itself ${name}`, backed: false };
}
