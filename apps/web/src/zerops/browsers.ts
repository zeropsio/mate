import { browserRead, browserView, type BrowserPress } from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useEffect, useSyncExternalStore } from "react";
import { useAccountOrgId, useProjection } from "./accountData";
import { useSettingsReadHost } from "./accountSettingsReads";

const unread = Atom.make({ ...browserView(null, null, null), reading: true, failure: null });
const empty: ReadonlyMap<string, BrowserPress> = new Map();
const none = () => empty;
const idle = () => () => {};

function useBrowserPage(noticesOnly: boolean) {
  const host = useSettingsReadHost("browsers");
  const orgId = useAccountOrgId();
  const view = useProjection(browserRead, orgId, unread);
  const presses = useSyncExternalStore(host?.subscribe ?? idle, host?.snapshot ?? none, none);
  const unsettled = [...presses.values()].some((press) => press.state === "unknown");
  const wanted = !noticesOnly || view.hasNotices || unsettled;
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

export function useBrowsers() {
  return useBrowserPage(false);
}

export function useNewBrowsers() {
  const { rows, questions, own, claims, presses, confirm, end, said } = useBrowserPage(true);
  return { rows, questions, own, claims, presses, confirm, end, said };
}
