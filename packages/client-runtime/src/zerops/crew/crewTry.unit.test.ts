import { expect, it } from "vite-plus/test";

import { crewTryFailedWords, crewTryPress, type CrewTry } from "./crewTry.ts";
import { crewAppFailedWords, crewShowFailedWords } from "./phrases.ts";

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

// witness: packages/client-runtime/src/zerops/crew/crewTry.ts |   if (tries.where === "dev") return crewShowFailedWords(crewmate); →   if (tries.where === "dev") return null;
it("CA-TRYFAILED: Try it's wait settles with why its start did not serve the work: on dev, why its copy did not start there; on its own crew port, why its app did not start; breaks: a copy that failed to start on dev leaves Try it waiting ten minutes with no word", () => {
  const showFailure = { host: "appdev", reason: "port 3000 is busy" };
  const builder = {
    displayName: "Backend",
    app: { state: "stopped", port: 3001, url: null, failure: "exit 1" },
    showFailure,
  } as const;
  const dev: CrewTry = { where: "dev", state: { kind: "show" } };
  const own: CrewTry = { where: "own", state: { kind: "stopped" } };
  expect([
    crewTryFailedWords(dev, builder),
    crewTryFailedWords(own, builder),
    crewTryFailedWords(dev, { displayName: builder.displayName, app: builder.app }),
  ]).toEqual([crewShowFailedWords(builder), crewAppFailedWords("Backend", "exit 1"), null]);
});
