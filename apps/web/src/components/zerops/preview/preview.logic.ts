import { addressGroups, offered, type AppAddress } from "@t3tools/client-runtime/zerops";

import type { WorkLook, WorkReference } from "~/rightPanelStore";
import { previewWindowLocation } from "~/zerops/previewWindowLocation";

import type { WorkPreviewWindow } from "../previewWindow/previewWindow.logic";

export function lookTarget(target: Pick<AppAddress, "host" | "change"> | WorkReference): WorkLook {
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
  source: Parameters<typeof previewWindowLocation>[2],
) {
  const { host, work } = lookTarget(address);
  return { ...previewWindowLocation(groupId, host, source, work), replace: true } as const;
}

/** Keep the projection's ladder order and its order of copies within a place. */
export function placeSwitcherView(addresses: ReadonlyArray<AppAddress>, currentHost?: string) {
  const groups = addressGroups(addresses);
  return groups.map(({ place, title, rows }) => {
    const selected = rows.find(({ host }) => host === currentHost);
    const group = { place, title, current: selected !== undefined };
    if (rows.length > 1) return { ...group, kind: "menu" as const, rows, selected };
    if (groups.length === 1 && selected !== undefined) return { ...group, kind: "label" as const };
    return { ...group, kind: "choice" as const, address: rows[0]! };
  });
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

export const PREVIEW_WIDTHS = {
  fit: null,
  phone: 390,
  tablet: 820,
  laptop: 1280,
  desktop: 1920,
} as const;

export function previewWidth(choice: keyof typeof PREVIEW_WIDTHS, room: number) {
  const width = PREVIEW_WIDTHS[choice] ?? room;
  return { width, scale: width === 0 ? 1 : Math.min(room / width, 1) };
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
