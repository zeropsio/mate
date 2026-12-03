/** Shared place and Mate addresses, with run status and management facts. */
import {
  addressMatesInOrder,
  addressPlaces,
  changeStatus,
  type ChangeStatus,
  offered,
  previewBuildTitle,
  acceptedVersionOfRun,
  runVersionOffer,
  runVersionSite,
  type AppAddress,
  type AppPlaceVersion,
  type MateAddressSite,
} from "@t3tools/client-runtime/zerops";
import type { YourAppRead } from "@t3tools/client-runtime/zerops/yourAppHas";
import { baseNoteWords } from "@t3tools/client-runtime/zerops";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { AppMateAddressRead } from "~/zerops/useAppAddresses";

import { workMoment as formatMoment } from "./work/workTime";
import { placeTitle, type ChipMenuModel, type ChipMenuStop } from "./SidebarProductionChip.logic";

const PRODUCTION = "production";
const stageKey = (name: string) => `stage:${name.toLocaleLowerCase("en")}`;

/** One address in the popover: its service (and port where it has a second), where. */
export interface SitesLink {
  readonly key: string;
  readonly service: string;
  readonly port: number | undefined;
  readonly host: string;
  readonly url: string;
  readonly address?: AppAddress;
}

type PreviewBuild = NonNullable<HqChange["previewBuild"]>;
type PreviewProgress = { readonly title: string; readonly status: ChangeStatus };
type PreviewSite = Extract<MateAddressSite, { kind: "preview" }>;
type SitesPreview = PreviewSite["standing"] & { readonly note?: string };

export type MatePreview = Omit<PreviewSite, "standing" | "failedBuild"> & {
  readonly standing: SitesPreview;
  readonly progress?: PreviewProgress;
};

type SitesService =
  | Exclude<MateAddressSite, PreviewSite>
  | MatePreview
  | {
      readonly kind: "running-version";
      readonly key: string;
      readonly service: string;
      readonly url: string | undefined;
      readonly site: ReturnType<typeof runVersionSite>;
      readonly stop: string | null;
    };

/** A Mate of the project, as its addresses are read. */
export interface SitesMateFacts {
  readonly projectId: string;
  readonly name: string;
  readonly mine?: boolean | undefined;
  readonly owner: string | undefined;
  readonly read: AppMateAddressRead | undefined;
  readonly runVersions?:
    | ReadonlyArray<Pick<HqChange, "repo" | "number" | "mateProjectId" | "acceptedVersion">>
    | undefined;
}

/** Sites adds build progress and notes to the owner's address evidence. */
export function mateSitesRows(
  mate: SitesMateFacts,
  viewerId?: string,
): ReadonlyArray<SitesService> {
  if (mate.read === undefined) return [];
  const { sites, yourApp } = mate.read;
  const runs = (mate.read.runs ?? []).filter(({ state }) => state !== "stopped");
  const ofThisMate = (change: Pick<HqChange, "mateProjectId">) =>
    change.mateProjectId === mate.projectId;
  const activeBuilds = (yourApp?.changes ?? yourApp?.history ?? [])
    .filter(ofThisMate)
    .flatMap(({ previewBuild }) =>
      previewBuild?.state === "queued" || previewBuild?.state === "building" ? [previewBuild] : [],
    );
  const shownBuilds = new Set<string>();
  const buildByService = new Map<string, PreviewProgress | undefined>();
  const services = sites.map((site): SitesService => {
    if (site.kind !== "preview") return site;
    const { failedBuild, observation, service, standing, ...route } = site;
    if (!buildByService.has(service)) {
      const active =
        observation === undefined
          ? undefined
          : activeBuilds.find(
              (build) =>
                !shownBuilds.has(build.id) &&
                (build.steps?.length
                  ? build.steps.some((step) => step.part === service)
                  : build.repo === observation.repo),
            );
      if (active !== undefined) shownBuilds.add(active.id);
      const stopped =
        observation?.kind === "unpassed" && failedBuild === undefined
          ? (yourApp?.changes ?? yourApp?.history ?? [])
              .filter(ofThisMate)
              .map(({ previewBuild }) => previewBuild)
              .find(
                (build) =>
                  build?.state === "stopped" &&
                  build.repo === observation.repo &&
                  build.steps?.some(({ part }) => part === service),
              )
          : undefined;
      const build = active ?? failedBuild ?? stopped;
      buildByService.set(
        service,
        build === undefined ? undefined : previewProgress(build, yourApp, mate.name),
      );
    }
    const progress = buildByService.get(service);
    return {
      ...route,
      service,
      observation,
      standing: previewStanding(standing, yourApp),
      ...(progress === undefined ? {} : { progress }),
    };
  });
  for (const run of runs) {
    const version = acceptedVersionOfRun(run, mate.projectId, mate.runVersions ?? []);
    const offered = runVersionOffer({
      viewerId,
      supported: true,
      accepted: true,
      run,
      version,
    });
    const active = offered?.kind === "active" ? offered : undefined;
    const { line, addresses } = active ?? runVersionSite(run, version);
    const address = addresses[0];
    services.push({
      kind: "running-version",
      key: `run:${run.id}`,
      service: version?.title ?? "",
      url: address?.url,
      site: { line, addresses },
      stop: active?.stop ?? null,
    });
  }
  return services;
}

