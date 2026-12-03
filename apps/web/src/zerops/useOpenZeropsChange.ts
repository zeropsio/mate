/**
 * A change's address at HQ, opened in Work or on the standalone change page.
 *
 * A Mate writes its change's address into its conversation — the address HQ redirects into this
 * app — so a link to the organization's *official* HQ is read back as the change it names and
 * opened in place; anything else is left exactly as it was.
 *
 * It is an `AppLinkResolver`: it answers with the way to open a link it can take, and with `null`
 * for every other address, so a caller falls through to its normal external open without having
 * to know why. Outside a Zerops session, or until the official HQ is known, it takes nothing.
 */
import { RegistryContext } from "@effect/atom-react";
import { shownHqAppChangesAtom } from "@t3tools/client-runtime/data";
import { homeOf, workState } from "@t3tools/client-runtime/zerops";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { parseChangeUrl } from "@t3tools/shared/hqChanges";
import { useNavigate } from "@tanstack/react-router";
import { use, useCallback } from "react";

import { useRightPanelStore, type WorkReference } from "../rightPanelStore";
import { useHqAddress } from "./projectFlows";
import { WORK_TAB_OF_HOME } from "./workPhase";

/** A change opens beside the current conversation, or on its own page. */
export function useOpenChangePage(threadRef?: ScopedThreadRef | null) {
  const navigate = useNavigate();
  const registry = use(RegistryContext);
  return useCallback(
    ({ groupId, repository, number }: WorkReference & { readonly groupId: string }) => {
      if (threadRef) {
        const changes = registry.get(shownHqAppChangesAtom)[groupId];
        const change = changes?.find(
          (entry) => entry.repo === repository && entry.number === number,
        );
        const home = homeOf(workState({ kind: "change", change: change ?? {}, task: null }));
        useRightPanelStore.getState().openWork(threadRef, {
          groupId,
          tab: WORK_TAB_OF_HOME[home] ?? WORK_TAB_OF_HOME.working,
          work: { repository, number },
        });
        return;
      }
      void navigate({
        to: "/change/$groupId/$repository/$number",
        params: { groupId, repository, number: String(number) },
      });
    },
    [navigate, registry, threadRef],
  );
}

export function useOpenZeropsChange(
  threadRef?: ScopedThreadRef | null,
): (href: string) => (() => void) | null {
  const openChangePage = useOpenChangePage(threadRef);
  const hqAddress = useHqAddress();
  return useCallback(
    (href) => {
      if (hqAddress === undefined) return null;
      // The address names the change's application, which is its group.
      const link = parseChangeUrl(href, hqAddress);
      if (link === null) return null;
      return () =>
        openChangePage({ groupId: link.appId, repository: link.repo, number: link.number });
    },
    [hqAddress, openChangePage],
  );
}
