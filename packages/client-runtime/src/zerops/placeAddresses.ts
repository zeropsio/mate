// Every way the internet reaches one place: the shapes `data/projections/place/applicationPlaces.ts`
// derives and every surface that shows a place's addresses reads.
import { PHASE_WORDS } from "./phaseWords.ts";

/** The stop an address serves: a Mate's Draft, a change's preview, a main's preview, a Stage or the Production. */
export type AddressPlace = keyof typeof PHASE_WORDS;
/** A place's address, a crewmate's copy, or a Mate's own dev copy whatever it holds (`MateDevSite`). */
export type AddressKind = AddressPlace | "crew" | "dev";
/** Whether an address's service serves, is unread, holds nothing, is stopping or has stopped (`addressAnswers`). */
export type Answers = "serves" | "unknown" | "empty" | "stopping" | "stopped";

/**
 * A preview of a Mate that wakes previews, or a Draft's dev copy of a Mate that wakes dev copies,
 * by its run: stopped after an hour unused (`asleep`), or started again on a press (`waking`).
 * zcp's runs own it (`previewRunStands`).
 */
export type PreviewSleep = "asleep" | "waking";

/** The Accepted version a change's preview runs: its latest. */
type PreviewPlacement = { readonly kind: "version"; readonly number: number };

/** One address of an application as the Browser, the pill, the panel and the Draft pane list it. */
export interface AppAddress {
  readonly key: string;
  readonly host: string;
  readonly url: string;
  readonly place: AddressPlace;
  readonly kind: AddressKind;
  readonly environmentId?: string;
  readonly projectId?: string;
  /**
   * The Mate whose site it is; `stopped` where Zerops lists that Mate stopped (`matesStopped`):
   * nothing of it serves or wakes until it starts.
   */
  readonly mate?: {
    readonly projectId: string;
    readonly name: string;
    readonly stopped?: true;
  };
  readonly part?: string;
  /** A place address on the project's own domain, as `applicationPlaces` says it. */
  readonly ownDomain?: boolean;
  /** The address people open at its place, as `applicationPlaces` marks it (`PublicAddress`). */
  readonly frontDoor?: true;
  readonly serviceType?: string | undefined;
  readonly change?: {
    readonly number: number;
    readonly preview?: PreviewPlacement;
    /** A Draft's pooled copy's lease acquisition, which tells this lease from a later one. */
    readonly acquiredAt?: string;
    /**
     * The part a Draft's copy or its Preview serves, by its stage hostname (`HqRun.part`): where
     * it runs next.
     */
    readonly part?: string;
  };
  /** Where its routing stands (`applicationPlaces`). */
  readonly state: PublicAddressState;
  readonly answers: Answers;
  /**
   * Whether it is open: routed live and serving, by the place directory's one rule (`isOpen`),
   * said once where the address is listed. Every surface opens, offers and counts by it.
   */
  readonly open: boolean;
  /**
   * A preview or a Draft its Mate wakes, asleep or waking: listed though not open (`isListed`),
   * and opening it wakes it. Absent on every other address.
   */
  readonly sleep?: PreviewSleep;
  /**
   * Whether a surface lists it: open, or a preview or Draft its Mate wakes when opened. The
   * Browser's versions and a review's addresses list by it.
   */
  readonly listed: boolean;
  /**
   * A newer version of it builds while it serves the one before (its place deploying, its run
   * building): what opens at it is that previous version until the build ends. Absent otherwise.
   */
  readonly building?: true;
  readonly tab: string;
  readonly line: ReadonlyArray<string>;
  readonly versionKey: string | undefined;
}

/** Whether a surface lists an address: open, or a preview or Draft its Mate wakes when opened. */
export const isListed = (address: Pick<AppAddress, "open" | "sleep">): boolean =>
  address.open || address.sleep !== undefined;

/** One place's version line, for a place that runs a version without a public address. */
export interface PlaceVersionLine {
  readonly kind: "stage" | "production";
  readonly environmentId: string | undefined;
  readonly projectId: string | undefined;
  readonly label: string | undefined;
  /** What a Stage runs in words: the title of the merged change it was built from, where known. */
  readonly title?: string | undefined;
  readonly line: ReadonlyArray<string>;
}