function previewProgress(
  build: PreviewBuild,
  read: YourAppRead | undefined,
  mate: string,
): PreviewProgress | undefined {
  const ownsBuild = (change: Pick<HqChange, "previewBuild">) =>
    change.previewBuild?.id === build.id;
  const change = read?.changes?.find(ownsBuild) ?? read?.history?.find(ownsBuild);
  if (change === undefined) return undefined;
  const status = changeStatus(change, {
    mateName: mate,
    person: () => undefined,
    clock: (at) => formatMoment(at) ?? at,
  });
  return status.build === undefined ? undefined : { title: previewBuildTitle(change), status };
}

function previewStanding(standing: SitesPreview, read: YourAppRead | undefined): SitesPreview {
  if (standing.kind !== "version" || standing.has === undefined) return standing;
  const { has } = standing;
  const note =
    has.change.notes === undefined
      ? undefined
      : baseNoteWords(has.change.notes, (number) => {
          const matches = (change: Pick<HqChange, "repo" | "number">) =>
            change.repo === has.change.repo && change.number === number;
          return (read?.changes?.find(matches) ?? read?.history?.find(matches))?.title;
        });
  return {
    ...standing,
    ...(note === undefined ? {} : { note }),
  };
}

type SitesAddressRow = Pick<AppAddress, "key" | "host" | "tab" | "line"> & {
  readonly kind: "draft" | "crew" | "preview";
  readonly service: string | undefined;
  readonly url: string | undefined;
  readonly unsaved: boolean;
  readonly preview: MatePreview | undefined;
};

export type SitesMateRow = SitesAddressRow | Extract<SitesService, { kind: "running-version" }>;

/** Lay out the owner's addresses with the details that belong to Sites. */
export function mateAddressRows(
  addresses: ReadonlyArray<AppAddress>,
  evidence: ReadonlyArray<SitesService>,
): ReadonlyArray<SitesMateRow> {
  const byUrl = new Map(evidence.map((site) => [site.url, site]));
  const runs = evidence.filter((site) => site.kind === "running-version");
  const runByVersion = new Map(runs.map((run) => [run.site.addresses[0]?.versionKey, run]));
  const listedRuns = new Set<string>();
  const rows = addresses.flatMap((address): ReadonlyArray<SitesMateRow> => {
    const { kind, key, host, tab, line } = address;
    if (kind === "running") {
      const run = runByVersion.get(address.versionKey);
      if (run === undefined || listedRuns.has(run.key)) return [];
      listedRuns.add(run.key);
      const runAddresses = addresses.filter(
        (row) => row.kind === "running" && row.versionKey === address.versionKey,
      );
      return [{ ...run, url: address.url, site: { ...run.site, addresses: runAddresses } }];
    }
    if (kind !== "draft" && kind !== "crew" && kind !== "preview") return [];
    const site = byUrl.get(address.url);
    return [
      {
        kind,
        key,
        host,
        tab,
        line,
        service: site?.service ?? address.part,
        url: offered(address) ? address.url : undefined,
        unsaved: kind === "draft" && site?.kind === "draft" && site.unsaved,
        preview: kind === "preview" && site?.kind === "preview" ? site : undefined,
      },
    ];
  });
  return [...rows, ...runs.filter(({ site }) => site.addresses.length === 0)];
}

