/**
 * The Addresses page's writes in the open organization, and the platform's refusals of them as a
 * person is told them.
 */
import { listWords } from "@t3tools/shared/listWords";
import type { ZeropsWrite } from "./zeropsWrite";

/** A write the page asks for, in the open organization. */
export type AddressWrite = Extract<
  ZeropsWrite,
  {
    readonly kind:
      | "add-domain"
      | "remove-domain"
      | "check-domain-dns"
      | "enable-subdomain-access"
      | "disable-subdomain-access"
      | "open-port"
      | "change-port"
      | "close-port"
      | "request-ipv4";
  }
>;

/** A port kept for web addresses. */
export const RESERVED_WORDS = "80 and 443 are kept for web addresses. Pick another port.";
/** A port outside what Zerops opens. */
export const RANGE_WORDS = "Pick a public port from 10 to 65435.";

/** The platform's refusals the page can meet, as a person is told them. */
const TROUBLE: Readonly<Record<string, string>> = {
  publicHttpRoutingInvalidDomainNameFQDN: "Enter a full domain name, like shop.com.",
  publicHttpRoutingServiceStackDoesNotSupportHttp:
    "That service doesn't serve web pages. Point the domain at another one.",
  portNotSupported: "That service can't open this port directly.",
  publicPortRoutingReservedPort: RESERVED_WORDS,
  portOutOfRange: RANGE_WORDS,
  publicIpTypeNotSupported:
    "A port on IPv4 needs your own IPv4. Get one under IP addresses, or open it on IPv6.",
  publicPortRoutingInvalidIpFormat:
    "Zerops didn't take one of the addresses. Give each with its mask, like 2001:db8::1/128.",
};

/**
 * A refusal's sentence by its code, naming what the write named; `undefined` for a code the page
 * does not know.
 */
export function addressTrouble(code: string | undefined, write?: AddressWrite): string | undefined {
  if (code === "publicHttpRoutingDuplicateDomainNameInAnotherRouting") {
    const named = write?.kind === "add-domain" ? listWords(write.domains, "or") : "That domain";
    return `${named} is already in use on Platform.`;
  }
  return code === undefined ? undefined : TROUBLE[code];
}
