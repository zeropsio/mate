import type { AppAddress } from "@t3tools/client-runtime/data/projections/place";
import { addressCopy, framedPlace } from "@t3tools/client-runtime/zerops/addressFirst";
import { draftAddress, handedDraftAddresses } from "@t3tools/client-runtime/zerops/draftAddress";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useCallback, useMemo } from "react";

import { useRightPanelStore } from "../rightPanelStore";
import { useOpenReview } from "./review";
import { useHeldHqAppDetail } from "./useHqAppDetail";

/** Whether the conversation's panel draws its browser for the person in it. */
export type DrawsBrowser = (surface: { readonly kind: "browser"; readonly url: string }) => boolean;

/** The conversation's own change a Draft address serves: the link is drawn as its token. */
interface DraftAddressChange {
  readonly groupId: string;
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
  /** An address the browser never frames (Production): a new tab at the link as written, ↗. */
  | {
      readonly kind: "new-tab";
      readonly href: string;
      readonly address: AppAddress;
      readonly change?: undefined;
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

/** `writtenAt`: when the words that hold the link were written, where their surface knows. */
export type DraftAddressResolver = (
  url: string,
  writtenAt?: string | null,
) => DraftAddressLink | null;

export function useDraftAddresses(
  threadRef: ScopedThreadRef | null,
  groupId: string | undefined,
  draws: DrawsBrowser,
  addresses: ReadonlyArray<AppAddress>,
  calls: Parameters<typeof handedDraftAddresses>[0],
): DraftAddressResolver {
  const openReview = useOpenReview();
  const handovers = useMemo(() => handedDraftAddresses(calls), [calls]);
  const { changes } = useHeldHqAppDetail(groupId ?? null);
  return useCallback<DraftAddressResolver>(
    (url, writtenAt) => {
      if (threadRef === null || groupId === undefined) return null;
      const link = draftAddress({
        url,
        groupId,
        addresses,
        handovers,
        writtenAt,
        overAt: ({ number }) => {
          const over = changes?.find((change) => change.number === number);
          return over?.mergedAt ?? over?.closedAt;
        },
      });
      if (link === undefined) return null;
      const { address } = link;
      const served =
        address?.kind === "draft" && address.change !== undefined
          ? address.change
          : link.kind === "unavailable"
            ? link.change
            : undefined;
      const change = served === undefined ? undefined : { groupId, number: served.number };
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
          // The Draft opens in the one browser at the link's own page (`linkOpening`), naming the
          // copy it served, which the browser checks its host still serves.
          // An address the browser never frames (Production) opens in a new tab at the link as
          // written, marked ↗ (`browserShows`).
          const { href } = link;
          if (!framedPlace(link.address.place))
            return { kind: "new-tab", href, address: link.address };
          if (!draws({ kind: "browser", url: href })) return unavailable;
          const copy = addressCopy(link.address);
          const open = () => useRightPanelStore.getState().openSite(threadRef, href, copy);
          return change === undefined ? { ...link, open } : { ...link, change, open };
        }
        case "unavailable":
          return unavailable;
      }
    },
    [addresses, changes, draws, groupId, handovers, openReview, threadRef],
  );
}
