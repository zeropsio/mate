import { act, createElement } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it } from "vite-plus/test";

import { createMemoryStorage } from "../lib/storage";
import { accountStorageKeyOf, closeAccountLifetime, openAccountLifetime } from "./accountLifetime";
import { useMutedMates } from "./mutedMates";

// witness: apps/web/src/zerops/mutedMates.ts | ForwardCompatibleArray(Schema.String) → Schema.Array(Schema.String)
it("CDS5: A saved muted Mate list keeps its readable entries when one entry is invalid", async () => {
  const account = "account-a";
  const key = accountStorageKeyOf(account, "mate:zerops:muted-mates");
  const storage = createMemoryStorage();
  storage.setItem(key, JSON.stringify(["mate-a", 7, "mate-b"]));
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const originalActFlag = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: Object.assign(new EventTarget(), { localStorage: storage, CustomEvent }),
  });
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });

  function MutedList() {
    return createElement("output", null, useMutedMates().muted.join(","));
  }

  let root: ReactTestRenderer | undefined;
  try {
    openAccountLifetime(account);
    await act(() => {
      root = create(createElement(MutedList));
    });
    expect(root!.root.findByType("output").children).toEqual(["mate-a,mate-b"]);
  } finally {
    await act(() => root?.unmount());
    await closeAccountLifetime();
    if (originalActFlag)
      Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", originalActFlag);
    else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
