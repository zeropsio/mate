// The editor's worker: what works over a place on the CPU (healing), off the page's thread.
import { heal, type HealInput } from "./photoHeal.logic.ts";

self.addEventListener(
  "message",
  (e: MessageEvent<{ readonly id: number; readonly heal: HealInput }>) => {
    const out = heal(e.data.heal);
    (self as unknown as Worker).postMessage({ id: e.data.id, ...out }, [out.pixels.buffer]);
  },
);
