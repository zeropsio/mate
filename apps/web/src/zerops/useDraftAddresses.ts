import type { AppAddress } from "@t3tools/client-runtime/zerops";
import { draftAddress, handedDraftAddresses } from "@t3tools/client-runtime/zerops/draftAddress";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useCallback, useMemo } from "react";

import { useRightPanelStore } from "../rightPanelStore";
import { draftOpening, type DrawsDraft } from "./draftOpening";
import { showDraft } from "./openInMatePanel";
import { useOpenReview } from "./review";

/** The conversation's own change a Draft address serves: the link is drawn as its token. */
export interface DraftAddressChange {
  readonly groupId: string;
  readonly repository: string;
  readonly number: number;
}

export type DraftAddressLink =
  | {
      readonly kind: "live";
      readonly href: string;
      readonly address: AppAddress;
      readonly change?: DraftAddressChange;
      readonly open: () => void;
    }
  | {
      readonly kind: "accepted";
      readonly change: DraftAddressChange;
      readonly open: (from: HTMLElement) => void;
    }
  | {
      readonly kind: "unavailable";
      readonly address?: AppAddress;
      readonly change?: undefined;
    }
  | {
      readonly kind: "unavailable";
      readonly address?: AppAddress;
      /** A change it served, which its token still names and opens. */
      readonly change: DraftAddressChange;
      readonly open: (from: HTMLElement) => void;
    };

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
      if (link === undefined) return null;
      const address = link.kind === "accepted" ? undefined : link.address;
      const served =
        link.kind === "accepted"
          ? link.change
          : address?.kind === "draft" && address.change !== undefined
            ? address.change
            : link.kind === "unavailable"
              ? link.change
              : undefined;
      const change =
        served === undefined
          ? undefined
          : { groupId, repository: served.repo, number: served.number };
      // A Draft that no longer opens still names its change, whose sheet its token opens.
      const unavailable: DraftAddressLink =
        change === undefined
          ? { kind: "unavailable", ...(address === undefined ? {} : { address }) }
          : {
              kind: "unavailable",
              ...(address === undefined ? {} : { address }),
              change,
              open: (from) => openReview({ kind: "change", ...change }, { from }),
            };
      switch (link.kind) {
        case "live": {
          const { address, href } = link;
          if (change !== undefined) {
            const opening = draftOpening(draws, change, { service: address.host, url: href });
            return opening === undefined
              ? unavailable
              : { ...link, change, open: () => showDraft(threadRef, opening) };
          }
          return draws({ kind: "browser", url: href })
            ? {
                ...link,
                open: () => useRightPanelStore.getState().openSite(threadRef, href),
              }
            : { kind: "unavailable" };
        }
        case "accepted": {
          const accepted = {
            groupId,
            repository: link.change.repo,
            number: link.change.number,
          };
          return {
            kind: "accepted",
            change: accepted,
            open: (from) =>
              openReview({ kind: "change", ...accepted }, { from, version: link.version }),
          };
        }
        case "unavailable":
          return unavailable;
      }
    },
    [addresses, changes, draws, groupId, handovers, openReview, threadRef],
  );
}
