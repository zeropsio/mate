import type { AddressConversation } from "./useAppAddresses";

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
