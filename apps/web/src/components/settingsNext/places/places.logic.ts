import type {
  AddressDomain,
  PlaceAddresses,
  PlaceResources,
  PlaceRowRead,
  PlaceSpendRead,
  PublicAddress,
  ServiceMark,
  ServiceTrend,
} from "@t3tools/client-runtime/data/projections/place";
import {
  CHANGE_SITES_WORDS,
  type ChangePartMark,
} from "@t3tools/client-runtime/zerops/changeSites";
import { NOTHING_DEPLOYED, type StopTierStop } from "@t3tools/client-runtime/zerops/flow";
import { becauseSaid } from "@t3tools/client-runtime/zerops/phaseWords";
import { STAGE_RESTARTING, type StageLacks } from "@t3tools/client-runtime/zerops/stageLacks";
import type { ZeropsServiceUsage } from "@t3tools/client-runtime/zerops/topology";

import type { StatusTone } from "~/components/ui/status-mark";
import {
  domainFaceWords,
  needsRecords,
  ZEROPS_ADDRESS_WORDS,
  type FaceTone,
} from "~/components/zerops/addresses/addresses.logic";

/**
 * What a place's Addresses or Vault page stands on: the place's row and its Zerops project, or why
 * there is none to show. Its key is the place's page key or its HQ environment (`placeRowOf`). A
 * place that is not listed once the places are read (hidden, deleted, or a Git Stage with no Zerops
 * project) is not here; it never reads on.
 */
export function placeSubPage(
  read: "reading" | "known",
  rows: ReadonlyArray<PlaceRowRead>,
  place: string,
) {
  const { row, page } = placeRowOf(rows, place);
  if (row !== undefined && page !== undefined && row.git === undefined)
    return { kind: "known", row, projectId: page } as const;
  if (read === "reading" && row === undefined) return { kind: "reading" } as const;
  return { kind: "missing" } as const;
}

/**
 * The row a place's page key names, and the key its page stands at: its own (`placeAnswers`), or,
 * where a link knew only the place's HQ environment, that environment's place, whose page is then
 * opened at its own key. None where neither names a place with a page.
 */
export function placeRowOf(rows: ReadonlyArray<PlaceRowRead>, key: string) {
  const row =
    rows.find(({ page }) => page === key) ??
    rows.find(({ id, page }) => id === key && page !== undefined);
  return { row, page: row?.page };
}

/** One service as a Places list draws it, Dev's and every band's alike (`PlaceServiceList`). */
export interface ServiceLine {
  readonly serviceId: string;
  readonly name: string;
  readonly mark: ServiceMark;
  /** Its hostname and type, said only where the name is pointed at; none for the core. */
  readonly kind: string | undefined;
  /** The platform says it is stopped: its mark and word stand where its scaling would. */
  readonly stopped: boolean;
  /** How many containers it runs of what it may; none while it is stopped. */
  readonly scaling: string | undefined;
  /** It is set to run one container at most. */
  readonly single?: boolean;
  /** Why it runs one container, whole, in place of its scaling (`withContainersWhy`). */
  readonly why?: string;
  /** Its CPU, RAM and Disk, `waiting` while they are read; none where nobody read them. */
  readonly usage: ZeropsServiceUsage | "waiting" | undefined;
}

/** One row of a band's services list: a service, the project's core or the rest, where it costs. */
export interface BandServiceRow extends ServiceLine {
  /** Its whole cents of the place's total (`placeSpend`), where billing answered. */
  readonly cents: number | undefined;
  /**
   * HQ stopped it because the place's setup no longer has it (`withTierStops`): why, said in its
   * mark's tooltip, and whether a person's *Delete* removes it.
   */
  readonly tierStop?: Pick<StopTierStop, "why" | "deletable" | "deleting"> | undefined;
  /** Its technical name, said after the name a Mate's list gives it by role (`mateServiceLines`). */
  readonly detail?: string | undefined;
  /** How it stands, in the tiles' words, where a Mate's list says it for every row. */
  readonly standing?: { readonly mark: ChangePartMark; readonly words: string } | undefined;
  /** Its last day of use, hour by hour, where a Mate's list reads it (`mateServices`). */
  readonly trend?: ServiceTrend | undefined;
}

/** The row of what a place cost outside the services its owner lists: services gone since and rows with no service. */
const OTHER_SPEND = "other-spend";

