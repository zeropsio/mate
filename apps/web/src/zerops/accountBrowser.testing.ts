/** A browser of one signed-in account for cases that keep something in it: an empty one before each. */
import { afterEach, beforeEach } from "vite-plus/test";
import { closeAccountLifetime, openAccountLifetime } from "./accountLifetime";

/** What the browser keeps; the cases of the calling file share it, each from empty. */
export function accountBrowser(viewer = "viewer"): Map<string, string> {
  const values = new Map<string, string>();
  const original = Object.getOwnPropertyDescriptor(globalThis, "window");
  beforeEach(() => {
    values.clear();
    const localStorage = {
      get length() {
        return values.size;
      },
      key: (i: number) => [...values.keys()][i] ?? null,
      getItem: (k: string) => values.get(k) ?? null,
      setItem: (k: string, v: string) => void values.set(k, v),
      removeItem: (k: string) => void values.delete(k),
    };
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: Object.assign(new EventTarget(), {
        localStorage,
        CustomEvent,
        document: new EventTarget(),
      }),
    });
    openAccountLifetime(viewer);
  });
  afterEach(async () => {
    await closeAccountLifetime();
    if (original) Object.defineProperty(globalThis, "window", original);
    else Reflect.deleteProperty(globalThis, "window");
  });
  return values;
}
