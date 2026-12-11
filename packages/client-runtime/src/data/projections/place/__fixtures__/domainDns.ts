/**
 * A design fixture's domain records, by the place door's own rule (`dnsAdvice`): fixtures carry
 * what the door answers and never work records out themselves.
 */
import { dnsAdvice, type DomainDns, type PlaceIps } from "../../../../zerops/placeAddresses.ts";

export const fixtureDns = (domainName: string, ips: PlaceIps): DomainDns =>
  dnsAdvice(domainName, ips);
