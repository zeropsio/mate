import { addressAt, firstAddress, offered, type AppAddress } from "@t3tools/client-runtime/zerops";
import type { AppAddressesRead } from "~/zerops/useAppAddresses";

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

export type PreviewWindowView =
  | { readonly kind: "target"; readonly target: AppAddress }
  | { readonly kind: "reading" | "unknown-host" | "empty" | "unavailable" };

export function previewWindowView(
  addresses: ReadonlyArray<AppAddress>,
  at: string | undefined,
  read: AppAddressesRead,
): PreviewWindowView {
  if (read === "unavailable") return { kind: "unavailable" };
  const explicit = at === undefined ? undefined : addressAt(addresses, at);
  const target =
    at === undefined
      ? firstAddress(addresses, { kind: "application" })
      : explicit !== undefined && offered(explicit)
        ? explicit
        : undefined;
  if (target !== undefined) return { kind: "target", target };
  if (read === "reading") return { kind: "reading" };
  return { kind: at === undefined ? "empty" : "unknown-host" };
}