/** Which address a list opens first: an application's, a panel's host or a conversation's. */
export type VersionsFrom =
  | { readonly kind: "application" }
  | { readonly kind: "panel"; readonly host: string }
  | {
      readonly kind: "conversation";
      readonly mateProjectId: string;
      readonly draftKey?: string;
    };

/**
 * Where an address stands, by the one rule (`applicationPlaces.ts`): `live` where a routing serves
 * it; `pending` where it is routed or its service's switch is on and nothing serves it yet; `off`
 * where its service serves the web with its switch off: the address turning it on publishes.
 */
export type PublicAddressState = "live" | "pending" | "off";

/** One address a place answers at, or will. */
export interface PublicAddress {
  /** The service it reaches, by hostname. */
  readonly service: string;
  readonly serviceId: string;
  readonly port: number;
  readonly url: string;
  /** The URL without its scheme: what a row shows and what a person copies. */
  readonly host: string;
  /** A domain of the project's own, not the platform's `*.zerops.app` subdomain. */
  readonly ownDomain: boolean;
  readonly state: PublicAddressState;
  /** Whether its service serves, by the platform (`serviceAnswers`). */
  readonly answers: Answers;
  /** Routed live and serving, by the place directory's one rule (`isOpen`). */
  readonly open: boolean;
  /**
   * The address people open at this place, one at most: the best of its front door's, the part the
   * application names, or, where the place runs none, of its one part. Absent on every other.
   */
  readonly frontDoor?: true;
}

/** Where a place answers: what its rows show and open, whatever serves it (`applicationPlaces`). */
export type PlaceDoor = Pick<
  PublicAddress,
  "service" | "url" | "host" | "ownDomain" | "state" | "answers" | "open" | "frontDoor"
>;

/**
 * How far a domain is from answering, in the order a new one goes through:
 * - `adding`: our own add, sent and not in the routings yet;
 * - `removing`: our own removal, sent and still in the routings;
 * - `setting-up`: Zerops has not put it in place on its balancer yet (`PENDING`): no DNS problem;
 * - `checking`: Zerops is looking its DNS up now (`CHECKING`);
 * - `dns`: the person's DNS not pointing here yet (pointing nowhere, or not at every address);
 * - `elsewhere`: the DNS check found it at another address;
 * - `certificate`: the DNS is right, its certificate on its way;
 * - `certificate-failed`: the certificate could not be installed;
 * - `live`: it answers.
 */
export type DomainFace =
  | "adding"
  | "removing"
  | "setting-up"
  | "checking"
  | "dns"
  | "elsewhere"
  | "certificate"
  | "certificate-failed"
  | "live";

/** Where a domain or a path of it leads: a service's web port. */
export interface AddressTarget {
  readonly serviceId: string;
  /** The service's hostname, or its id while the service is not read. */
  readonly serviceName: string;
  readonly port: number;
  readonly path: string;
}

export interface AddressDomain {
  readonly routingId: string;
  readonly domainName: string;
  /** Every domain its routing holds, this one included: removing one keeps the others. */
  readonly routingDomains: ReadonlyArray<string>;
  /** Where it leads, its routing's locations in order. */
  readonly targets: ReadonlyArray<AddressTarget>;
  readonly sslEnabled: boolean;
  /** Its routing's static CDN, as the row says it: sent again with any change to its domains. */
  readonly cdnEnabled?: boolean;
  readonly face: DomainFace;
  /** The address it answers at once live: its first location's. */
  readonly url: string;
  /** What the last DNS check found it at; empty while it points nowhere. */
  readonly resolvedIps: ReadonlyArray<string>;
  /** Who answers for its DNS: where the person adds its records. */
  readonly nameServers: ReadonlyArray<string>;
  /** When the platform last looked it up, on its clock. */
  readonly checkedAt?: string;
  /** Why its certificate could not be installed, as the platform says it. */
  readonly sslError?: string;
  /** The records it needs at the person's DNS provider (`dnsAdvice`). */
  readonly dns: DomainDns;
}

/** A service's zerops.app address and its switch: one per service that serves the web. */
export interface ZeropsAddress {
  readonly serviceId: string;
  readonly serviceName: string;
  /** Whether its zerops.app address is on (`subdomainAccess`). */
  readonly on: boolean;
  /** The person asked to close this address and Zerops has yet to confirm it. */
  readonly closing?: true;
  /** Its addresses while on, one per web port. */
  readonly hosts: ReadonlyArray<{
    readonly port: number;
    readonly url: string;
    readonly host: string;
  }>;
  /** The web port turning it on publishes: its lowest. */
  readonly port: number;
}

