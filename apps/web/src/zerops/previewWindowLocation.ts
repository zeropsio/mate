import { useParams } from "@tanstack/react-router";
import { resolveThreadRouteRef } from "~/threadRoutes";
import { previewWidthChoice, type PreviewWidthChoice } from "./previewWidth";
import type { AddressConversation } from "./useAppAddresses";
import { useEnvironmentProjectRef } from "./useZeropsFeeds";

export type PreviewWindowSource =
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

export type PreviewWindowSearch = PreviewWindowSource &
  Partial<PreviewWorkReference> & { readonly at?: string; readonly w?: PreviewWidthChoice };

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
  at?: string,
  source: PreviewWindowSource = { from: "application" },
  work?: PreviewWorkReference,
  width?: PreviewWidthChoice,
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
    search: {
      ...origin,
      ...work,
      ...(at === undefined ? {} : { at }),
      ...(width === undefined ? {} : { w: width }),
    },
  } as const;
}

export function previewAddressSearch(search: Record<string, unknown>): PreviewWindowSearch {
  const { at, mateProjectId, conversationId, repository, number } = search;
  const address = at === undefined ? {} : { at: typeof at === "string" ? at : "" };
  const w = previewWidthChoice(search.w);
  const width = w === undefined ? {} : { w };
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
      ...width,
      from: "conversation",
      mateProjectId,
      conversationId,
    };
  }
  return { ...address, ...work, ...width, from: "application" };
}
