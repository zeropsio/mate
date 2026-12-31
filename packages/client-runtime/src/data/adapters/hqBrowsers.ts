import * as DateTime from "effect/DateTime";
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
  /** An earlier sign-out of it got no answer: the page keeps saying so while it asks again. */
  readonly unsure?: true;
  readonly own?: true;
  /** The person said this browser isn't theirs: its sign-out tells them of their password. */
  readonly notMe?: true;
};
const signedOut = (cause: unknown): cause is HqError =>
  cause instanceof HqError &&
  ((cause.status === 409 && cause.code === "conflict" && cause.reason === "browser_ended") ||
    (cause.status === 404 && cause.code === "browser_not_found"));

export function makeBrowsers({
  store,
  api,
  orgId,
}: {
  store: AccountStore;
  api: Pick<
    HqApi,
    "browsers" | "thisBrowser" | "onBrowserChange" | "confirmBrowser" | "endBrowser"
  >;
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
      // From a browser that isn't confirmed a sign-out leaves the other one in the list (mate-hq spec/sign-in.md).
      if (!confirmed && standing?.known === false && standing.id !== id) {
        const now = DateTime.formatIso(DateTime.nowUnsafe());
        return [{ ...row, signedOutAt: now > row.lastUsedAt ? now : row.lastUsedAt }];
      }
      if (!confirmed) return [];
      const { key: _key, number: _number, code: _code, ...rest } = row;
      return [{ ...rest, known: true }];
    });
    reads.answered(spec, { standing, list: { ...list, browsers } });
  };
  const refresh = () => reads.readAfterWrite(spec);
  const retryable = new WeakSet<BrowserPress>();
  const press = async (id: string, shown?: Shown, retry = false, notMe = false) => {
    const before = presses.get(id);
    const active = before?.state;
    if (closed || active === "confirming" || active === "ending") return;
    const row = readsOfState(store.state())
      .derived(browserRead, orgId)
      .rows.find((row) => row.id === id);
    const act = shown ? "confirm" : "end";
    const own =
      act === "end" && (before?.act === "end" ? before.own : api.thisBrowser()?.id === id);
    const pressed = {
      ...(own ? { own: true as const } : {}),
      ...(act === "end" && (notMe || before?.notMe) ? { notMe: true as const } : {}),
      act,
      name: row?.name ?? before?.name,
      failure: null,
      ...(act === "end" && active === "unknown" ? { unsure: true as const } : {}),
    } as const;
    publish(id, { ...pressed, state: shown ? "confirming" : "ending" });
    let result: BrowserPress = { ...pressed, state: shown ? "confirmed" : "ended" };
    try {
      if (shown) await api.confirmBrowser(id, shown);
      else await api.endBrowser(id);
    } catch (cause) {
      if (shown && signedOut(cause)) {
        result = { ...pressed, state: "gone", failure: cause.message };
      } else if (
        !retry &&
        cause instanceof HqError &&
        (cause.kind === "refused" || cause.status === 429)
      )
        result = { ...pressed, state: "refused", failure: cause.message };
      else result = { ...pressed, state: "unknown" };
    }
    if (closed) return;
    if (result.state !== "refused" && result.state !== "unknown")
      answered(id, result.state === "confirmed");
    if (!shown && !retry && (result.state === "unknown" || result.state === "refused"))
      retryable.add(result);
    publish(id, result);
    if (!retry || result.state === "ended") refresh();
  };
  const retryEnd = (id: string) => press(id, undefined, true);
  let holders = 0;
  let release: (() => void) | undefined;
  const stopStanding = api.onBrowserChange(() => {
    if (release) refresh();
  });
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
          if (!row) {
            if (press.act === "confirm") publish(id, null);
            else if (retryable.delete(press)) void retryEnd(id);
          } else if (press.act === "end") {
            if (row.signedOutAt) publish(id, { ...press, state: "ended" });
          } else if (row.known)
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
    opened: () => {
      if (!closed) reads.opened(spec);
    },
    again: () => reads.again(spec),
    confirm: (shown: Shown) => press(shown.id, shown),
    end: (id: string, notMe = false) => press(id, undefined, false, notMe),
    /** This page's own browser, once its key is proved. */
    here: () => api.thisBrowser()?.id,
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
      stopStanding();
      stopRead?.();
      reads.close();
      presses = new Map();
      listeners.clear();
    },
  };
}
