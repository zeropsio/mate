import type { HqApi } from "@t3tools/client-runtime/zerops/hq";
import { afterEach, expect, it } from "vite-plus/test";

import { keepRingingHere } from "./bellDevice";

const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
afterEach(() => {
  if (originalNavigator) Object.defineProperty(globalThis, "navigator", originalNavigator);
  else Reflect.deleteProperty(globalThis, "navigator");
});

// witness: apps/web/src/zerops/bellDevice.ts | if (held !== null && !subscribed) await held.unsubscribe(); → if (held !== null && subscribed) await held.unsubscribe();
it("CDS-BELL-OWN: A browser's subscription the open account does not keep ends when Mate opens; breaks: whoever signs in on a shared browser is told what the previous person's Mates wait for.", async () => {
  let ended = 0;
  const held = {
    endpoint: "https://web.push.apple.com/another-persons",
    unsubscribe: async () => {
      ended += 1;
      return true;
    },
  };
  const registration = { pushManager: { getSubscription: async () => held } };
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { serviceWorker: { getRegistration: async () => registration } },
  });
  await keepRingingHere({} as HqApi);
  expect(ended).toBe(1);
});