export interface PlaceIps {
  /** The project's own IPv6: every project has one. */
  readonly v6?: string;
  /** The project's own IPv4, the paid add-on; absent while it has none. */
  readonly ownV4?: string;
  /**
   * The region's shared IPv4, free, for web traffic only: an A record may point at it, with an
   * AAAA at `v6` beside it. Absent for a region this build does not know.
   */
  readonly sharedV4?: string;
  /** The project's own DNS name, the target of a CNAME. */
  readonly zone?: string;
  /** Whether that name answers on the shared IPv4 too, not only on `v6` (`publicIpV4Shared`). */
  readonly zoneHasSharedV4: boolean;
}

/** One port opened straight to the internet, and who may connect. */
export interface DirectPort {
  readonly id: string;
  readonly serviceId: string;
  readonly serviceName: string;
  /** `IP_V6` or `IP_V4`. */
  readonly publicIpType: string;
  readonly publicPort: number;
  readonly internalPort: number;
  /** `tcp` or `udp`. */
  readonly internalProtocol: string;
  /** `WHITELIST`: only `ranges` may connect; `BLACKLIST`: everyone but them. */
  readonly firewallPolicy: string;
  readonly ranges: ReadonlyArray<string>;
  /** Open, or our own write to it sent and not in the routings yet (`opening`, …). */
  readonly face: "opening" | "changing" | "removing" | "live";
  /** Where a client connects, `[ipv6]:port` or `ipv4:port`; absent while the IP is not read. */
  readonly address?: string;
}

/** A service port a domain may point at, or one that may be opened straight to the internet. */
export interface ServicePortChoice {
  readonly serviceId: string;
  readonly serviceName: string;
  readonly port: number;
  readonly protocol: string;
}

export interface PlaceAddresses {
  /** `reading` until services, routings and the project are read; `failed` where any is refused. */
  readonly state: "ready" | "reading" | "failed";
  /** Every address: the front door's first, then own domains, then by service and port. */
  readonly addresses: ReadonlyArray<PublicAddress>;
  readonly domains: ReadonlyArray<AddressDomain>;
  readonly zerops: ReadonlyArray<ZeropsAddress>;
  readonly ips: PlaceIps;
  /** The ports, read apart: a viewer refused them still sees the rest. */
  readonly portsState: "ready" | "reading" | "failed";
  readonly ports: ReadonlyArray<DirectPort>;
  /** Web ports a new domain may point at, by service. */
  readonly webTargets: ReadonlyArray<ServicePortChoice>;
  /** Ports that may be opened straight to the internet, by service. */
  readonly portTargets: ReadonlyArray<ServicePortChoice>;
  /** The organization's routings are refused to the viewer: demand the project's own listing. */
  readonly readsProject: boolean;
  /**
   * The platform says nothing deployed runs here: it has runtimes, and every one holds no deploy
   * (`activeAppVersion: null`). False where one runs a deploy, or that is not read.
   */
  readonly nothingDeployed: boolean;
  /** The addresses a routing serves: the one rule a surface counts as open and offers to open. */
  readonly open: ReadonlyArray<PublicAddress>;
  /**
   * Where people open it is on its way: its address waits for its routing, or the first deploy that
   * brings one still settles. Zerops says a routing seconds after the service it serves runs.
   */
  readonly opening?: true | undefined;
  /** Its services that stop, are stopped or are gone (`servicesDown`): a copy on one serves nothing. */
  readonly down?: ReadonlyArray<string> | undefined;
  /** Read in full and holding no domain of its own: a domain is worth offering. */
  readonly lacksOwnDomain: boolean;
  /** Why none of its addresses is marked where people open it (`UnmarkedDoor`); none otherwise. */
  readonly unmarked?: UnmarkedDoor | undefined;
}

/**
 * Why a place whose parts answer stands at no address people open (no `PublicAddress.frontDoor`):
 * the application names no front door and several parts answer (`unnamed`); its front door runs
 * here but is not public (`off`: its address is offered, turned off); its front door runs only in
 * another place while several other parts answer here (`absent`); or the part it names runs in no
 * place of the application, renamed or removed, while several parts answer here (`gone`). Only the
 * marking rule tells them apart.
 */
