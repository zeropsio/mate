import { expect, it } from "vite-plus/test";
import { allowWords } from "./macAccess.ts";

// witness: packages/shared/src/macAccess.ts | (list) => list !== ADDED_BY_HAND → (list) => list !== ""
it("SH-MACACCESS: Where macOS lists the connector by itself the person turns it on, and since 27.3 they add it with + and choose its apps; breaks: a person on 27.3 looks for a switch their Mac does not have.", () => {
  const screen = "Screen & System Audio Recording";
  expect(allowWords("Connector", ["Accessibility", screen])).toBe(
    `turn on Connector under "Accessibility" and "${screen}".`,
  );
  expect(allowWords("Connector", ["System & App Protection Override", screen])).toBe(
    `press + under "System & App Protection Override", choose Connector and add the apps it may use. Then turn it on under "${screen}".`,
  );
});
