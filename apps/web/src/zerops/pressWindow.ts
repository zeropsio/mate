import {
  changePressDrawn,
  CHECK_AFTER_MS,
  committedReached,
  hqDeliveryKey,
  isSavedProjectPress,
  keptProjectPress,
  readsOfState,
  savedPress,
  settingId,
  type AccountStore,
  type PressEvent,
  type ProjectPressIntent,
  type SavedPress,
  type SavedProjectPress,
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
  /** No surface of this tab waits for the answer any more: what it acts on tells how it went. */
  alone?: boolean;
  /** Another window made it and may still be sending it. */
  other?: boolean;
};

/** A press told where what it is about stands, or in a window over it. */
type ShownPress = Exclude<SavedPress, SavedProjectPress>;

/**
 * What a press holds, drawn in turn: its change, the application's Production, which one press moves
 * at a time, or its task.
 */
export const pressSubject = (
  press:
    | { readonly link: { readonly appId: string; readonly number: number } }
    | { readonly appId: string; readonly write?: { readonly taskId: string } },
) =>
  JSON.stringify(
    "link" in press
      ? [press.link.appId, press.link.number]
      : press.write !== undefined
        ? [press.appId, "task", press.write.taskId]
        : [press.appId, "release"],
  );

export type PressView = "sending" | "checking" | "waiting" | "unavailable";
const decode = Schema.decodeUnknownOption(Schema.fromJsonString(savedPress));
const readKept = (name: string) => storedValue(name, Schema.NullOr(savedPress), null).read();
const delays = [10_000, 60_000, 300_000] as const;
/** How long a press another open window has just sent is left to it, unless that window lets go sooner. */
const SENT_ELSEWHERE_MS = 60_000;

const isOpen = ({ event }: Pending) => typeof event !== "object";

