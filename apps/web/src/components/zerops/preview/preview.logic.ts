import { offered, type AppAddress } from "@t3tools/client-runtime/zerops";

import type { WorkLook, WorkReference } from "~/rightPanelStore";

import type { WorkPreviewWindow } from "../previewWindow/previewWindow.logic";

export function lookTarget(target: Pick<AppAddress, "host" | "change"> | WorkReference): WorkLook {
  if ("repository" in target)
    return { work: { repository: target.repository, number: target.number } };
  const { host, change } = target;
  return change === undefined
    ? { host }
    : { host, work: { repository: change.repo, number: change.number } };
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
  | ({ readonly address: AppAddress } & (
      | { readonly kind: "loading" | "ready" | "stopped" | "empty" | "start-and-open" }
      | Extract<WorkPreviewWindow["view"], { kind: "did-not-start" }>
    ));

/** Work supplies its own run verdict. Places use the address owner's offer. */
export function pictureState(
  address: AppAddress | undefined,
  loaded: boolean,
  work?: WorkPreviewWindow["view"],
): PictureState {
  if (address === undefined) return { kind: "no-address" };
  const open = work === undefined ? offered(address) : work.kind === "running";
  if (open) return { kind: loaded ? "ready" : "loading", address };
  if (work?.kind === "did-not-start") return { ...work, address };
  if (work?.kind === "stopped" && work.start) return { kind: "start-and-open", address };
  return { kind: address.answers === "stopped" ? "stopped" : "empty", address };
}