/**
 * A band's services list: each metered service in the topology's order with its cents where
 * billing answered, then each billed service the topology meters nothing for (the project's core,
 * a service with no container such as a bucket or a shared disk) under its own mark, then what the
 * place cost outside its listed services; each of those only where it cost a cent, so the rows add
 * up to the band's total. Where billing refused, failed or is still read no row names a cost: never
 * a zero.
 */
export function bandServiceRows(
  resources: PlaceResources,
  spend: PlaceSpendRead | undefined,
): ReadonlyArray<BandServiceRow> {
  const read = spend?.kind === "read" ? spend : undefined;
  const costs = new Map(read?.services?.map(({ serviceId, cents }) => [serviceId, cents]));
  const rows = resources.services.map((service): BandServiceRow => ({
    serviceId: service.serviceId,
    name: service.hostname,
    mark: service.mark,
    kind: `${service.hostname} · ${service.type}`,
    stopped: service.stopped,
    scaling: "scaling" in service ? service.scaling : undefined,
    ...("single" in service && service.single ? { single: true } : {}),
    usage: "usage" in service ? service.usage : "waiting",
    cents: costs.get(service.serviceId),
  }));
  if (read?.services === undefined) return rows;
  const shown = new Set(rows.map(({ serviceId }) => serviceId));
  const unmetered = (
    serviceId: string,
    name: string,
    mark: ServiceMark,
    cents: number,
  ): BandServiceRow => ({
    serviceId,
    name,
    mark,
    kind: undefined,
    stopped: false,
    scaling: undefined,
    usage: undefined,
    cents,
  });
  return [
    ...rows,
    ...read.services.flatMap((service) =>
      shown.has(service.serviceId) || service.cents === 0
        ? []
        : [
            // Once its use is read, the topology meters every service that holds a container
            // (`placeResourcesOf`): any other billed service is the core or a storage.
            unmetered(
              service.serviceId,
              service.name,
              service.core ? "core" : "storage",
              service.cents,
            ),
          ],
    ),
    // What no service of the owner's list holds opens nothing on Zerops, as the core does not.
    ...(read.otherCents === 0 ? [] : [unmetered(OTHER_SPEND, "Other", "core", read.otherCents)]),
  ];
}

/**
 * Production's services with why one runs a single container, where its setup says so (HQ's
 * `ReleaseRollout.containers`) and it is set to one now.
 */
export const withContainersWhy = (
  rows: ReadonlyArray<BandServiceRow>,
  containers:
    | ReadonlyArray<{
        readonly service: string;
        readonly containers: string;
        readonly because?: string;
      }>
    | undefined,
): ReadonlyArray<BandServiceRow> =>
  rows.map((row) => {
    if (row.single !== true || row.scaling === undefined) return row;
    const said = containers?.find(({ service }) => service === row.name);
    return said?.containers === "one" && said.because !== undefined
      ? { ...row, why: becauseSaid("1 container", said.because) }
      : row;
  });

/**
 * A place's services with what HQ stopped among them (`stopTierStops`): a stopped service's own row
 * says why and offers its *Delete*, so the fact stands once, on the service it is about. One the
 * list holds no row for (its use unread) gets a row of its own, with nothing to meter.
 */
export function withTierStops(
  rows: ReadonlyArray<BandServiceRow>,
  stops: ReadonlyArray<StopTierStop>,
): ReadonlyArray<BandServiceRow> {
  if (stops.length === 0) return rows;
  const said = (stop: StopTierStop) => ({
    stopped: true,
    tierStop: {
      why: stop.why,
      deletable: stop.deletable,
      ...(stop.deleting === undefined ? {} : { deleting: stop.deleting }),
    },
  });
  const stopOf = new Map(stops.map((stop) => [stop.serviceId, stop] as const));
  const listed = new Set(rows.map(({ serviceId }) => serviceId));
  return [
    ...rows.map((row) => {
      const stop = stopOf.get(row.serviceId);
      return stop === undefined ? row : { ...row, ...said(stop) };
    }),
    ...stops.flatMap((stop): ReadonlyArray<BandServiceRow> =>
      listed.has(stop.serviceId)
        ? []
        : [
            {
              serviceId: stop.serviceId,
              name: stop.hostname,
              mark: "runtime",
              kind: undefined,
              scaling: undefined,
              usage: undefined,
              cents: undefined,
              ...said(stop),
            },
          ],
    ),
  ];
}

/** A state as its mark says it beside an address: one word in its tone, breathing while under way. */
export interface AddressStanding {
  readonly word: string;
  readonly tone: StatusTone;
  readonly moving: boolean;
}