/** One section of the popover: a place with its state, or a Mate. */
export type SitesSection =
  | {
      readonly kind: "place";
      readonly key: string;
      readonly title: string;
      readonly place: "production" | "stage";
      readonly addressLine: ReadonlyArray<string> | undefined;
      /**
       * Nothing is deployed there: one quiet row, its title and its state word — no address, no
       * domain or address offer, nothing to manage yet.
       */
      readonly quiet: boolean;
      /** Its row in the place's menu; `undefined` while the place is not read. */
      readonly stop: ChipMenuStop | undefined;
      /** `undefined` while unread. */
      readonly links: ReadonlyArray<SitesLink> | undefined;
    }
  | {
      readonly kind: "mate";
      readonly place: "draft" | "preview" | "tools";
      readonly key: string;
      readonly title: string;
      readonly projectId: string;
      readonly owner: string | undefined;
      /** `undefined` while the Mate's routes are unread. */
      readonly links: ReadonlyArray<SitesLink> | undefined;
      readonly services: ReadonlyArray<SitesMateRow>;
      /** The last section for this Mate carries its manage action. */
      readonly manage: boolean;
    };

/**
 * The popover's sections in the shared address order. A Mate with nothing to show has no
 * section. A declared place or Mate whose addresses are unread shows a reading section.
 */
export function sitesRows(input: {
  /** Both application doors list places and services with addresses. */
  readonly answering?: boolean;
  readonly production: ChipMenuModel | undefined;
  /** The project has a production its chip has not read yet. */
  readonly productionUnread: boolean;
  readonly stages: ChipMenuModel | undefined;
  /** Stages the project has, by name, whose chip has not read them yet. */
  readonly unreadStages: ReadonlyArray<string>;
  /** The application's addresses, `undefined` while unread. */
  readonly addresses: ReadonlyArray<AppAddress> | undefined;
  readonly placeVersions?: ReadonlyArray<AppPlaceVersion> | undefined;
  readonly mates: ReadonlyArray<SitesMateFacts>;
  readonly viewerId?: string | undefined;
}): ReadonlyArray<SitesSection> {
  const place = (stop: ChipMenuStop, kind: "production" | "stage"): ReadonlyArray<SitesSection> => {
    const quiet = stop.git === undefined && stop.empty === true;
    const belongs = (address: {
      readonly kind: AppAddress["kind"];
      readonly environmentId?: string | undefined;
      readonly projectId?: string | undefined;
    }) =>
      address.kind === kind &&
      (stop.outside === true
        ? address.environmentId === undefined
        : stop.projectId !== undefined &&
          (kind === "stage"
            ? address.environmentId === (stop.environmentId ?? stop.projectId)
            : address.projectId === stop.projectId));
    const addresses = stop.git !== undefined || quiet ? [] : input.addresses?.filter(belongs);
    if (input.answering && kind === "production" && addresses?.length === 0) return [];
    const links =
      addresses === undefined
        ? undefined
        : addresses.map((address) => ({
            key: address.key,
            service: address.part ?? address.host,
            port: undefined,
            host: address.host,
            url: address.url,
            address,
          }));
    const primary = links?.find(({ address }) => offered(address)) ?? links?.[0];
    return [
      {
        kind: "place",
        key: kind === "production" ? PRODUCTION : stageKey(stop.name),
        title: kind === "production" ? "Production" : placeTitle(stop.name),
        place: kind,
        addressLine: primary?.address.line ?? input.placeVersions?.find(belongs)?.line,
        quiet,
        stop,
        links,
      },
    ];
  };
  const unread = (name: string, kind: "production" | "stage"): SitesSection => ({
    kind: "place",
    key: kind === "production" ? PRODUCTION : stageKey(name),
    title: kind === "production" ? "Production" : placeTitle(name),
    place: kind,
    addressLine: undefined,
    quiet: false,
    stop: undefined,
    links: undefined,
  });
  const sectionOrder = [...addressPlaces, "tools"] as const;
  const sections: Record<(typeof sectionOrder)[number], SitesSection[]> = {
    draft: [],
    preview: [],
    production:
      input.production?.stops.flatMap((stop) => place(stop, "production")) ??
      (input.productionUnread && !input.answering ? [unread("production", "production")] : []),
    stage:
      input.stages?.stops.flatMap((stop) => place(stop, "stage")) ??
      input.unreadStages.map((name) => unread(name, "stage")),
    tools: [],
  };
  for (const mate of addressMatesInOrder(input.mates)) {
    const services = mateAddressRows(
      input.addresses?.filter((address) => address.mate?.projectId === mate.projectId) ?? [],
      mateSitesRows(mate, input.viewerId),
    );
    const routesRead = mate.read?.routesRead === true;
    const groups = [
      { place: "draft", services: services.filter((row) => row.kind !== "preview") },
      { place: "preview", services: services.filter((row) => row.kind === "preview") },
    ] as const;
    const shown: Array<Pick<Extract<SitesSection, { kind: "mate" }>, "place" | "services">> =
      groups.filter(({ services }) => services.length > 0);
    if (shown.length === 0 && !routesRead) shown.push({ place: "tools", services: [] });
    const lastPlace = shown.at(-1)?.place;
    for (const group of shown) {
      const last = group.place === lastPlace;
      sections[group.place].push({
        ...group,
        kind: "mate",
        key: `mate:${mate.projectId}:${group.place}`,
        title: mate.name,
        projectId: mate.projectId,
        owner: mate.owner,
        links: last && !routesRead ? undefined : [],
        manage: last,
      });
    }
  }
  return sectionOrder.flatMap((place) => sections[place]);
}

