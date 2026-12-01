import type { GroupFlowAddress } from "@t3tools/client-runtime/zerops";
import {
  addressRoleTitle,
  type AddressVersion,
} from "@t3tools/client-runtime/zerops/mateAddresses";
import { isBrowsableUrl } from "@t3tools/client-runtime/zerops/mateParts";
import { addressVersionLine } from "../browserSites.logic";
import type { SitesService } from "../SidebarProjectSites.logic";

export type PreviewPlace = Extract<AddressVersion, { role: "production" | "stage" }> & {
  readonly name: string | undefined;
  readonly addresses: ReadonlyArray<GroupFlowAddress>;
  readonly versionKey: string | undefined;
};

type MateSite = Extract<SitesService, { kind: "preview" | "draft" }>;

export interface PreviewMate {
  readonly name: string;
  readonly sites: ReadonlyArray<MateSite>;
  readonly deployments: ReadonlyMap<string, string>;
}

export interface PreviewTarget {
  readonly place: PreviewPlace["role"] | MateSite["kind"];
  readonly label: string;
  readonly detail: string;
  readonly host: string;
  readonly url: string;
  readonly versionKey: string | undefined;
}

function placeLabel(place: PreviewPlace): string {
  const label = addressRoleTitle[place.role];
  if (place.role === "stage") return place.name ? `${label} · ${place.name}` : label;
  return place.release ? `${label} ${place.release}` : label;
}

function siteLabel(site: MateSite, name: string): string {
  const label = addressRoleTitle[site.kind];
  if (site.kind === "draft") return `${label} #${site.change.number}`;
  const version = site.standing.kind === "version" ? site.standing.has?.version : undefined;
  return `${label} · ${name}${version === undefined ? "" : ` v${version}`}`;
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

/** Lists public web addresses from the application's places and the Mates' Sites rows in tab order. */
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
    for (const place of input.places.filter((place) => place.role === kind)) {
      for (const { url } of place.addresses)
        add(url, {
          place: kind,
          label: placeLabel(place),
          detail: addressVersionLine(place),
          versionKey: place.versionKey,
        });
    }
  }
  for (const kind of ["preview", "draft"] as const) {
    for (const mate of input.mates) {
      for (const site of mate.sites) {
        if (site.kind !== kind || site.url === undefined) continue;
        add(site.url, {
          place: kind,
          label: siteLabel(site, mate.name),
          detail: addressVersionLine(
            site.kind === "draft" ? site.version : { role: "preview", standing: site.standing },
          ),
          versionKey: siteVersion(site, mate.deployments.get(site.service)),
        });
      }
    }
  }
  const labelCounts = new Map<string, number>();
  for (const { label } of byHost.values())
    labelCounts.set(label, (labelCounts.get(label) ?? 0) + 1);
  return Array.from(byHost.values(), (tab) =>
    (labelCounts.get(tab.label) ?? 0) > 1 ? { ...tab, label: `${tab.label} · ${tab.host}` } : tab,
  );
}

/** An explicit hostname must match a known address. Otherwise open the first address in tab order. */
export function targetAt(
  targets: ReadonlyArray<PreviewTarget>,
  at: string | undefined,
): PreviewTarget | undefined {
  if (at === undefined) return targets[0];
  return targets.find((target) => target.host === at);
}

export function previewWindowLocation(groupId: string, host?: string) {
  return {
    to: "/view/$groupId",
    params: { groupId },
    search: host === undefined ? {} : { at: host },
  } as const;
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
