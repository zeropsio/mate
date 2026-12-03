import { addressGroups, offered, type AppAddress } from "@t3tools/client-runtime/zerops";

import type { WorkReference } from "~/rightPanelStore";
import { previewWindowLocation, type PreviewWindowSearch } from "~/zerops/previewWindowLocation";

import type { WorkPreviewWindow } from "../previewWindow/previewWindow.logic";

export function lookTarget(target: Pick<AppAddress, "host" | "change"> | WorkReference): {
  host?: string;
  work?: WorkReference;
} {
  if ("repository" in target)
    return { work: { repository: target.repository, number: target.number } };
  const { host, change } = target;
  return change === undefined
    ? { host }
    : { host, work: { repository: change.repo, number: change.number } };
}

export function previewPlaceLocation(
  groupId: string,
  address: AppAddress,
  search: PreviewWindowSearch,
) {
  const { host, work } = lookTarget(address);
  return {
    ...previewWindowLocation(groupId, host, search, work, search.w),
    replace: true,
  } as const;
}

/** Keep the projection's ladder order and its order of copies within a place. */
export function placeSwitcherView(
  addresses: ReadonlyArray<AppAddress>,
  currentHost: string | undefined,
  narrow: boolean,
) {
  const places = addressGroups(addresses).map(({ place, title, rows }) => {
    const selected = rows.find(({ host }) => host === currentHost);
    return { place, title, rows, selected };
  });
  const [first] = places;
  if (first === undefined) return { kind: "empty" } as const;
  if (places.length === 1 && first.rows.length === 1 && first.selected !== undefined) {
    return { kind: "label", place: first.place, title: first.title } as const;
  }
  if (narrow) {
    return {
      kind: "list",
      places,
      current: places.find(({ selected }) => selected !== undefined),
    } as const;
  }
  return {
    kind: "segments",
    places: places.map((group) =>
      group.rows.length > 1
        ? { ...group, kind: "menu" as const }
        : { ...group, kind: "choice" as const, address: group.rows[0]! },
    ),
  } as const;
}

export function previewAddressDetails(address: AppAddress) {
  const [, title, ...rest] = address.line;
  return {
    title,
    detail:
      address.place === "production" && rest.length > 0
        ? `since ${rest.join(" · ")}`
        : rest.join(" · "),
  };
}

export type PictureState =
  | { readonly kind: "no-address" }
  | { readonly kind: "loading" | "ready" | "stopped"; readonly address: AppAddress }
  | ({ readonly address: AppAddress | undefined } & (
      | { readonly kind: "empty" | "start-and-open" }
      | Extract<WorkPreviewWindow["view"], { kind: "did-not-start" }>
    ));

/** Work supplies its own run verdict. Places use the address owner's offer. */
export function pictureState(
  place: AppAddress | undefined,
  loaded: boolean,
  work?: WorkPreviewWindow["view"],
): PictureState {
  const address = work?.kind === "running" ? work.target : place;
  if (work?.kind === "did-not-start") return { ...work, address };
  if (work?.kind === "stopped" && work.start) return { kind: "start-and-open", address };
  if (address === undefined)
    return work === undefined ? { kind: "no-address" } : { kind: "empty", address };
  const open = work === undefined ? offered(address) : work.kind === "running";
  if (open) return { kind: loaded ? "ready" : "loading", address };
  return { kind: address.answers === "stopped" ? "stopped" : "empty", address };
}