/** One address of a part on its place's page. */
export interface PlacePartLine {
  readonly url: string;
  readonly host: string;
  /** Whether it is offered as a link: the place's one verdict that it answers (`open`). */
  readonly open: boolean;
  /** How it stands, only while it does not answer yet; how its service stands is its part's. */
  readonly standing: AddressStanding | undefined;
  /** Its domain while it waits for the person's DNS records, which stand under it. */
  readonly waiting: AddressDomain | undefined;
}

/** One part of a place with every address it answers at (`placeParts`). */
export interface PlacePart {
  readonly serviceId: string;
  readonly name: string;
  /** How its service stands, as its tile marks it. */
  readonly mark: ChangePartMark;
  /** The word beside its mark, only where it does not simply run. */
  readonly words: string | undefined;
  /** Its addresses in the place's order; none while its Zerops address is off. */
  readonly lines: ReadonlyArray<PlacePartLine>;
  /** It serves the web and its Zerops address is off: nothing reaches it until that is on. */
  readonly off: boolean;
}

const FACE_TONE: Readonly<Record<FaceTone, StatusTone>> = {
  ok: "success",
  warn: "warning",
  busy: "info",
  fail: "danger",
};

/** How a part's service stands, by the platform's word on it (`serviceAnswers`), as a tile says it. */
const PART_STANDING: Readonly<Record<PublicAddress["answers"], Pick<PlacePart, "mark" | "words">>> =
  {
    serves: { mark: "running", words: undefined },
    unknown: { mark: "unknown", words: undefined },
    empty: { mark: "unknown", words: NOTHING_DEPLOYED },
    stopped: { mark: "stopped", words: CHANGE_SITES_WORDS.stopped },
  };

/**
 * How an address stands while it does not answer yet: its domain's own state (waiting for DNS,
 * getting a certificate), else that it is being added or turned on. None once it is open, and none
 * where it is routed live and only its service does not serve: its part's mark says that, once.
 */
function addressStanding(
  address: PublicAddress,
  domain: AddressDomain | undefined,
): AddressStanding | undefined {
  if (address.open) return undefined;
  if (domain !== undefined && domain.face !== "live") {
    const { word, tone } = domainFaceWords(domain.face);
    return { word, tone: FACE_TONE[tone], moving: tone === "busy" };
  }
  if (address.state !== "pending") return undefined;
  return {
    word: address.ownDomain ? domainFaceWords("adding").word : ZEROPS_ADDRESS_WORDS.comingOn,
    tone: "info",
    moving: true,
  };
}

/** Zerops says a service serves once it runs, also while the value it reads is not there. */
const missesValue = (lacks: StageLacks | undefined, service: string): boolean =>
  lacks?.missing.some(({ readers }) => readers.includes(service)) === true;

/**
 * A place's addresses by the part they reach, each part once and in the place's order (the front
 * door's first): how its service stands as its tile's mark and word, then every address it answers
 * at, each saying its own state only while it does not answer yet. A part whose Zerops address is
 * off holds no address: nothing answers at the host turning it on would publish, so none is listed.
 */
export function placeParts(
  place: Pick<PlaceAddresses, "addresses" | "domains">,
  lacks?: StageLacks | undefined,
): ReadonlyArray<PlacePart> {
  const parts = new Map<string, PlacePart & { lines: PlacePartLine[] }>();
  // A domain leads to several parts by path: its records are listed once, at its first address.
  const listed = new Set<AddressDomain>();
  for (const address of place.addresses) {
    const held = parts.get(address.serviceId);
    const part = held ?? {
      serviceId: address.serviceId,
      name: address.service,
      ...(address.answers === "serves" && missesValue(lacks, address.service)
        ? lacks?.restarting === true
          ? { mark: "busy", words: STAGE_RESTARTING }
          : { mark: "unknown", words: "Missing a value" }
        : PART_STANDING[address.answers]),
      lines: [],
      off: address.state === "off",
    };
    if (held === undefined) parts.set(address.serviceId, part);
    if (address.state === "off") continue;
    const domain = place.domains.find(
      ({ domainName }) => domainName === address.host || address.host.startsWith(`${domainName}/`),
    );
    const asks = domain !== undefined && needsRecords(domain.face) && !listed.has(domain);
    if (asks) listed.add(domain);
    part.lines.push({
      url: address.url,
      host: address.host,
      open: address.open,
      standing: addressStanding(address, domain),
      waiting: asks ? domain : undefined,
    });
  }
  return [...parts.values()];
}
