/**
 * What the settings' pages need before they are pressed. Their code, once one of them is open, so
 * going to the next is one frame and never an empty page; and what takes seconds to say, Zerops'
 * billing, with HQ's activity and Code's repositories, so it is mostly read by the time its page is
 * open. The pages whose first rows HQ says are read as they are pointed at:
 * asked with every page, they cost each opening their questions.
 */
import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";

import type { FileRouteTypes } from "~/routeTree.gen";

import { useDetailDemand } from "./accountData";
import { useSettingsReadHost } from "./accountSettingsReads";
import { useBellDemand } from "./bellSettings";
import { useActivityPages } from "./useActivity";
import { useOrgTaskSource } from "./useTaskSourceSettings";
import { useAccountOrgId } from "./ZeropsAccountData";

/**
 * What an organization's billing is read from: its record (verified or not), its spending by day and
 * by month (the runway's rate), and its add-on charges.
 */
const BILLING_READS = [
  "organizationCredit",
  "projectSpend",
  "organizationMonthSpend",
  "organizationAddonSpend",
] as const;

/** Reads an organization's billing while the caller is drawn; none for `null`. */
export function useBillingRead(orgId: string | null): void {
  useDetailDemand(BILLING_READS, undefined, orgId);
}

/** One list for every render: a new one would ask again. */
const FIRST_PAGE = [null] as const;
const NONE: ReadonlyArray<null> = [];

/**
 * `pages`: every settings page, for its code. `offered`: the open room's, as this viewer is offered
 * them; what they are not offered is not read. `pointed`: the page pointed at, whose rows then
 * mostly come with it, not after it.
 */
export function useSettingsAhead(
  pages: ReadonlyArray<FileRouteTypes["fullPaths"]>,
  offered: ReadonlyArray<string>,
  pointed: string | null,
): void {
  const router = useRouter();
  useEffect(() => {
    const ahead = setTimeout(() => {
      // A design page's router holds the page it draws alone.
      for (const to of pages)
        if (to in router.routesByPath) void router.loadRouteChunk(router.routesByPath[to]);
    }, 200);
    return () => clearTimeout(ahead);
  }, [pages, router]);
  const orgId = useAccountOrgId();
  useBillingRead(offered.includes("/settings/billing") ? orgId : null);
  useDetailDemand("hqRepositories", undefined, offered.includes("/git") ? orgId : null);
  useActivityPages("people", offered.includes("/settings/activity") ? FIRST_PAGE : NONE);
  useBellDemand(pointed === "/settings/notifications");
  const browsers = useSettingsReadHost("browsers");
  useEffect(() => {
    if (pointed === "/settings/browsers") return browsers?.demand();
  }, [pointed, browsers]);
  const automation = pointed === "/settings/automation";
  useOrgTaskSource("hqGithub", automation);
  useOrgTaskSource("hqSlack", automation);
  useOrgTaskSource("hqDiscord", automation);
  useOrgTaskSource("hqTaskLimits", automation);
}