export type UnmarkedDoor =
  | { readonly kind: "unnamed"; readonly parts: ReadonlyArray<string> }
  | { readonly kind: "off"; readonly part: string }
  | { readonly kind: "absent"; readonly part: string }
  | { readonly kind: "gone"; readonly part: string; readonly parts: ReadonlyArray<string> };

/** A project's addresses before anything of them is read, and outside an account. */
export const NOT_READ_ADDRESSES: PlaceAddresses = {
  state: "reading",
  addresses: [],
  domains: [],
  zerops: [],
  ips: { zoneHasSharedV4: false },
  portsState: "reading",
  ports: [],
  webTargets: [],
  portTargets: [],
  readsProject: false,
  nothingDeployed: false,
  open: [],
  lacksOwnDomain: false,
};

export interface DnsRecord {
  readonly type: "A" | "AAAA" | "CNAME";
  /** The record's name: the domain itself, in full. */
  readonly name: string;
  readonly value: string;
}

/** What one domain needs at the person's DNS provider (`dnsAdvice`). */
export interface DomainDns {
  readonly records: ReadonlyArray<DnsRecord>;
  /** Both records are needed: the A points at the shared IPv4. */
  readonly bothRequired: boolean;
  /** The one-record way, and whether it reaches IPv4 yet; none where it is not offered. */
  readonly cnames: ReadonlyArray<DnsRecord & { readonly ipv4: boolean }>;
  /** What a wildcard's certificate needs, whichever way it points. */
  readonly certificates: ReadonlyArray<DnsRecord>;
}

/** An address as compared: an IPv6 one written out in full, so two spellings of one are equal. */
export function comparableIp(address: string): string {
  const text = address.trim().toLowerCase();
  if (!text.includes(":")) return text;
  const [head = "", tail] = text.split("::");
  const left = head === "" ? [] : head.split(":");
  const right = tail === undefined || tail === "" ? [] : tail.split(":");
  const gap = tail === undefined ? 0 : Math.max(0, 8 - left.length - right.length);
  return [...left, ...Array.from({ length: gap }, () => "0"), ...right]
    .map((group) => group.replace(/^0+(?=.)/u, ""))
    .join(":");
}

/**
 * The records a domain needs at the person's DNS provider. An A at the project's own IPv4, else
 * at the region's shared one, and an AAAA at its IPv6: the pair works for a domain and for any
 * subdomain of it. On the shared IPv4 the AAAA is required, not only advised: the shared address
 * tells its projects' domains apart by it.
 *
 * `cnames` holds the one-record way, at the project's zone: for a subdomain, or an apex where the DNS
 * provider flattens CNAMEs. The zone answers on the project's IPv6, and on the shared IPv4 only
 * while that is included in it (`ipv4`); with an IPv4 of the project's own, whether the zone
 * answers there is unread, so no CNAME is offered.
 *
 * A wildcard (`*.shop.com`) takes the same records under its own name, and its certificate a
 * CNAME more: `_acme-challenge.shop.com` at `shop.com.zerops.zone`, Zerops' DNS-01 answer.
 */
export function dnsAdvice(domainName: string, ips: PlaceIps): DomainDns {
  const v4 = ips.ownV4 ?? ips.sharedV4;
  const records: DnsRecord[] = [];
  if (v4 !== undefined) records.push({ type: "A", name: domainName, value: v4 });
  if (ips.v6 !== undefined) records.push({ type: "AAAA", name: domainName, value: ips.v6 });
  const wildcardOf = domainName.startsWith("*.") ? domainName.slice(2) : undefined;
  return {
    records,
    bothRequired: ips.ownV4 === undefined && v4 !== undefined,
    cnames:
      ips.zone !== undefined && (ips.zoneHasSharedV4 || ips.ownV4 === undefined)
        ? [{ type: "CNAME", name: domainName, value: ips.zone, ipv4: ips.zoneHasSharedV4 }]
        : [],
    certificates:
      wildcardOf === undefined
        ? []
        : [
            {
              type: "CNAME",
              name: `_acme-challenge.${wildcardOf}`,
              value: `${wildcardOf}.zerops.zone`,
            },
          ],
  };
}
