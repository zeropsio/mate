import type { ZeropsProject } from "../../../zerops/api/project.ts";
import { comparableIp, type DomainFace, type PlaceIps } from "../../../zerops/placeAddresses.ts";
import type { PublicRoutingDomain, PublicRoutingValue } from "../../families/publicRouting.ts";

/**
 * The shared IPv4 of each region, by the name its project zones carry: a project's zone answers on
 * it while `publicIpV4Shared` is on (`dig +short A <zone>`, read 2026-10-14). The platform's rows
 * name it nowhere.
 */
const SHARED_IPV4: Readonly<Record<string, string>> = { prg1: "93.185.106.128" };

/** The region a project lives in, from its zone (`<id>.prg1-zerops.zone`) or subdomain host. */
function regionOf(project: Pick<ZeropsProject, "publicZone" | "zeropsSubdomainHost">) {
  const zone = /\.([a-z0-9]+)-zerops\.zone\.?$/u.exec(project.publicZone ?? "");
  if (zone !== null) return zone[1];
  const host = /\.([a-z0-9]+)\.zerops\.app\.?$/u.exec(project.zeropsSubdomainHost ?? "");
  return host?.[1];
}

export function placeIps(project: ZeropsProject): PlaceIps {
  const region = regionOf(project);
  const sharedV4 = region === undefined ? undefined : SHARED_IPV4[region];
  return {
    ...(project.publicIpV6 === undefined ? {} : { v6: project.publicIpV6 }),
    ...(project.publicIpV4 == null ? {} : { ownV4: project.publicIpV4 }),
    ...(sharedV4 === undefined ? {} : { sharedV4 }),
    ...(project.publicZone === undefined ? {} : { zone: project.publicZone }),
    zoneHasSharedV4: project.publicIpV4Shared === true,
  };
}

/** Whether the DNS check found the domain at an address that is none of the project's. */
function foundElsewhere(domain: PublicRoutingDomain, ips: PlaceIps): boolean {
  const ours = new Set(
    [ips.v6, ips.ownV4, ips.sharedV4].filter((ip) => ip !== undefined).map(comparableIp),
  );
  const found = domain.resolvedIps ?? [];
  return found.some((ip) => !ours.has(comparableIp(ip)));
}

/**
 * A routed domain's face, from its DNS check and certificate alone: each of Zerops's check states
 * its own (`PENDING` is Zerops putting it in place, `CHECKING` its look under way).
 */
export function domainFace(
  routing: PublicRoutingValue,
  domain: PublicRoutingDomain,
  ips: PlaceIps,
): DomainFace {
  if (domain.sslError !== undefined) return "certificate-failed";
  if (domain.dnsCheckStatus === "PENDING") return "setting-up";
  if (domain.dnsCheckStatus === "CHECKING") return "checking";
  if (domain.dnsCheckStatus !== "OK")
    return domain.dnsCheckStatus === "FAILED" && foundElsewhere(domain, ips) ? "elsewhere" : "dns";
  if (!routing.sslEnabled) return "live";
  return certificateServes(domain) ? "live" : "certificate";
}

/** A certificate being renewed is the one in place still serving. */
export function certificateServes(domain: PublicRoutingDomain): boolean {
  return domain.sslStatus === "ACTIVE" || domain.sslStatus === "BEING_RENEWED";
}
