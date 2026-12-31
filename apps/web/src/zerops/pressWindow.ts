import {
  changePressDrawn,
  CHECK_AFTER_MS,
  readsOfState,
  savedPress,
  type AccountStore,
  type PressEvent,
  type SavedPress,
} from "@t3tools/client-runtime/data";
import { draftMoved } from "@t3tools/client-runtime/zerops/work/changePress";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { noticeDoor } from "~/lib/notices";
import { storedValue } from "~/lib/storedState";
import {
  accountLocalStorage,
  accountStorageKey,
  captureAccountLifetime,
  onAccountLifetimeClose,
} from "./accountLifetime";
import { browserPlatformSignals, isTabShown } from "./browserSignals";

type Refusal = Extract<PressEvent, { message: string }>;
type Pending = {
  press: SavedPress;
  event: PressEvent;
  misses: number;
  /** Another window's: how long after its sending this one asks about it. */
  leave?: number;
  timer?: ReturnType<typeof setTimeout>;
};

/** What a press holds: its change, or the application's Production, which one press moves at a time. */
export const pressSubject = (
  press: { readonly link: { readonly appId: string; readonly number: number } } | { appId: string },
) =>
  JSON.stringify(
    "link" in press ? [press.link.appId, press.link.number] : [press.appId, "release"],
  );

const undoneTitle = (press: SavedPress) =>
  "link" in press
    ? press.kind === "send-back-draft"
      ? `#${press.link.number} wasn't sent back`
      : `#${press.link.number}`
    : press.kind === "release"
      ? `${press.tag} wasn't released`
      : `Production wasn't rolled back to ${press.tag}`;

export type PressView = "sending" | "checking" | "waiting" | "unavailable";
const decode = Schema.decodeUnknownOption(Schema.fromJsonString(savedPress));
const readKept = (name: string) => storedValue(name, Schema.NullOr(savedPress), null).read();
const delays = [10_000, 60_000, 300_000] as const;
/** How long a press another open window has just sent is left to it, unless that window lets go sooner. */
const SENT_ELSEWHERE_MS = 60_000;