export function observePresses(
  orgId: string,
  address: string,
  store: AccountStore,
  resume: (press: SavedPress) => Promise<void>,
  drawShown: (press: ShownPress, view: PressView | null, recovered: boolean) => void,
  present: (press: ShownPress, answer: Refusal) => boolean,
) {
  const prefix = `hq-press:${encodeURIComponent(new URL(address).origin)}:${encodeURIComponent(orgId)}:`;
  const key = (id: string) => prefix + encodeURIComponent(id);
  const scope = new AbortController();
  const active = captureAccountLifetime();
  const current = () => active() && !scope.signal.aborted;
  const pending = new Map<string, Pending>();
  const seen = new Set<string>();
  const notices = new Set<string>();
  const waiters = new Map<string, Set<(answered: boolean) => void>>();
  const draw = (press: SavedPress, view: PressView | null, recovered: boolean) => {
    if (!isSavedProjectPress(press)) drawShown(press, view, recovered);
  };
  const settleWaiters = (id: string, answered: boolean) => {
    for (const settle of waiters.get(id) ?? []) settle(answered);
    waiters.delete(id);
  };
  /** The project presses told where the thing they act on stands (`heldPresses`). */
  const held = new Map<string, SavedProjectPress>();
  const hold = (press: SavedProjectPress, refused?: string) => {
    held.set(press.requestId, press);
    store.dispatch({
      kind: "held-press",
      requestId: press.requestId,
      press: {
        kind: press.kind,
        at: { ...press.at, orgId },
        ...(refused === undefined ? {} : { refused }),
      },
    });
  };
  const letGo = (requestId: string) => {
    if (held.delete(requestId)) store.dispatch({ kind: "held-press", requestId, press: null });
  };
  const finish = (entry: Pending, recovered: boolean, refused = false) => {
    const { press } = entry;
    clearTimeout(entry.timer);
    pending.delete(press.requestId);
    if (!refused) letGo(press.requestId);
    settleWaiters(press.requestId, true);
    draw(press, null, recovered);
    for (const other of pending.values()) {
      if (
        !isSavedProjectPress(press) &&
        !isSavedProjectPress(other.press) &&
        pressSubject(other.press) === pressSubject(press)
      )
        publish(other);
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
  /** What a project press is waiting for, told in its own place and never in a window over it. */
  const reflectProject = (entry: Pending, press: SavedProjectPress) => {
    const { event } = entry;
    if (typeof event !== "object") {
      if (entry.alone && !entry.other) hold(press);
      return;
    }
    if (!entry.alone) return finish(entry, false);
    if (event.became === "done") {
      const read = readsOfState(store.state());
      const followed = event.committed.filter(
        ({ scope: at }) => read.delivery(hqDeliveryKey(orgId, at)) !== undefined,
      );
      // From here the operation HQ took says itself how it goes, where it goes.
      if (committedReached(read, orgId, followed)) finish(entry, true);
      return;
    }
    hold(press, event.message);
    finish(entry, true, true);
  };
  const titleOf = (press: ShownPress) => {
    if ("link" in press)
      return press.kind === "send-back-draft"
        ? `#${press.link.number} wasn't sent back`
        : `#${press.link.number}`;
    if ("tag" in press)
      return press.kind === "release"
        ? `${press.tag} wasn't released`
        : `Production wasn't rolled back to ${press.tag}`;
    const board = readsOfState(store.state()).fact("hqAppTasks", settingId(press));
    if (board.kind !== "known") return "Board";
    return board.value.tasks.find(({ id }) => id === press.write.taskId)?.title ?? "Board";
  };
  const reflect = (entry: Pending) => {
    if (!current()) return;
    const { event, press } = entry;
    if (isSavedProjectPress(press)) return reflectProject(entry, press);
    if (typeof event !== "object") return;
    if (event.became === "done") {
      if (
        changePressDrawn(
          readsOfState(store.state()),
          press.kind === "task-source"
            ? { orgId: press.orgId, link: { appId: press.appId } }
            : press,
          event.committed,
        )
      )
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
          title: titleOf(press),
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
      pending.get(entry.press.requestId) !== entry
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
      const before = pending.get(requestId);
      if (before) clearTimeout(before.timer);
      // Pressed again: what was said of the press before it is over.
      if (isSavedProjectPress(press))
        for (const [id, earlier] of held)
          if (
            id === requestId ||
            (!pending.has(id) &&
              earlier.kind === press.kind &&
              (earlier.subject === press.subject ||
                (press.kind === "create-birth" && earlier.at?.appId === press.at?.appId)))
          )
            letGo(id);
      const entry: Pending = { press, event, misses: 0 };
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
    const unanswered = event === "retry" || event === "missing";
    if (unanswered) {
      entry.alone = true;
      entry.other = false;
    }
    if (unanswered || typeof event === "object") settleWaiters(requestId, !unanswered);
    if (event === "retry" && isTabShown()) {
      entry.timer = setTimeout(
        () => check(entry),
        delays[Math.min(entry.misses++, delays.length - 1)],
      );
    }
    reflect(entry);
  };
  const acquire = (
    name: string,
    press: SavedPress | null,
    leave: number = CHECK_AFTER_MS,
    other = false,
  ) => {
    if (!current() || !name.startsWith(prefix) || !press) return;
    if (press.orgId !== orgId || key(press.requestId) !== name) return;
    if (seen.has(press.requestId)) return;
    seen.add(press.requestId);
    const entry: Pending = { press, event: "retry", misses: 0, leave, alone: true, other };
    pending.set(press.requestId, entry);
    draw(press, "checking", false);
    reflect(entry);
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
        true,
      );
    else {
      const kept = pending.get(decodeURIComponent(own));
      if (kept?.event !== "retry") return;
      // HQ may have taken nothing of it, and asking closes its ID: whoever sent it goes on with it.
      if (kept.leave === undefined) check(kept);
      else {
        finish(kept, !isSavedProjectPress(kept.press));
        // The next try goes under the same ID.
        seen.delete(kept.press.requestId);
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
      settleWaiters(entry.press.requestId, false);
    }
    pending.clear();
    for (const id of held.keys()) letGo(id);
    for (const id of notices) noticeDoor.close(id);
  }
  return {
    orgId,
    signal: scope.signal,
    close,
    receive,
    wake,
    held: (subject: string) => {
      for (const { press } of pending.values())
        if (
          !isSavedProjectPress(press) &&
          press.kind !== "task-source" &&
          pressSubject(press) === subject
        )
          return press;
      return undefined;
    },
    /**
     * An earlier press that acts on what this one does and stands in its way: the same request, or
     * another one HQ has not answered yet.
     */
    heldProject: (intent: ProjectPressIntent) => {
      const own = keptProjectPress(intent, "", 0);
      for (const { press, event } of pending.values()) {
        if (!isSavedProjectPress(press) || press.kind !== own.kind || press.subject !== own.subject)
          continue;
        if (press.requestId === own.requestId) continue;
        const same = press.body === own.body;
        if (typeof event !== "object" || (same && event.became === "done")) return { press, same };
      }
      return undefined;
    },
    /** Whether HQ's answer to the press came; `false` once asking for it now cannot tell. */
    answered: (id: string) =>
      new Promise<boolean>((resolve) => {
        const entry = pending.get(id);
        if (!entry || !isOpen(entry)) return resolve(true);
        if (!current() || !isTabShown() || !browserPlatformSignals.online()) return resolve(false);
        waiters.set(id, (waiters.get(id) ?? new Set()).add(resolve));
        if (entry.event === "retry" || entry.event === "missing") check(entry);
      }),
    /** Whether another open window made the press and may still be sending it. */
    sentElsewhere: (id: string) => pending.get(id)?.other === true,
    ask: (id: string) => {
      const entry = pending.get(id);
      if (!entry) return false;
      if (entry.event === "retry" || entry.event === "missing") check(entry);
      return true;
    },
  };
}
