import { systemExchangeClock, type ExchangeClock } from "../../zerops/environments/exchange.ts";
import { HqError, type HqApi } from "../../zerops/hq/client.ts";
import type { PlatformSignals } from "../../zerops/knowledge/signals.ts";
import {
  MATE_ENTRIES_INTERVAL_MS,
  mateEntriesId,
  mateEntriesLink,
  mateEntriesScope,
  type MateEntriesKey,
} from "../families/hqMateEntries.ts";
import { readsOfState, type AccountStore } from "../store.ts";
import { makeSettingsReads, type SettingRead } from "./hqSettingsReads.ts";

export function makeMateEntries({
  store,
  api,
  signals,
  clock = systemExchangeClock,
}: {
  readonly store: AccountStore;
  readonly api: Pick<HqApi, "mateEntries">;
  readonly signals: PlatformSignals;
  readonly clock?: Pick<ExchangeClock, "now" | "setTimer">;
}) {
  const reads = makeSettingsReads(store, "mateEntries");
  const held = new Map<string, { count: number; stop: () => void }>();
  let closed = false;
  const pageRead = (key: MateEntriesKey): SettingRead<"hqMateEntries"> => ({
    family: "hqMateEntries",
    id: mateEntriesId(key),
    scope: mateEntriesScope(key),
    link: mateEntriesLink(key),
    read: async (signal) => {
      try {
        return await api.mateEntries(key.projectId, key.before, signal);
      } catch (cause) {
        if (cause instanceof HqError && cause.status === 404 && cause.code === "http_404")
          return "notKept";
        // Whoever may not read an older page may not read the newest one either: it asks again and hears so.
        if (cause instanceof HqError && (cause.status === 403 || cause.status === 404))
          if (key.before !== null) reads.again(pageRead({ ...key, before: null }));
        throw cause;
      }
    },
  });
  const watch = (key: MateEntriesKey) => {
    const spec = pageRead(key);
    // A page opened again may be its reader's by now.
    if (readsOfState(store.state()).phase(spec.link) === "refused") reads.again(spec);
    const release = reads.demand(spec);
    const visits = () => {
      const parts = readsOfState(store.state()).fact("mateParts", key.projectId);
      if (parts.kind === "known") return parts.value.visits;
    };
    let seen = visits();
    const unsubscribe = store.subscribe(() => {
      const next = visits();
      if (next === seen) return;
      seen = next;
      if (next !== undefined) reads.again(spec);
    });
    let due = clock.now().wall + MATE_ENTRIES_INTERVAL_MS;
    let cancel = () => {};
    const sample = () => {
      cancel();
      if (signals.hidden()) return;
      const now = clock.now().wall;
      if (now >= due) {
        due = now + MATE_ENTRIES_INTERVAL_MS;
        if (readsOfState(store.state()).phase(spec.link) !== "refused") reads.again(spec);
      }
      cancel = clock.setTimer(due - now, sample);
    };
    const unlisten = signals.listen((signal) => {
      if (signal.type === "visibility" || signal.type === "wake") sample();
    });
    sample();
    return {
      count: 0,
      stop: () => {
        cancel();
        unlisten();
        unsubscribe();
        release();
      },
    };
  };
  return {
    demand: (key: MateEntriesKey) => {
      if (closed) return () => {};
      const id = mateEntriesId(key);
      const page = held.get(id) ?? watch(key);
      held.set(id, page);
      page.count++;
      let released = false;
      return () => {
        if (released || closed) return;
        released = true;
        if (--page.count === 0) {
          held.delete(id);
          page.stop();
        }
      };
    },
    again: (key: MateEntriesKey) => reads.again(pageRead(key)),
    opened: (key: MateEntriesKey) => reads.opened(pageRead(key)),
    close: () => {
      closed = true;
      for (const page of held.values()) page.stop();
      held.clear();
      reads.close();
    },
  };
}
