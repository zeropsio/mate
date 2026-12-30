import { HqError, type HqApi } from "../../zerops/hq/client.ts";
import { browsersScope } from "../families/hqBrowsers.ts";
import { browserRead, liveBrowsers } from "../projections/hqBrowsers.ts";
import { readsOfState, type AccountStore } from "../store.ts";
import { makeSettingsReads, type SettingRead } from "./hqSettingsReads.ts";

type Shown = Parameters<HqApi["confirmBrowser"]>[1];
/**
 * One browser's press. `unknown` and `refused` give the presses back; `confirmed`, `ended` and `gone` (a yes
 * that came after its sign-out) are HQ's word on it, kept until the page has said it (`said`).
 */
export type BrowserPress = {
  readonly act: "confirm" | "end";
  readonly state: "confirming" | "ending" | "unknown" | "refused" | "confirmed" | "ended" | "gone";
  readonly name: string | undefined;
  readonly failure: string | null;
};
const signedOut = (cause: unknown) =>
  cause instanceof HqError &&
  (cause.code === "browser_ended" || cause.code === "browser_not_found");

export function makeBrowsers({
  store,
  api,
  orgId,
}: {
  store: AccountStore;
  api: Pick<HqApi, "browsers" | "thisBrowser" | "confirmBrowser" | "endBrowser">;
  orgId: string;
}) {
  const reads = makeSettingsReads(store);
  const spec: SettingRead<"hqBrowsers"> = {
    family: "hqBrowsers",
    id: orgId,
    scope: browsersScope(orgId),
    link: `hq:browsers-${encodeURIComponent(orgId)}`,
    read: async (signal) => ({ list: await api.browsers(signal), standing: api.thisBrowser() }),
  };
  let closed = false;
  let presses = new Map<string, BrowserPress>();
  const listeners = new Set<() => void>();
  const publish = (id: string, press: BrowserPress | null) => {
    presses = new Map(presses);
    if (press) presses.set(id, press);
    else presses.delete(id);
    for (const listener of listeners) listener();
  };
  const answered = (id: string, confirmed: boolean) => {
    const fact = readsOfState(store.state()).fact("hqBrowsers", orgId);
    if (fact.kind !== "known") return;
    const { list, standing } = fact.value;
    const browsers = list.browsers.flatMap((row) => {
      if (row.id !== id) return [row];
      if (!confirmed) return [];
      const { key: _key, number: _number, code: _code, ...rest } = row;
      return [{ ...rest, known: true }];
    });
    reads.answered(spec, { standing, list: { ...list, browsers } });
  };
  const refresh = () => reads.readAfterWrite(spec);
  const press = async (id: string, shown?: Shown) => {
    const active = presses.get(id)?.state;
    if (closed || active === "confirming" || active === "ending") return;
    const row = readsOfState(store.state())
      .derived(browserRead, orgId)
      .rows.find((row) => row.id === id);
    const act = shown ? "confirm" : "end";
    const pressed = { act, name: row?.name ?? presses.get(id)?.name, failure: null } as const;
    publish(id, { ...pressed, state: shown ? "confirming" : "ending" });
    let result: BrowserPress = { ...pressed, state: shown ? "confirmed" : "ended" };
    try {
      if (shown) await api.confirmBrowser(id, shown);
      else await api.endBrowser(id);
    } catch (cause) {
      if (signedOut(cause)) {
        if (shown) result = { ...pressed, state: "gone", failure: (cause as HqError).message };
      } else if (cause instanceof HqError && (cause.kind === "refused" || cause.status === 429))
        result = { ...pressed, state: "refused", failure: cause.message };
      else result = { ...pressed, state: "unknown" };
    }
    if (closed) return;
    if (result.state !== "refused" && result.state !== "unknown")
      answered(id, result.state === "confirmed");
    publish(id, result);
    refresh();
  };
  let holders = 0;
  let release: (() => void) | undefined;
  let stopLive: (() => void) | undefined;
  let stopRead: (() => void) | undefined;
  const stop = () => {
    stopLive?.();
    release?.();
    release = undefined;
  };
  const demand = () => {
    if (closed) return () => {};
    if (++holders === 1) {
      stopLive = store.follow(liveBrowsers, orgId, (live) => {
        if (live === null) {
          release?.();
          release = undefined;
        } else if (!release) release = reads.demand(spec);
        else refresh();
      });
      stopRead ??= store.follow(browserRead, orgId, (view) => {
        if (view.reading || view.claims === "unread") return;
        for (const [id, press] of presses) {
          if (press.state !== "unknown" && press.state !== "refused") continue;
          const row = view.rows.find((row) => row.id === id);
          if (!row) publish(id, press.act === "end" ? { ...press, state: "ended" } : null);
          else if (row.known && press.act === "confirm")
            publish(id, press.state === "unknown" ? { ...press, state: "confirmed" } : null);
        }
      });
    }
    return () => {
      if (--holders === 0) stop();
    };
  };
  return {
    demand,
    again: () => reads.again(spec),
    confirm: (shown: Shown) => press(shown.id, shown),
    end: (id: string) => press(id),
    /** The page has said what HQ answered. */
    said: (id: string) => {
      const state = presses.get(id)?.state;
      if (state === "confirmed" || state === "ended" || state === "gone") publish(id, null);
    },
    snapshot: (): ReadonlyMap<string, BrowserPress> => presses,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    close: () => {
      closed = true;
      stop();
      stopRead?.();
      reads.close();
      presses = new Map();
      listeners.clear();
    },
  };
}
