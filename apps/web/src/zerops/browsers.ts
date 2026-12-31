import {
  browserRead,
  browsersView,
  openBrowsers,
  STREAM_POLICY,
  type BrowserPress,
} from "@t3tools/client-runtime/data";
import type { HqOpenBrowser } from "@t3tools/shared/hqStream";
import { Atom } from "effect/reactivity";
import { useEffect, useSyncExternalStore } from "react";
import { useAccountOrgId, useProjection } from "./accountData";
import { useSettingsReadHost } from "./accountSettingsReads";
import { useHeldFor } from "./useHeldFor";

const unread = Atom.make({ ...browsersView(null, null, null), reading: true, failure: null });
const openUnread = Atom.make<ReadonlyArray<HqOpenBrowser> | null>(null);
const empty: ReadonlyMap<string, BrowserPress> = new Map();
const none = () => empty;
const idle = () => () => {};

function useBrowserPage(outcomesOnly: boolean) {
  const host = useSettingsReadHost("browsers");
  const orgId = useAccountOrgId();
  const view = useProjection(browserRead, orgId, unread);
  const presses = useSyncExternalStore(host?.subscribe ?? idle, host?.snapshot ?? none, none);
  const unsettled = [...presses.values()].some((press) => press.state === "unknown");
  const wanted = !outcomesOnly || unsettled;
  useEffect(() => {
    if (wanted) return host?.demand();
  }, [host, wanted]);
  return {
    ...view,
    presses,
    confirm: host?.confirm,
    end: host?.end,
    said: host?.said,
    opened: host?.opened,
    again: host?.again,
  };
}

/** The person's browsers with Mate open now, `null` before HQ says, and which of them this one is. */
export function useOpenBrowsers() {
  return {
    open: useProjection(openBrowsers, useAccountOrgId(), openUnread),
    here: useSettingsReadHost("browsers")?.here,
  };
}

export function useBrowsers() {
  return useBrowserPage(false);
}

/** The list has not come in the time a stream has for its first answer. */
export function useBrowsersOverdue(page: ReturnType<typeof useBrowsers>) {
  return useHeldFor(page.reading && page.rows.length === 0, STREAM_POLICY.baselineTimeoutMs);
}

/** What the person's presses did, for every page; HQ's list is read only while one has no answer. */
export function useBrowserOutcomes() {
  const { rows, claims, presses, end, said } = useBrowserPage(true);
  return { rows, claims, presses, end, said };
}
