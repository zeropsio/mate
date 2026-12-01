import { expect, it } from "vite-plus/test";

import { runVersionSite } from "./addressRunning.ts";
import { runVersionLiterals as L } from "./standingLiterals.ts";

// witness: packages/client-runtime/src/zerops/addressRunning.ts | if (run.state === "running") { → if (run.state === "running" || run.state === "starting") {
it("ZV435: Starting, failed and stopped version runs offer no address even if the run has allocated a host.", () => {
  for (const state of ["starting", "failed", "stopped"] as const) {
    expect(runVersionSite({ ...L.running, state }, L.version).addresses).toEqual([]);
  }
});

// witness: packages/client-runtime/src/zerops/addressRunning.ts | if (!isBrowsableUrl(url)) continue; → if (URL.parse(url) === null) continue;
it("ZV436: A running version offers each public web host once and keeps its published address.", () => {
  const web = L.running.parts[0]!;
  const app = { ...web, address: "https://colours.sprig.example/store" };
  const api = { ...web, alias: "dev-3", address: "https://api.sprig.example" };
  const site = runVersionSite({
    ...L.running,
    parts: [
      { ...web, address: "" },
      { ...web, address: "ftp://files.sprig.example" },
      { ...web, address: "https://user@private.sprig.example" },
      app,
      web,
      api,
    ],
  });
  expect(site.addresses.map(({ host, url, part, answers }) => [host, url, part, answers])).toEqual([
    ["colours.sprig.example", app.address, app.alias, "serves"],
    ["api.sprig.example", api.address, api.alias, "serves"],
  ]);
});
