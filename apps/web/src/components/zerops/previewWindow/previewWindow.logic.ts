import {
  addressAt,
  firstAddress,
  offered,
  type AppAddress,
  type VersionsFrom,
} from "@t3tools/client-runtime/zerops";
import type { AddressConversation, AppAddressesRead } from "~/zerops/useAppAddresses";

type PreviewWindowSource =
  | { readonly from: "application" }
  | ({ readonly from: "conversation" } & AddressConversation);

type PreviewWindowSearch = PreviewWindowSource & { readonly at?: string };

export function previewWindowLocation(
  groupId: string,
  host?: string,
  source: PreviewWindowSource = { from: "application" },
) {
  return {
    to: "/view/$groupId",
    params: { groupId },
    search: { ...source, ...(host === undefined ? {} : { at: host }) },
  } as const;
}

export function previewAddressSearch(search: Record<string, unknown>): PreviewWindowSearch {
  const { at, mateProjectId, conversationId, worksInWorkspace } = search;
  const address = at === undefined ? {} : { at: typeof at === "string" ? at : "" };
  if (
    search.from === "conversation" &&
    typeof mateProjectId === "string" &&
    mateProjectId !== "" &&
    typeof conversationId === "string" &&
    conversationId !== ""
  ) {
    return {
      ...address,
      from: "conversation",
      mateProjectId,
      conversationId,
      ...(worksInWorkspace === true ? { worksInWorkspace: true } : {}),
    };
  }
  return { ...address, from: "application" };
}

export type PreviewWindowView =
  | { readonly kind: "target"; readonly target: AppAddress }
  | { readonly kind: "closed-address"; readonly message: string }
  | { readonly kind: "reading" | "unknown-host" | "empty" | "unavailable" };

function closedAddressMessage(address: AppAddress): string {
  if (address.answers === "stopped") return `${address.tab} is stopped.`;
  if (address.kind === "preview" && address.mate !== undefined) {
    const detail = address.line.slice(1).join(" · ");
    const subject = `Nothing runs on ${address.mate.name}'s Preview yet`;
    return detail === "" ? `${subject}.` : `${subject}: ${detail}.`;
  }
  return `Nothing runs at ${address.host} yet.`;
}

export function previewWindowView(
  addresses: ReadonlyArray<AppAddress>,
  at: string | undefined,
  read: AppAddressesRead,
  from: VersionsFrom,
): PreviewWindowView {
  if (read === "unavailable") return { kind: "unavailable" };
  const explicit = at === undefined ? undefined : addressAt(addresses, at);
  if (explicit !== undefined)
    return offered(explicit)
      ? { kind: "target", target: explicit }
      : { kind: "closed-address", message: closedAddressMessage(explicit) };
  const target = at === undefined ? firstAddress(addresses, from) : undefined;
  if (target !== undefined) return { kind: "target", target };
  if (read === "reading") return { kind: "reading" };
  return { kind: at === undefined ? "empty" : "unknown-host" };
}
