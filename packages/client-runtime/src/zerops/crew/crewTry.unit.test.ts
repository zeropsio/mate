import { expect, it } from "vite-plus/test";

import { crewTryPress, type CrewTry } from "./crewTry.ts";

// witness: packages/client-runtime/src/zerops/crew/crewTry.ts |       return working ? { kind: "off", why: "working" } : { kind: "show" }; →       return { kind: "show" };
it("CA-TRYOFF: Try it says why it is off wherever a press could open nothing: a running app with no address that answers, dev showing another crewmate's work, or a copy to show on dev while its crewmate's turn runs; a stopped app runs and a copy on its way waits; breaks: Try it is pressed on work that cannot open and only a refusal toast comes back", () => {
  const tries = (where: CrewTry["where"], kind: CrewTry["state"]["kind"]): CrewTry => ({
    where,
    state: { kind },
  });
  expect([
    crewTryPress(tries("own", "running"), false, undefined),
    crewTryPress(tries("dev", "taken"), false, undefined),
    crewTryPress(tries("dev", "show"), true, undefined),
    crewTryPress(tries("dev", "show"), false, undefined),
    crewTryPress(tries("own", "stopped"), false, undefined),
    crewTryPress(tries("dev", "showing"), false, undefined),
  ]).toEqual([
    { kind: "off", why: "no-address" },
    { kind: "off", why: "dev-taken" },
    { kind: "off", why: "working" },
    { kind: "show" },
    { kind: "run" },
    { kind: "wait" },
  ]);
});
