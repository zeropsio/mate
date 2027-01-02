import { expect, it } from "vite-plus/test";

import { appGroups, listedApps, type AppPart } from "./addresses/openApp.logic";

const address = { url: "https://app.example", host: "app.example", groupId: "shop" };
const runs = (key: string, more: Partial<AppPart> = {}): AppPart => ({
  key,
  name: key,
  mark: "running",
  address,
  ...more,
});
const bare = (key: string, mark: AppPart["mark"]): AppPart => ({ key, name: key, mark });
const grouped = (parts: ReadonlyArray<AppPart>) =>
  appGroups(listedApps(parts)).map(({ head, parts: group }) => [
    head,
    ...group.map(({ key }) => key),
  ]);

// witness: apps/web/src/components/zerops/addresses/openApp.logic.ts |         address !== undefined || start !== undefined || mark === "busy" || mark === "failed", →         true,
it("MN-OPENAPP: Open lists by name every app that opens, will once it is up or started, or did not build, a change's changed ones first, a run's own before its Mate's main's, and no part that only runs; breaks: a worker or a database stands in the list with nothing to open", () => {
  expect([
    grouped([runs("web"), bare("worker", "running"), bare("db", "unknown"), runs("api")]),
    grouped([
      bare("web", "failed"),
      bare("docs", "busy"),
      { ...bare("api", "stopped"), start: { appId: "shop", number: 32 } },
    ]),
    grouped([runs("app", { changed: false }), runs("api", { changed: true })]),
    grouped([runs("app", { changed: true }), runs("api", { changed: true })]),
    grouped([runs("api", { main: true }), runs("app")]),
    grouped([bare("worker", "running")]),
  ]).toEqual([
    [[undefined, "api", "web"]],
    [[undefined, "api", "docs", "web"]],
    [
      ["changed", "api"],
      ["beside", "app"],
    ],
    [[undefined, "api", "app"]],
    [
      [undefined, "app"],
      ["main", "api"],
    ],
    [],
  ]);
});
