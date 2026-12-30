import { expect, it } from "vite-plus/test";

import { notLiveLine } from "./vault.logic";

const item = (hostname: string) =>
  ({ kind: "restart", serviceId: `s-${hostname}`, hostname, keys: ["K"] }) as const;
const asking = { owner: "hq", id: "r", verb: "stack.restart", state: "asking" } as const;

// witness: apps/web/src/components/zerops/vault/vault.logic.ts | !isUnderway(underway[item.serviceId]) → true
it("VLT-NOTLIVEORDERED: The Vault's line asks for no restart already on its way; breaks: the person is told to restart a service that restarts", () => {
  const fix = (mateName: string | null, underway: Parameters<typeof notLiveLine>[2]) =>
    notLiveLine([item("app"), item("api")], mateName, underway)?.fix;
  expect(fix(null, {})).toBe("Restart app and api");
  expect(fix(null, { "s-app": asking })).toBe("Restart api");
  expect(fix(null, { "s-app": asking, "s-api": asking })).toBe("Restarting app and api…");
  expect(fix("Eve", { "s-app": asking, "s-api": asking })).toBe("Restarting app and api…");
  expect(fix("Eve", {})).toBe("Eve restarts app and api with your next message");
});

// witness: apps/web/src/components/zerops/vault/vault.logic.ts | opens: named[0], → opens: restarts[0],
it("VLT-NOTLIVEOPENS: A press on the Vault's line opens a value of the service the line names; breaks: a line about one service opens the value of another that restarts already", () => {
  const opens = (underway: Parameters<typeof notLiveLine>[2]) =>
    notLiveLine([item("app"), item("api")], null, underway)?.opens;
  expect(opens({})).toEqual(item("app"));
  expect(opens({ "s-app": asking })).toEqual(item("api"));
});
