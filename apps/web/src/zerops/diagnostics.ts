/**
 * The web app's handle on the diagnostics ring (`zerops/diagnostics.ts`).
 *
 * Opt-in per browser: with `localStorage["mate:diagnostics"] === "1"` at boot
 * the recorder starts and `globalThis.__mateDiagnostics` offers
 * `snapshot()` and `clear()` to whoever is measuring — a console, a driver.
 * Without the flag nothing is exposed and nothing is recorded.
 */
import { mateDiagnostics } from "@t3tools/client-runtime/zerops/diagnostics";
import * as Schema from "effect/Schema";

import { storedValue } from "../lib/storedState";

const diagnosticsPreference = storedValue.browserText(
  "mate:diagnostics",
  Schema.Literal("1"),
  null,
);

export function installMateDiagnostics(): void {
  if (diagnosticsPreference.read() === null) return;
  mateDiagnostics.enable();
  Object.defineProperty(globalThis, "__mateDiagnostics", {
    value: Object.freeze({
      snapshot: mateDiagnostics.snapshot,
      clear: mateDiagnostics.clear,
    }),
    enumerable: false,
    configurable: true,
  });
}
