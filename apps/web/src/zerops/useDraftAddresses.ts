import type { AppAddress } from "@t3tools/client-runtime/zerops";
import { draftAddress, handedDraftAddresses } from "@t3tools/client-runtime/zerops/draftAddress";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useCallback, useMemo } from "react";

import { useRightPanelStore } from "../rightPanelStore";
import { draftOpening, type DrawsDraft } from "./draftOpening";
import { showDraft } from "./openInMatePanel";
import { useOpenReview } from "./review";

export type DraftAddressLink =
  | {
      readonly kind: "live";
      readonly href: string;
      readonly address: AppAddress;
      readonly open: () => void;
    }
  | { readonly kind: "accepted"; readonly open: (from: HTMLElement) => void }
  | { readonly kind: "unavailable"; readonly address?: AppAddress };

export type DraftAddressResolver = (url: string) => DraftAddressLink | null;

export function useDraftAddresses(
  threadRef: ScopedThreadRef | null,
  groupId: string | undefined,
  draws: DrawsDraft,
  addresses: ReadonlyArray<AppAddress>,
  changes: Parameters<typeof draftAddress>[0]["changes"],
  calls: Parameters<typeof handedDraftAddresses>[0],
): DraftAddressResolver {
  const openReview = useOpenReview();
  const handovers = useMemo(() => handedDraftAddresses(calls), [calls]);
  return useCallback<DraftAddressResolver>(
    (url) => {
      if (threadRef === null || groupId === undefined) return null;
      const link = draftAddress({ url, groupId, addresses, handovers, changes });
      switch (link?.kind) {
        case "live": {
          const { address, href } = link;
          const site = { service: address.host, url: href };
          if (address.kind === "draft" && address.change !== undefined) {
            const opening = draftOpening(
              draws,
              { groupId, repository: address.change.repo, number: address.change.number },
              site,
            );
            return opening === undefined
              ? { kind: "unavailable" }
              : { ...link, open: () => showDraft(threadRef, opening) };
          }
          return draws({ kind: "browser", url: href })
            ? {
                ...link,
                open: () =>
                  useRightPanelStore.getState().openService(threadRef, site.service, href),
              }
            : { kind: "unavailable" };
        }
        case "accepted":
          return {
            kind: "accepted",
            open: (from) =>
              openReview(
                {
                  kind: "change",
                  groupId,
                  repository: link.change.repo,
                  number: link.change.number,
                },
                { from, version: link.version },
              ),
          };
        case "unavailable":
          return link;
        default:
          return null;
      }
    },
    [addresses, changes, draws, groupId, handovers, openReview, threadRef],
  );
}