export function observePresses(
  orgId: string,
  address: string,
  store: AccountStore,
  resume: (press: SavedPress) => Promise<void>,
  draw: (press: SavedPress, view: PressView | null, recovered: boolean) => void,
  present: (press: SavedPress, answer: Refusal) => boolean,
) {
  const prefix = `hq-press:${encodeURIComponent(new URL(address).origin)}:${encodeURIComponent(orgId)}:`;
  const key = (id: string) => prefix + encodeURIComponent(id);
  const scope = new AbortController();
  const active = captureAccountLifetime();
  const current = () => active() && !scope.signal.aborted;
  const pending = new Map<string, Pending>();
  const seen = new Set<string>();
  const notices = new Set<string>();
  const finish = (entry: Pending, recovered: boolean) => {
    const { press } = entry;
    clearTimeout(entry.timer);
    pending.delete(press.requestId);
    draw(press, null, recovered);
    for (const other of pending.values()) {
      if (pressSubject(other.press) === pressSubject(press)) publish(other);
    }
    try {
      accountLocalStorage.removeItem(key(press.requestId));
    } catch {
      /* A later visit can ask again. */
    }
  };
  function publish({ press, event }: Pending) {
    draw(
      press,
      event === "save"
        ? "sending"
        : event === "retry" || event === "missing"
          ? "unavailable"
          : typeof event === "object" && event.became === "done"
            ? "waiting"
            : "checking",
      typeof event === "object" && event.became !== "done",
    );
  }
  const reflect = (entry: Pending) => {
    if (!current()) return;
    const { event, press } = entry;
    if (typeof event !== "object") return;
    if (event.became === "done") {
      if (changePressDrawn(readsOfState(store.state()), press, event.committed))
        finish(entry, event.recovered === true);
      return;
    }
    // The Mate already has the message a Send back without a note stands for.
    if (press.kind === "send-back-draft" && !press.withNote && draftMoved(event.code))
      return finish(entry, true);
    if (!isTabShown()) return;
    if (!present(press, event)) {
      const id = noticeDoor.add({
        ...noticeDoor.stacked({
          type: "error",
          title: undoneTitle(press),
          description: event.message,
        }),
        timeout: 0,
      });
      notices.add(id);
    }
    finish(entry, true);
  };
  const check = (entry: Pending) => {
    if (
      !current() ||
      !isTabShown() ||
      !browserPlatformSignals.online() ||
      !pending.has(entry.press.requestId)
    )
      return;
    clearTimeout(entry.timer);
    const wait = entry.press.sentAt + (entry.leave ?? CHECK_AFTER_MS) - Date.now();
    if (wait > 0) {
      entry.timer = setTimeout(() => check(entry), Math.min(wait, 2_147_483_647));
      return;
    }
    void resume(entry.press);
  };
  const receive = (press: SavedPress, event: PressEvent) => {
    if (!current() || press.orgId !== orgId) return;
    const { requestId } = press;
    if (event === "save") {
      const entry = { press, event, misses: 0 };
      pending.set(requestId, entry);
      seen.add(requestId);
      publish(entry);
      try {
        accountLocalStorage.setItem(key(requestId), JSON.stringify(press));
      } catch {
        /* Storage can be forbidden. */
      }
      return;
    }
    const entry = pending.get(requestId);
    if (!entry) return;
    entry.event = event;
    if (event === "forget") return finish(entry, false);
    if (event === "checking") clearTimeout(entry.timer);
    publish(entry);
    if (event === "retry" && isTabShown()) {
      entry.timer = setTimeout(
        () => check(entry),
        delays[Math.min(entry.misses++, delays.length - 1)],
      );
    }
    reflect(entry);
  };
  const acquire = (name: string, press: SavedPress | null, leave: number = CHECK_AFTER_MS) => {
    if (!current() || !name.startsWith(prefix) || !press) return;
    if (press.orgId !== orgId || key(press.requestId) !== name) return;
    if (seen.has(press.requestId)) return;
    seen.add(press.requestId);
    const entry: Pending = { press, event: "retry", misses: 0, leave };
    pending.set(press.requestId, entry);
    draw(press, "checking", false);
    check(entry);
  };
  const storage = ({ key: name, newValue, oldValue }: StorageEvent) => {
    const owner = accountStorageKey(prefix);
    if (!owner || !name?.startsWith(owner)) return;
    const own = name.slice(owner.length);
    if (newValue)
      acquire(
        prefix + own,
        Option.getOrNull(decode(newValue)),
        oldValue === null ? SENT_ELSEWHERE_MS : CHECK_AFTER_MS,
      );
    else {
      const held = pending.get(decodeURIComponent(own));
      if (held?.event !== "retry") return;
      // HQ may have taken nothing of it, and asking closes its ID: whoever sent it goes on with it.
      if (held.leave === undefined) check(held);
      else {
        finish(held, true);
        // The next try goes under the same ID.
        seen.delete(held.press.requestId);
      }
    }
  };
  const wake = (connected = false) => {
    for (const entry of pending.values()) {
      if (entry.event === "retry" || (entry.event === "missing" && connected)) check(entry);
      else reflect(entry);
    }
  };
  const stop = browserPlatformSignals.listen((signal) => {
    if ((signal.type === "network" && signal.online) || signal.type === "restored") wake(true);
    else if (
      (signal.type === "visibility" && !signal.hidden) ||
      (signal.type === "wake" && signal.visible)
    )
      wake();
  });
  const unsubscribe = store.subscribe(() => {
    for (const entry of pending.values())
      if (typeof entry.event === "object" && entry.event.became === "done") reflect(entry);
  });
  window.addEventListener("storage", storage);
  try {
    for (const name of accountLocalStorage.keys())
      if (name.startsWith(prefix)) acquire(name, readKept(name));
  } catch {
    /* This tab can still send. */
  }
  const off = onAccountLifetimeClose(close);
  function close() {
    if (scope.signal.aborted) return;
    scope.abort();
    off();
    stop();
    unsubscribe();
    window.removeEventListener("storage", storage);
    for (const entry of pending.values()) {
      clearTimeout(entry.timer);
      draw(entry.press, null, true);
    }
    pending.clear();
    for (const id of notices) noticeDoor.close(id);
  }
  return {
    orgId,
    signal: scope.signal,
    close,
    receive,
    wake,
    held: (subject: string) =>
      Array.from(pending.values()).find(({ press }) => pressSubject(press) === subject)?.press,
    ask: (id: string) => {
      const entry = pending.get(id);
      if (!entry) return false;
      if (entry.event === "retry" || entry.event === "missing") check(entry);
      return true;
    },
  };
}
