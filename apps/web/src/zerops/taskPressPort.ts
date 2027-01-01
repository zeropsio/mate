import type { AccountStore, PressPort } from "@t3tools/client-runtime/data";

type Window = Required<PressPort> & { readonly orgId: string };

const windows = new WeakMap<AccountStore, Window>();
const inactive = AbortSignal.abort();

/** Hands task presses of `store` to the window that keeps this organization's presses. */
export function keepTaskPresses(store: AccountStore, window: Window): void {
  windows.set(store, window);
}

/** Where a task press is kept past this page: the last window of its account, even once closed. */
export function taskPressPort(store: AccountStore): Required<PressPort> {
  const alone = new AbortController().signal;
  return {
    onPress: (press, event) => windows.get(store)?.onPress(press, event),
    pressSignal: (orgId) => {
      const window = windows.get(store);
      if (window === undefined) return alone;
      return window.orgId === orgId ? window.pressSignal(orgId) : inactive;
    },
  };
}