/** How many addresses the sections list: every address, and each Mate's service that has one. */
export function sitesLinkCount(sections: ReadonlyArray<SitesSection>): number {
  return sections.reduce(
    (count, section) =>
      count +
      (section.links?.length ?? 0) +
      (section.kind === "mate"
        ? section.services.reduce(
            (total, row) =>
              total +
              (row.kind === "running-version"
                ? row.site.addresses.length
                : row.url === undefined
                  ? 0
                  : 1),
            0,
          )
        : 0),
    0,
  );
}

/**
 * The sections a filter leaves: the addresses and a Mate's services whose hostname, host, section
 * or owner holds every word of it; a section left with nothing hides. An empty filter keeps
 * everything.
 */
export function filterSites(
  sections: ReadonlyArray<SitesSection>,
  query: string,
): ReadonlyArray<SitesSection> {
  const words = query.trim().toLocaleLowerCase().split(/\s+/u).filter(Boolean);
  if (words.length === 0) return sections;
  return sections.flatMap((section): ReadonlyArray<SitesSection> => {
    const whose = [section.title, section.kind === "mate" ? section.owner : undefined];
    const holds = (parts: ReadonlyArray<string | undefined>) => {
      const said = [...whose, ...parts]
        .filter((part) => part !== undefined)
        .join(" ")
        .toLocaleLowerCase();
      return words.every((word) => said.includes(word));
    };
    const links = (section.links ?? []).filter((link) => holds([link.service, link.host]));
    if (section.kind === "place") return links.length === 0 ? [] : [{ ...section, links }];
    const services = section.services.filter((row) =>
      row.kind === "running-version"
        ? holds([...row.site.line, ...row.site.addresses.map(({ host }) => host)])
        : holds([row.tab, ...row.line, row.service, row.host]),
    );
    return links.length === 0 && services.length === 0 ? [] : [{ ...section, links, services }];
  });
}
