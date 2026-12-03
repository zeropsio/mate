import { useParams } from "@tanstack/react-router";
import { resolveThreadRouteRef } from "~/threadRoutes";
import type { AddressConversation } from "./useAppAddresses";
import { useEnvironmentProjectRef } from "./useZeropsFeeds";

type PreviewWindowSource =
  | { readonly from: "application" }
  | ({ readonly from: "conversation" } & AddressConversation);

export interface PreviewWorkReference {
  readonly repository: string;
  readonly number: number;
}

export interface PreviewRunRequest {
  readonly id: string;
  readonly version: number;
  readonly builtTree: string;
}

type PreviewWindowSearch = PreviewWindowSource &
  Partial<PreviewWorkReference> & { readonly at?: string };

declare module "@tanstack/react-router" {
  interface HistoryState {
    readonly previewRunRequest?: PreviewRunRequest;
  }
}

export function usePreviewWindowSource(): PreviewWindowSource | undefined {
  const thread = useParams({ strict: false, shouldThrow: false, select: resolveThreadRouteRef });
  const projectId = useEnvironmentProjectRef(thread?.environmentId ?? null)?.projectId;
  return thread == null || projectId === undefined
    ? undefined
    : { from: "conversation", mateProjectId: projectId, conversationId: thread.threadId };
}

export function previewWindowLocation(
  groupId: string,
  host?: string,
  source: PreviewWindowSource = { from: "application" },
  work?: PreviewWorkReference,
) {
  const origin =
    source.from === "conversation"
      ? {
          from: source.from,
          mateProjectId: source.mateProjectId,
          conversationId: source.conversationId,
        }
      : { from: source.from };
  return {
    to: "/view/$groupId",
    params: { groupId },
    search: { ...origin, ...work, ...(host === undefined ? {} : { at: host }) },
  } as const;
}

export function previewAddressSearch(search: Record<string, unknown>): PreviewWindowSearch {
  const { at, mateProjectId, conversationId, repository, number } = search;
  const address = at === undefined ? {} : { at: typeof at === "string" ? at : "" };
  const work =
    typeof repository === "string" &&
    repository.trim() !== "" &&
    typeof number === "number" &&
    Number.isSafeInteger(number) &&
    number > 0
      ? { repository, number }
      : {};
  if (
    search.from === "conversation" &&
    typeof mateProjectId === "string" &&
    mateProjectId !== "" &&
    typeof conversationId === "string" &&
    conversationId !== ""
  ) {
    return {
      ...address,
      ...work,
      from: "conversation",
      mateProjectId,
      conversationId,
    };
  }
  return { ...address, ...work, from: "application" };
}
