import type {
  AddressDomain,
  PlaceAddresses,
  PlaceDoor,
  PlaceSpendRead,
  ProjectTopologySnapshot,
  SettingsAccessRead,
} from "@t3tools/client-runtime/data";
import { offered, type AppAddress } from "@t3tools/client-runtime/zerops/appAddresses";
import { PLACE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import {
  formatAmount,
  zeropsServiceRow,
  zeropsTypeLabel,
  zeropsTypeShort,
} from "@t3tools/client-runtime/zerops/serviceMap";
import { pairName, servicePairs } from "@t3tools/client-runtime/zerops/servicePairs";
import type { DraftModeRows } from "@t3tools/client-runtime/zerops/draftModes";
import type { GroupFlowStop } from "@t3tools/client-runtime/zerops/groupFlow";
import { environmentTitle, placeLineAddress } from "@t3tools/client-runtime/zerops/work/placeLine";
import {
  isPoolServiceType,
  type ZeropsServiceUsage,
  type ZeropsTopologyService,
} from "@t3tools/client-runtime/zerops/topology";
import type { StageLine } from "@t3tools/client-runtime/zerops/work/stageLine";
import { gitTokenGuide } from "@t3tools/shared/gitTokenGuide";
import type { BadgeTone } from "~/components/ui/badge";
import { domainFaceWords, type FaceTone } from "~/components/zerops/addresses/addresses.logic";
import type { PlaceLine } from "~/components/zerops/projects/projectCard.logic";
import { placeServiceTable, type PlaceServiceRow } from "~/components/zerops/place/place.logic";
import { fixProblemOf, placeStateWord } from "~/components/zerops/SidebarProductionChip.logic";
import { placeLineView } from "~/components/zerops/system/PlaceLine.logic";
import type { FixProblem } from "~/zerops/fixRequest";

import { resourceTotal } from "../resources.logic";

type PlaceStanding = Pick<StageLine, "text" | "tone" | "checkFailed"> & {
  readonly byline?: string | undefined;
  readonly reason?: string | undefined;
  readonly details?: string | undefined;
};

export type SettingsPlaceState = "running" | "failing" | "not-deployed" | "outside" | "other";

interface GitBranchLink {
  readonly repo: string;
  readonly host: "GitHub" | "GitLab";
  readonly href: string;
  readonly repository: string;
}

export interface SettingsPlaceRow {
  readonly id: string | undefined;
  readonly projectId: string | undefined;
  readonly title: string;
  readonly kind: PlaceLine["kind"];
  readonly state: SettingsPlaceState;
  readonly tone: BadgeTone;
  readonly text: string;
  readonly reason?: string | undefined;
  readonly version?: string | undefined;
  readonly since?: string | undefined;
  readonly previewHost?: string | undefined;
  readonly brought?: string | undefined;
  readonly down?: boolean | undefined;
  readonly problem?: FixProblem | undefined;
  /**
   * The services whose door answers (`offered`), as the navigation opens them: none while the
   * place is down or hidden. Only their live addresses open the site.
   */
  readonly answering: ReadonlyArray<string>;
  /**
   * Where a place with no Zerops project answers (production outside Mate): its doors
   * (`applicationPlaces`). A Zerops place lists its project's addresses instead.
   */
  readonly doors?: ReadonlyArray<PlaceDoor> | undefined;
  readonly git?: {
    readonly kind: "source" | "target";
    readonly branch: string;
    readonly links: ReadonlyArray<GitBranchLink>;
    readonly checkFailed?: true | undefined;
  };
  readonly hidden?: boolean;
  readonly slot?: boolean;
}

function gitBranchLinks(
  branch: string,
  repos: ReadonlyArray<{ readonly repo: string; readonly url: string }>,
): ReadonlyArray<GitBranchLink> {
  const ref = branch.split("/").map(encodeURIComponent).join("/");
  return repos.flatMap(({ repo, url: remote }) => {
    const guide = gitTokenGuide(remote, "");
    if (guide.kind !== "guide" || guide.host === "unknown") return [];
    const host = guide.host === "github" ? "GitHub" : "GitLab";
    const tree = guide.host === "github" ? "tree" : "-/tree";
    const repository = `${new URL(remote).origin}/${guide.repository}`;
    return [{ repo, host, repository, href: `${repository}/${tree}/${ref}` }];
  });
}

/** Where a Git Stage delivers, said in its standing row's line. */
export interface GitStageDelivery {
  readonly branch: string;
  /** Each repository it is pushed to: its address, the branch there and who can read it. */
  readonly repositories: ReadonlyArray<{
    readonly address: string;
    readonly href: string;
    readonly reach: string | undefined;
  }>;
  /** The branch the row opens, where it delivers to one repository. */
  readonly href: string | undefined;
}

/**
 * Where a Stage delivered to a Git branch delivers: the branch and each repository address it is
 * pushed to with who can read it, never the project's repository that feeds it, and the branch the
 * row opens when it delivers to one repository. A Stage built from a branch names it in its version
 * row instead.
 */
export function gitStageDelivery(
  git: NonNullable<SettingsPlaceRow["git"]>,
  access: SettingsAccessRead["stages"][string],
): GitStageDelivery {
  return {
    branch: git.branch,
    repositories: git.links.map(({ repo, repository, href }) => ({
      address: repository.replace(/^https?:\/\//u, ""),
      href,
      reach: gitRepositoryReach(access, repo),
    })),
    href: git.links.length === 1 ? git.links[0]?.href : undefined,
  };
}

/** A Stage built from a branch names it in its version row, with its repositories where it builds from several. */
export function placeSourceLine(git: NonNullable<SettingsPlaceRow["git"]>) {
  const repos = git.links.map(({ repo }) => repo);
  return repos.length > 1 ? `${git.branch} branch in ${repos.join(", ")}` : `${git.branch} branch`;
}

/** Present the owner's standing and use the shared inventory line where it answers alone. */
export function settingsPlaceRow(
  line: PlaceLine,
  input: {
    readonly projectId: string | undefined;
    readonly standing?: PlaceStanding | undefined;
    readonly outside?: boolean | undefined;
    readonly doors?: ReadonlyArray<PlaceDoor> | undefined;
    readonly slot?: boolean | undefined;
    readonly withheld?: string | null | undefined;
    readonly gitBranch?: string | undefined;
    readonly gitTarget?: boolean | undefined;
    readonly gitRepos?: ReadonlyArray<{ readonly repo: string; readonly url: string }> | undefined;
    readonly stage?: GroupFlowStop | undefined;
    /** Production's release where its place version is unread (`placeVersion` writes the rest). */
    readonly version?: string | undefined;
    readonly since?: string | undefined;
    readonly brought?: string | undefined;
    readonly fix?: Omit<Parameters<typeof fixProblemOf>[0], "name"> | undefined;
  },
): SettingsPlaceRow {
  const { projectId, standing, gitBranch, stage, outside = false, withheld, fix, since } = input;
  const state: SettingsPlaceState =
    withheld != null
      ? "other"
      : outside
        ? "outside"
        : line.trouble || standing?.tone === "failed"
          ? "failing"
          : line.nothingDeployed === true
            ? "not-deployed"
            : line.dot === "running"
              ? "running"
              : "other";
  const git =
    gitBranch === undefined || withheld != null
      ? undefined
      : {
          kind: input.gitTarget ? ("target" as const) : ("source" as const),
          branch: gitBranch,
          checkFailed: standing?.checkFailed,
          links: gitBranchLinks(
            gitBranch,
            line.git === undefined
              ? (input.gitRepos ?? [])
              : line.git.repositories.flatMap(({ repo, confirmed }) =>
                  confirmed === undefined ? [] : [{ repo, url: confirmed.remote.url }],
                ),
          ),
        };
  const deploying = stage?.state === "deploying" && line.dot === "releasing";
  const deployingText = deploying
    ? [
        ["Deploying", stage.version?.branch ?? gitBranch].filter(Boolean).join(" "),
        stage.version?.commit,
      ]
        .filter(Boolean)
        .join(" · ")
    : undefined;
  // Runtime gives the current outage. The failed deploy's time belongs to the deploy.
  const downWithFailedDeploy = fix?.chip.state === "down" && fix.failure?.kind === "deploy-failed";
  const standingText = standing?.text ?? line.words.join(" · ");
  const version =
    withheld != null || outside || input.slot
      ? undefined
      : (line.addressVersion?.label ?? input.version);
  const problem =
    state === "failing" && fix !== undefined
      ? fixProblemOf({ ...fix, name: line.name })
      : undefined;
  return {
    id: line.projectId ?? (outside ? "outside-production" : undefined),
    projectId,
    title: environmentTitle(line.kind, line.name),
    kind: line.kind,
    state,
    tone:
      withheld != null
        ? "warning"
        : state === "failing"
          ? "danger"
          : deploying
            ? "warning"
            : standing?.tone === "busy"
              ? "info"
              : placeLineView(line).tone,
    text:
      withheld ??
      (input.slot
        ? "Not live yet"
        : state === "running" && fix !== undefined
          ? placeStateWord(fix.chip.label, fix.chip.state)
          : fix?.failure !== undefined && fix.chip.state === "failed"
            ? placeStateWord(fix.chip.label, fix.chip.state)
            : downWithFailedDeploy
              ? "Down · the last deploy failed"
              : (deployingText ?? standingText)),
    reason: input.slot
      ? "Nothing has been put live"
      : [
          outside ? "Outside Mate" : standing?.byline,
          standing?.details ?? fix?.failure?.error ?? standing?.reason,
        ]
          .filter(Boolean)
          .join(" · ") || undefined,
    version,
    since: version === undefined ? undefined : since,
    previewHost: state === "running" ? placeLineAddress(line)?.host : undefined,
    brought: withheld != null ? undefined : input.brought,
    down: fix?.chip.state === "down",
    problem,
    answering:
      withheld != null || fix?.chip.state === "down"
        ? []
        : line.addresses.flatMap((address) =>
            offered(address) && address.part !== undefined ? [address.part] : [],
          ),
    hidden: withheld != null,
    ...(input.doors === undefined ? {} : { doors: input.doors }),
    ...(git === undefined ? {} : { git }),
    ...(input.slot ? { slot: true } : {}),
  };
}

/** The bands of Places, in the order work moves through them; another Stage is offered last of the Stages. */
const BAND_ORDER = ["dev", "stage", "stage-slot", "production"] as const;

export type PlaceBandKind = "dev" | "stage" | "production";

export type PlaceBand<Row> =
  | { readonly kind: "dev" }
  | { readonly kind: "place"; readonly row: Row }
  | { readonly kind: "stage-slot" };

/**
 * Places' bands: Dev, each Stage, the offer of a Stage where there is one, then Production. Each
 * kind keeps the order its places are listed in.
 */
export function placeBands<Row extends { readonly kind: "stage" | "production" }>(
  rows: ReadonlyArray<Row>,
  stageSlot: boolean,
): ReadonlyArray<PlaceBand<Row>> {
  return BAND_ORDER.flatMap((band): ReadonlyArray<PlaceBand<Row>> => {
    if (band === "dev") return [{ kind: "dev" }];
    if (band === "stage-slot") return stageSlot ? [{ kind: "stage-slot" }] : [];
    return rows.filter(({ kind }) => kind === band).map((row) => ({ kind: "place", row }));
  });
}

/**
 * A place's key in a Settings URL (`place`): its Zerops project, the id every door that opens one
 * of its pages knows, or HQ's row id for a place with no Zerops project. HQ's environment id is
 * never the Zerops project's, so every writer and reader of a place's `place` goes through this key; a Mate's block in Dev is named by the Mate's own project (`devMateOf`).
 */
export function placeKey(row: Pick<SettingsPlaceRow, "id" | "projectId">) {
  return row.projectId ?? row.id;
}

/** The place a Settings URL names, among the places Places lists. */
export function placeOf<Row extends Pick<SettingsPlaceRow, "id" | "projectId">>(
  rows: ReadonlyArray<Row>,
  place: string | undefined,
) {
  return place === undefined ? undefined : rows.find((row) => placeKey(row) === place);
}

/** The Mate whose block in Dev a Settings URL names: a Mate's own Zerops project is its key there. */
export function devMateOf<Mate extends { readonly projectId: string }>(
  mates: ReadonlyArray<Mate>,
  place: string | undefined,
) {
  return place === undefined ? undefined : mates.find(({ projectId }) => projectId === place);
}

/**
 * What a place's Addresses or Vault page stands on: the place and its Zerops project, or why there
 * is none to show. A place that is not listed once the places are read (hidden, deleted, or with no
 * Zerops project) is not here; it never reads on.
 */
export function placeSubPage(
  read: "reading" | "known" | "unavailable",
  rows: ReadonlyArray<SettingsPlaceRow>,
  place: string,
) {
  const row = placeOf(rows, place);
  if (row?.projectId !== undefined)
    return { kind: "known", row, projectId: row.projectId } as const;
  if (read === "unavailable") return { kind: "unavailable" } as const;
  if (read === "reading" && row === undefined) return { kind: "reading" } as const;
  return { kind: "missing" } as const;
}

export function placesDraftRead({
  rows,
  settled,
}: {
  readonly rows: DraftModeRows | undefined;
  readonly settled: boolean;
}) {
  const chosen = rows?.rows.find(({ chosen }) => chosen);
  if (rows !== undefined && chosen !== undefined) {
    return { kind: "known", mode: chosen.mode, rows } as const;
  }
  if (settled || rows !== undefined) return { kind: "unavailable" } as const;
  return { kind: "reading" } as const;
}

/** Apply the structure owner's permission to the Stage and Drafts offers. */
export function placesOffers({
  structure,
  stageAvailable,
  drafts,
}: {
  readonly structure: boolean;
  readonly stageAvailable?: boolean | undefined;
  readonly drafts?: DraftModeRows | undefined;
}) {
  return {
    addStage: structure && stageAvailable === true,
    changeDrafts:
      structure &&
      drafts !== undefined &&
      (drafts.newWorkStart !== undefined ||
        drafts.rows.some(({ offered, chosen }) => offered && !chosen)),
  };
}

export function placePlaceholder(
  id: string,
  kind: SettingsPlaceRow["kind"],
  text: string,
  hidden = false,
): SettingsPlaceRow {
  return {
    id,
    projectId: undefined,
    title: environmentTitle(kind),
    kind,
    state: "other",
    tone: "warning",
    text,
    answering: [],
    hidden,
  };
}

type AddressDoor =
  | { readonly kind: "site"; readonly url: string }
  | { readonly kind: "dns"; readonly host: string };

/**
 * A place's addresses as the projection says them (`applicationPlaces`), one row each: a live one
 * opens its site while its service answers (`answering`), an own domain still coming says how far
 * it is and, where its DNS records are missing, opens the place's Addresses page at it.
 */
function placeAddressRows(
  addresses: ReadonlyArray<PlaceDoor>,
  domainsRead: ReadonlyArray<AddressDomain>,
  answering: ReadonlyArray<string>,
  canOpenDomains: boolean,
) {
  const domains = new Map(domainsRead.map((domain) => [domain.url, domain]));
  return addresses
    .filter(({ state }) => state !== "off")
    .map((address) => {
      const domain = address.ownDomain ? domains.get(address.url) : undefined;
      const face: AddressFace | undefined =
        address.state === "live"
          ? undefined
          : domain === undefined
            ? { word: PENDING_ADDRESS_WORD, tone: "busy" }
            : domainFaceWords(domain.face);
      const door: AddressDoor | undefined =
        address.state === "live"
          ? answering.includes(address.service)
            ? { kind: "site", url: address.url }
            : undefined
          : domain !== undefined && canOpenDomains && domainNeedsRecords(domain)
            ? { kind: "dns", host: domain.domainName }
            : undefined;
      return {
        key: address.url,
        host: address.host,
        line:
          face === undefined
            ? address.service
            : domain === undefined
              ? `${address.service} · ${face.word}`
              : face.word,
        face,
        door,
      };
    });
}

/** How far an address that does not answer yet is, in its tone. */
interface AddressFace {
  readonly word: string;
  readonly tone: FaceTone;
}

/** An address routed or switched on that does not answer yet. */
const PENDING_ADDRESS_WORD = "not answering yet";

/** How many of a place's addresses its Overview block lists before "+n more"; its band names the first. */
const FIRST_ADDRESSES = 2;

/**
 * A place's addresses where a surface lists only its first ones (its Overview block, its band on
 * Places): those first addresses (own domains first), how many more its Addresses page holds, and
 * whether to offer putting it on a domain, once its addresses are read without one. The place's
 * Addresses page is offered only where it opens to the reader (`opens`, their Zerops role reads
 * the project).
 */
export function placeFirstAddresses(
  place: SettingsPlaceRow,
  read: PlaceAddresses | undefined,
  opens: boolean,
) {
  const rows = placeAddressRows(
    read?.addresses ?? place.doors ?? [],
    read?.domains ?? [],
    place.answering,
    opens,
  );
  return {
    shown: rows.slice(0, FIRST_ADDRESSES),
    more: Math.max(0, rows.length - FIRST_ADDRESSES),
    offerDomain: opens && read?.state === "ready" && read.domains.length === 0,
  };
}

function domainNeedsRecords(domain: AddressDomain) {
  return domain.face === "dns" || domain.face === "elsewhere";
}

function gitRepositoryReach(
  read: SettingsAccessRead["stages"][string],
  repo: string,
): string | undefined {
  if (read?.state === "failed") return read.words;
  if (read?.state !== "known") return undefined;
  const entry = read.repositories.find((repository) => repository.repo === repo);
  switch (entry?.access) {
    case "public":
      return "Anyone can read it";
    case "listed":
      return entry.readers.length === 1
        ? "1 listed reader"
        : `${entry.readers.length} listed readers`;
    case "internal":
      return "Internal to the Git host's organization";
    case "too_many":
      return "Too many readers to list";
    case "unsupported":
    case "unavailable":
      return "Readers couldn't be listed";
    case undefined:
      return undefined;
  }
}

/** What a service row's mark draws: the kind of service it is. */
export type ServiceMark = "runtime" | "static" | "data" | "storage" | "core";

/** A service as a place's band names it: its hostname, the mark of its kind and its type's words. */
interface PlaceService {
  readonly serviceId: string;
  readonly hostname: string;
  readonly mark: ServiceMark;
  readonly type: string;
}

export type PlaceResources =
  | { readonly kind: "waiting"; readonly services: ReadonlyArray<PlaceService> }
  | {
      readonly kind: "known";
      readonly services: ReadonlyArray<
        PlaceService & {
          readonly usage: ZeropsServiceUsage;
          /** How many containers it runs, of its range or as HA (`serviceScaling`). */
          readonly scale: string | undefined;
        }
      >;
      readonly total: ZeropsServiceUsage;
    };

function serviceMark(service: Pick<ZeropsTopologyService, "type" | "group">): ServiceMark {
  if (zeropsTypeLabel(service.type).toLowerCase().startsWith("static")) return "static";
  if (service.group === "data") return "data";
  return service.group === "infrastructure" ? "storage" : "runtime";
}

const placeService = (service: ZeropsTopologyService): PlaceService => ({
  serviceId: service.serviceId,
  hostname: service.hostname,
  mark: serviceMark(service),
  type: zeropsTypeShort(service),
});

/**
 * A place's resources from its project's topology: each service's use over its limit and their
 * total. A project the reader cannot read, or whose resources could not be read, has none: no
 * zeros stand for what nobody read. A service with no container (a bucket, a shared disk) holds
 * nothing to meter.
 */
export function placeResources(snapshot: ProjectTopologySnapshot): PlaceResources | undefined {
  const view = snapshot.view;
  if (view === undefined || view.services.length === 0) return undefined;
  if (!view.usageRead) {
    if (snapshot.error !== undefined) return undefined;
    return { kind: "waiting", services: view.services.map(placeService) };
  }
  const services = view.services.flatMap((service) => {
    const usage = service.usage;
    if (usage === undefined) return [];
    return [{ ...placeService(service), usage, scale: serviceScaling(service) }];
  });
  if (services.length === 0) return undefined;
  return { kind: "known", services, total: resourceTotal(services.map(({ usage }) => usage)) };
}

/** What a service of a Mate's project is, for the mark before its name. */
export type DevServiceMark = "computer" | "pool" | "data" | "runtime";

/** One service of a Mate's own project as its block in Dev lists it. */
export interface DevService {
  readonly row: PlaceServiceRow;
  readonly serviceId: string;
  /**
   * What the row reads as: a Mate's parts by what they are ("Mate computer", "Draft pool",
   * "Preview", with their part's name where it has several), every other service by its hostname.
   */
  readonly name: string;
  /** Its hostname and type, said only where the name is pointed at: "zcp · Zerops Control Plane". */
  readonly kind: string;
  readonly mark: DevServiceMark;
  /** How many containers it runs of what it may: "3 of 0–3", "1 container". */
  readonly scaling: string | undefined;
  /** Its CPU, RAM and Disk, `waiting` while they are read; none where nobody read them. */
  readonly usage: ZeropsServiceUsage | "waiting" | undefined;
}

const EN_DASH = "\u2013";
const containers = (count: number) =>
  `${String(count)} ${count === 1 ? "container" : "containers"}`;

/**
 * How a service scales, from its autoscaling envelope (`currentAutoscaling`): the containers it
 * runs of the range it may run ("3 of 0–3"), a managed HA service's count ("HA · 3"), its count
 * alone where the range does not move or the platform states none; none before either is read.
 */
export function serviceScaling(
  service: Pick<ZeropsTopologyService, "usage" | "scaling" | "mode">,
): string | undefined {
  const range = service.scaling?.containers;
  const running = service.usage?.containers;
  if (service.mode === "HA" && running !== undefined) return `HA \u00b7 ${String(running)}`;
  if (range === undefined) return running === undefined ? undefined : containers(running);
  if (range.min === range.max) return containers(running ?? range.max);
  const span = `${formatAmount(range.min)}${EN_DASH}${formatAmount(range.max)}`;
  return running === undefined ? `${span} containers` : `${String(running)} of ${span}`;
}

/** A Mate's zcp service, as d_899b1717 names it: the hostname and the type only point there. */
const MATE_COMPUTER = "Mate computer";
const CONTROL_PLANE = "Zerops Control Plane";

/**
 * A Mate's own project's services as Dev lists them, in the application's order: the Mate's
 * computer (zcp), its Draft pools, its Previews, then every other service in the project's order,
 * each named by what it is, with its scaling and its use (`placeResources`). None while the
 * services are not read or where Zerops refused them: an unreadable project lists nothing.
 */
export function devServices(
  snapshot: ProjectTopologySnapshot,
): ReadonlyArray<DevService> | undefined {
  const view = snapshot.view;
  if (view === undefined || snapshot.servicesFailure !== undefined) return undefined;
  const services = view.services;
  const byHost = new Map(services.map((service) => [service.hostname, service]));
  const pools = services.filter(({ type }) => isPoolServiceType(type)).map((s) => s.hostname);
  const { devOf } = servicePairs({ services, pools });
  const resources = placeResources(snapshot);
  const usageOf = (serviceId: string): DevService["usage"] =>
    resources?.kind === "waiting"
      ? "waiting"
      : resources?.services.find((service) => service.serviceId === serviceId)?.usage;
  const { rows } = placeServiceTable({
    code: [],
    platform: services.map((service) => zeropsServiceRow(service, "service")),
    notInZerops: [],
    mates: true,
  });
  const previews = rows.filter(({ hostname }) => devOf.has(hostname)).length;
  // A part of several reads with its part's name: "Preview · web", "Preview · api".
  const partOf = (word: string, count: number, part: string) =>
    count > 1 ? `${word} · ${part}` : word;
  const listed = rows.flatMap((row) => {
    const service = byHost.get(row.hostname);
    const platform = row.platform;
    if (service === undefined || platform === undefined) return [];
    const dev = devOf.get(row.hostname);
    const [rank, name, mark]: readonly [number, string, DevServiceMark] = platform.isControlPlane
      ? [0, MATE_COMPUTER, "computer"]
      : pools.includes(row.hostname)
        ? [1, partOf(`${PLACE_WORDS.draft} pool`, pools.length, pairName(row.hostname)), "pool"]
        : dev !== undefined
          ? [2, partOf(PLACE_WORDS.preview, previews, pairName(dev)), "runtime"]
          : [3, row.hostname, service.group === "data" ? "data" : "runtime"];
    const type = platform.isControlPlane
      ? CONTROL_PLANE
      : (platform.typeShort ?? platform.typeLabel);
    return [
      {
        rank,
        service: {
          row,
          serviceId: service.serviceId,
          name,
          kind: `${row.hostname} · ${type}`,
          mark,
          scaling: serviceScaling(service),
          usage: usageOf(service.serviceId),
        },
      },
    ];
  });
  return listed.toSorted((left, right) => left.rank - right.rank).map(({ service }) => service);
}

/** One place a Mate's work is seen in Dev, titled as its row says it: `Draft #22`, `Preview`. */
export interface DevAddress {
  readonly key: string;
  readonly title: string;
  readonly address: AppAddress;
}

/**
 * Where a Mate's work is seen in Dev: each of its Drafts that answers, by its change, then its
 * Preview, each once.
 */
export function mateDevAddresses(
  addresses: ReadonlyArray<AppAddress>,
  mateProjectId: string,
): ReadonlyArray<DevAddress> {
  const own = addresses.filter(
    (address) => address.mate?.projectId === mateProjectId && offered(address),
  );
  const seen = new Set<string>();
  return (["draft", "preview"] as const).flatMap((place) =>
    own.flatMap((address) => {
      if (address.place !== place || seen.has(address.url)) return [];
      seen.add(address.url);
      const number = address.change?.number;
      const title =
        place === "draft" && number !== undefined
          ? `${PLACE_WORDS.draft} #${String(number)}`
          : PLACE_WORDS[place];
      return [{ key: address.key, title, address }];
    }),
  );
}

/** One row of a band's services list: a service, or the project's core where it costs. */
export interface BandServiceRow {
  readonly serviceId: string;
  readonly name: string;
  readonly mark: ServiceMark;
  /** The hostname and type the name's tooltip says; none for the core. */
  readonly type: string | undefined;
  readonly scale: string | undefined;
  /** Its CPU, RAM and Disk, `waiting` while they are read; none for the core. */
  readonly usage: ZeropsServiceUsage | "waiting" | undefined;
  /** What it cost over the last 30 days, where billing answered. */
  readonly usd: number | undefined;
}

/**
 * A band's services list: each metered service in the topology's order with its cost where billing
 * answered, then the project's core only where it cost something; a free core is no row. Where
 * billing refused, failed or is still read no row names a cost: never a zero.
 */
export function bandServiceRows(
  resources: PlaceResources,
  spend: PlaceSpendRead | undefined,
): ReadonlyArray<BandServiceRow> {
  const read = spend?.kind === "read" ? spend.services : [];
  const costs = new Map(read.map(({ serviceId, usd }) => [serviceId, usd]));
  const rows = resources.services.map((service): BandServiceRow => ({
    serviceId: service.serviceId,
    name: service.hostname,
    mark: service.mark,
    type: `${service.hostname} · ${service.type}`,
    scale: "scale" in service ? service.scale : undefined,
    usage: "usage" in service ? service.usage : "waiting",
    usd: costs.get(service.serviceId),
  }));
  const core = read.find((service) => service.core && service.usd > 0);
  if (core === undefined) return rows;
  return [
    ...rows,
    {
      serviceId: core.serviceId,
      name: core.name ?? "core",
      mark: "core",
      type: undefined,
      scale: undefined,
      usage: undefined,
      usd: core.usd,
    },
  ];
}
