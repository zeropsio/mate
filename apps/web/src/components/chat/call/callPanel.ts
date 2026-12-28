/** The side panel as a call may open it: each page and version by the presses the panel itself has. */
import type { AppAddress, VersionsFrom } from "@t3tools/client-runtime/data/projections/place";
import { copyFollowOf, mateMainPreviewOf } from "@t3tools/client-runtime/data/projections/work";
import {
  lastChangeWorkedOn,
  type WorkCopy,
  type WorkedChanges,
} from "@t3tools/client-runtime/zerops/model";
import { isActiveChange } from "@t3tools/shared/hqChanges";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { createContext, useMemo } from "react";

import { useStableHandlers } from "~/hooks/useStableHandlers";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { type RightPanelSurface, useRightPanelStore } from "~/rightPanelStore";
import { useAccountOrgId, useAccountStoreForAdapters } from "~/zerops/ZeropsAccountData";
import type { ZeropsMateDirectory } from "~/zerops/mateIdentities";
import { pressAddress } from "~/zerops/pressedAddress";
import { useCloseReview } from "~/zerops/review";
import type { AppAddressesRead } from "~/zerops/useAppAddresses";

import { type DesignTab, pageInSight } from "~/components/zerops/designs/panel/designInSight";
import type { ShowAnswer } from "~/zerops/voice/call/callEngine";
import { type PanelPage, planShow, type ShowNow } from "./callShow";
import type { CallPanel } from "~/zerops/voice/call/callStand";

export interface PanelBeside {
  readonly thread: ScopedThreadRef | null;
  readonly pages: ReadonlyArray<PanelPage & { readonly onClick: () => void }>;
  readonly addresses: ReadonlyArray<AppAddress>;
  readonly read: AppAddressesRead;
  readonly from: VersionsFrom;
  readonly copies: ReadonlyArray<WorkCopy>;
  readonly changes: ShowNow["changes"];
  readonly working: boolean;
  readonly runningTurnId: string | null;
  /** What the conversation's runs did, read at the press for the change worked on last. */
  readonly entries: WorkedChanges["entries"];
  readonly steps: WorkedChanges["steps"];
  readonly appId: string | undefined;
  readonly mates: ZeropsMateDirectory;
  readonly covers: ShowNow["covers"];
  readonly close: () => void;
  /** The page in sight; `null` while the panel is closed or stepped aside. */
  readonly surface: RightPanelSurface | null;
  readonly design: DesignTab | null;
}

/** The panel as it stands, read when asked. */
export interface PanelNow {
  readonly now: ShowNow;
  readonly appId: string | undefined;
  readonly surface: RightPanelSurface | null;
  readonly design: { readonly name: string; readonly page: string | null } | null;
}

export interface SeenPanel extends CallPanel {
  readonly seen: () => PanelNow;
}

/** The panel beside the conversation, for a call from its box; `null` where a box has none. */
export const CallPanelContext = createContext<SeenPanel | null>(null);

export function useCallPanel(beside: PanelBeside): SeenPanel {
  const { thread, pages, appId, from, mates, close } = beside;
  const store = useAccountStoreForAdapters();
  const orgId = useAccountOrgId();
  const closeReview = useCloseReview();
  const follow = (number: number) =>
    store === null || orgId === null || appId === undefined
      ? undefined
      : appAtomRegistry.get(
          store.data.project(copyFollowOf, { orgId, appId, number, part: undefined }),
        );
  const mergedDoor = () =>
    store === null || orgId === null || appId === undefined || from.kind !== "conversation"
      ? undefined
      : appAtomRegistry
          .get(
            store.data.project(mateMainPreviewOf, {
              orgId,
              appId,
              mateProjectId: from.mateProjectId,
            }),
          )
          .sites?.changed.find(({ address }) => address !== undefined)?.address?.url;
  const worked = () =>
    lastChangeWorkedOn({
      ...beside,
      changes: (beside.changes ?? [])
        .filter((each) => from.kind === "conversation" && each.mateProjectId === from.mateProjectId)
        .toSorted(
          (one, other) => Number(isActiveChange(other.state)) - Number(isActiveChange(one.state)),
        ),
    });
  const now = (): ShowNow => ({
    ...beside,
    making: beside.copies.flatMap(({ held, change }) => (held ? [change] : [])),
    worked: worked(),
    follow,
    mergedDoor,
    mateName: (projectId) =>
      [...mates.values()].find((mate) => mate?.projectId === projectId)?.name,
  });
  const seen = (): PanelNow => {
    const { design, surface } = beside;
    const page = thread === null || design === null ? null : pageInSight(thread, design);
    return {
      now: now(),
      appId,
      surface,
      design: design === null ? null : { name: design.name, page: page?.title ?? null },
    };
  };
  const show = (what: string, which: string | null): ShowAnswer => {
    if (thread === null) return { shown: false, why: "that page is not offered here" };
    const { opens, answer } = planShow(what, which, now());
    // An open review lies over the panel.
    if (opens !== null) closeReview();
    const panel = useRightPanelStore.getState();
    switch (opens?.kind) {
      case "close":
        close();
        break;
      case "site":
        panel.openSite(thread, opens.url);
        break;
      case "change":
        if (opens.wakes !== undefined) pressAddress(opens.wakes);
        panel.openBrowserOn(thread, { number: opens.number });
        break;
      case "page":
        // The menu's own Design press may list the designs anew; asked aloud, the one open returns.
        if (opens.page === "design") panel.open(thread, "design");
        else pages.find(({ kind }) => kind === opens.page)?.onClick();
        break;
    }
    return answer;
  };
  const { shows, sees } = useStableHandlers({ shows: show, sees: seen });
  return useMemo(() => ({ show: shows, seen: sees }), [sees, shows]);
}
