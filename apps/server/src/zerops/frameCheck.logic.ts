/**
 * Whether a page lets Mate's pane frame it, read from the headers its answer sends (Karel 12-17
 * #904: the Mate server checks the exact address the pane is about to frame, when it opens).
 *
 * The verdict follows the browser's own rule, as zcp's dev-copy notice reads it
 * (`zeropsio/zcp:internal/ops/dev_server_notices.go`, FramingRefusal): a `frame-ancestors`
 * directive decides alone when the answer sends one, every list having to allow the frame's
 * origin; otherwise `X-Frame-Options` DENY or SAMEORIGIN refuses, the page's origin being no
 * Mate origin. A report-only policy limits nothing, and only an HTML answer is drawn in the frame.
 *
 * @module frameCheck.logic
 */

/** The framing headers of one answer, as the page sent them. */
export interface Framing {
  readonly contentType: string | null;
  readonly xFrameOptions: ReadonlyArray<string>;
  readonly contentSecurityPolicy: ReadonlyArray<string>;
}

/** The header that keeps a frame on `origin` from showing the page; `null` when it may. */
export function framingRefusal(framing: Framing, origin: string): string | null {
  const [media] = (framing.contentType ?? "").split(";");
  if (media?.trim().toLowerCase() !== "text/html") return null;
  // Policies the platform joined into one header stand apart by commas; each one must allow it.
  const policies = framing.contentSecurityPolicy.flatMap((header) => header.split(","));
  const ancestors = policies.flatMap((policy) =>
    policy.split(";").flatMap((directive) => {
      const words = directive.trim().split(/\s+/u);
      return words[0]?.toLowerCase() === "frame-ancestors" ? [words.slice(1).join(" ")] : [];
    }),
  );
  if (ancestors.length > 0) {
    const refusing = ancestors.find((sources) => !frameSourcesAllow(sources, origin));
    return refusing === undefined
      ? null
      : `Content-Security-Policy: ${`frame-ancestors ${refusing}`.trim()}`;
  }
  const options = framing.xFrameOptions.join(", ");
  const first = options.split(",")[0]?.trim().toUpperCase();
  return first === "DENY" || first === "SAMEORIGIN" ? `X-Frame-Options: ${options}` : null;
}

const DEFAULT_PORTS: Readonly<Record<string, string>> = { https: "443", http: "80" };

/**
 * Whether a `frame-ancestors` source list matches `origin` (scheme://host[:port]): `*`, a scheme
 * source, or a host source with an optional scheme, a leading `*.` wildcard and a port.
 * `'self'` never matches, the page's origin being no Mate origin; `'none'` matches nothing.
 */
export function frameSourcesAllow(sources: string, origin: string): boolean {
  const [scheme, rest] = origin.toLowerCase().split("://", 2);
  if (scheme === undefined || rest === undefined) return false;
  const [host = "", ownPort] = rest.split(":", 2);
  const port = ownPort ?? DEFAULT_PORTS[scheme];
  for (const source of sources
    .toLowerCase()
    .split(/\s+/u)
    .filter((each) => each.length > 0)) {
    if (source === "*" || source === `${scheme}:`) return true;
    if (source.startsWith("'")) continue;
    const schemed: boolean = source.includes("://");
    const [sourceScheme = "", sourceRest = ""]: ReadonlyArray<string> = schemed
      ? source.split("://", 2)
      : ["https", source];
    if (sourceScheme !== scheme && !(sourceScheme === "http" && scheme === "https")) continue;
    const [sourceHostPort = ""] = sourceRest.split("/", 1);
    const [sourceHost = "", sourcePort] = sourceHostPort.split(":", 2);
    if (sourcePort !== undefined && sourcePort !== "*" && sourcePort !== port) continue;
    if (sourcePort === undefined && ownPort !== undefined) continue;
    if (sourceHost === host || (sourceHost.startsWith("*.") && host.endsWith(sourceHost.slice(1))))
      return true;
  }
  return false;
}

/**
 * The Mate's own project's addresses on Zerops, read off this container's public origin
 * (`https://<hostname>-<subdomainHost>[-<port>].<region>.zerops.app`): every service of one project
 * answers under the same subdomain host and region. Only these the check fetches, so the call
 * cannot be pointed at any other address (no open fetch).
 */
export interface OwnAddresses {
  readonly subdomainHost: string;
  readonly zone: string;
}

const SUBDOMAIN_LABEL = /^([a-z0-9]+)-([a-z0-9]+)(?:-(\d{1,5}))?$/u;

/** The own addresses this public origin names; `undefined` for an origin of no Zerops subdomain. */
export function ownAddressesOf(publicOrigin: string | undefined): OwnAddresses | undefined {
  if (publicOrigin === undefined) return undefined;
  let host: string;
  try {
    host = new URL(publicOrigin.includes("://") ? publicOrigin : `https://${publicOrigin}`)
      .hostname;
  } catch {
    return undefined;
  }
  const dot = host.indexOf(".");
  if (dot < 0) return undefined;
  const label = SUBDOMAIN_LABEL.exec(host.slice(0, dot));
  const zone = host.slice(dot + 1);
  if (label === null || !zone.endsWith("zerops.app")) return undefined;
  return { subdomainHost: label[2]!, zone };
}

/** Whether `url` is one of the own project's addresses: https, its subdomain host, its zone. */
export function isOwnAddress(url: string, own: OwnAddresses): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:" || parsed.port !== "" || parsed.username !== "") return false;
  const host = parsed.hostname;
  const dot = host.indexOf(".");
  if (dot < 0 || host.slice(dot + 1) !== own.zone) return false;
  const label = SUBDOMAIN_LABEL.exec(host.slice(0, dot));
  return label !== null && label[2] === own.subdomainHost;
}
