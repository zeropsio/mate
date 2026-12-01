import { displayChangeTitle, type GroupFlowAddress } from "@t3tools/client-runtime/zerops";
import { isBrowsableUrl } from "@t3tools/client-runtime/zerops/mateParts";
import type { SitesService } from "../SidebarProjectSites.logic";

type Version = {
  readonly title: string | undefined;
  readonly at: string | undefined;
  readonly key: string | undefined;
};

export type PreviewPlace = {
  readonly kind: "production" | "stage";
  readonly name: string | undefined;
  readonly addresses: ReadonlyArray<GroupFlowAddress>;
  readonly version: Version | undefined;
  readonly outside?: true;
};

type MateSite = Extract<SitesService, { kind: "preview" | "draft" }>;

export interface PreviewMate {
  readonly name: string;
  readonly sites: ReadonlyArray<MateSite>;
  readonly deployments: ReadonlyMap<string, string>;
}

export interface PreviewTarget {
  readonly place: PreviewPlace["kind"] | MateSite["kind"];
  readonly name: string | undefined;
  readonly host: string;
  readonly url: string;
  readonly words: ReadonlyArray<string>;
  readonly versionKey: string | undefined;
}

const CLOCK = new Intl.DateTimeFormat(undefined, {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function time(at: string | undefined, verb?: string): string | undefined {
  const instant = at === undefined ? NaN : Date.parse(at);
  if (!Number.isFinite(instant)) return undefined;
  const clock = CLOCK.format(instant);
  return verb === undefined ? clock : `${verb} ${clock}`;
}

function words(...parts: ReadonlyArray<string | undefined>): ReadonlyArray<string> {
  return parts.filter((part): part is string => part !== undefined && part !== "");
}

function placeWords(place: PreviewPlace): ReadonlyArray<string> {
  if (place.kind === "stage")
    return words("Stage", place.version?.title, time(place.version?.at, "merged"));
  if (place.outside === true) return ["Production", "outside Mate"];
  return words("Production", place.version?.title, time(place.version?.at));
}

function siteWords(site: MateSite): ReadonlyArray<string> {
  if (site.kind === "draft")
    return words("Draft", displayChangeTitle(site.change), `#${site.change.number}`, "temporary");
  const standing = site.standing;
  switch (standing.kind) {
    case "version": {
      const { has } = standing;
      return words(
        "Preview",
        has?.title,
        has === undefined ? undefined : `version ${has.version}`,
        time(has?.at, "accepted"),
      );
    }
    case "work":
      return words("Preview", standing.title, "built while working", "not accepted");
    case "unpassed":
      return standing.failed === true
        ? words("Preview", "did not pass", time(standing.at))
        : ["Preview"];
    case "birth":
      return ["Preview", "nothing accepted yet"];
    case "unknown":
      return ["Preview"];
  }
}

function siteVersion(site: MateSite, deployed: string | undefined): string {
  if (site.kind === "draft")
    return JSON.stringify([site.change.repo, site.change.number, deployed]);
  const { observation, standing } = site;
  return JSON.stringify([
    standing.kind,
    observation?.repo,
    observation?.number,
    observation?.version,
    standing.kind === "version" ? standing.rebuiltAt : undefined,
    deployed,
  ]);
}

export function previewHostname(url: string): string | undefined {
  return isBrowsableUrl(url) ? new URL(url).hostname : undefined;
}

/** Targets come from the application's places and the Mates' own Sites rows. */
export function previewTargets(input: {
  readonly places: ReadonlyArray<PreviewPlace>;
  readonly mates: ReadonlyArray<PreviewMate>;
}): ReadonlyArray<PreviewTarget> {
  const byHost = new Map<string, PreviewTarget>();
  const add = (url: string, target: Omit<PreviewTarget, "host" | "url">) => {
    const host = previewHostname(url);
    if (host === undefined || byHost.has(host)) return;
    byHost.set(host, { ...target, url, host });
  };
  for (const kind of ["production", "stage"] as const) {
    for (const place of input.places.filter((place) => place.kind === kind)) {
      for (const { url } of place.addresses)
        add(url, {
          place: kind,
          name: place.name,
          words: placeWords(place),
          versionKey: place.version?.key,
        });
    }
  }
  for (const kind of ["preview", "draft"] as const) {
    for (const mate of input.mates) {
      for (const site of mate.sites) {
        if (site.kind !== kind || site.url === undefined) continue;
        add(site.url, {
          place: kind,
          name: mate.name,
          words: siteWords(site),
          versionKey: siteVersion(site, mate.deployments.get(site.service)),
        });
      }
    }
  }
  return [...byHost.values()];
}

/** An explicit hostname must match a listed target. An omitted one opens the first listed place. */
export function targetAt(
  targets: ReadonlyArray<PreviewTarget>,
  at: string | undefined,
): PreviewTarget | undefined {
  if (at === undefined) return targets[0];
  return targets.find((target) => target.host === at);
}

export function previewWindowLocation(groupId: string, host: string) {
  return { to: "/view/$groupId", params: { groupId }, search: { at: host } } as const;
}

export function previewAddressSearch(search: Record<string, unknown>): { at?: string } {
  if (search.at === undefined) return {};
  return { at: typeof search.at === "string" ? search.at : "" };
}

export type PreviewTargetsRead = "reading" | "ready" | "unavailable";

export type PreviewWindowView =
  | { readonly kind: "target"; readonly target: PreviewTarget }
  | { readonly kind: "reading" | "unknown-host" | "empty" | "unavailable" };

export function previewWindowView(
  targets: ReadonlyArray<PreviewTarget>,
  at: string | undefined,
  read: PreviewTargetsRead,
): PreviewWindowView {
  if (read === "unavailable") return { kind: "unavailable" };
  const target = targetAt(targets, at);
  if (target !== undefined) return { kind: "target", target };
  if (read === "reading") return { kind: "reading" };
  return { kind: at === undefined ? "empty" : "unknown-host" };
}
