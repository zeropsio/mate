import { expect, it } from "vite-plus/test";

import { appGroups, frontApp, type AppPart } from "./addresses/openApp.logic";

const address = { url: "https://app.example", host: "app.example", groupId: "shop" };
const runs = (key: string, more: Partial<AppPart> = {}): AppPart => ({
  key,
  name: key,
  mark: "running",
  address,
  ...more,
});
const worker: AppPart = { key: "worker", name: "worker", mark: "unknown" };
const listed = (parts: ReadonlyArray<AppPart>) =>
  appGroups(parts).map(({ head, parts: group }) => [head, ...group.map(({ key }) => key)]);

// witness: apps/web/src/components/zerops/addresses/openApp.logic.ts |       part.mark === "failed", →       false,
it("MN-OPENAPP: Open opens the front door, held there while it builds or did not build, and passes over a part with nothing to open; its list holds every part, a change's changed ones first, a run's own before its Mate's main's; breaks: a front door that failed hands Open to another app, which opens in its place", () => {
  const front = (...parts: ReadonlyArray<AppPart>) => frontApp(parts)?.key;
  expect([
    front(runs("app"), runs("api")),
    front(worker, runs("app")),
    front({ key: "app", name: "app", mark: "busy" }, runs("api")),
    front({ key: "app", name: "app", mark: "failed" }, runs("api")),
    front(),
  ]).toEqual(["app", "app", "app", "app", undefined]);
  expect([
    listed([runs("app"), worker]),
    listed([runs("app", { changed: false }), runs("api", { changed: true })]),
    listed([runs("app", { changed: true }), runs("api", { changed: true })]),
    listed([runs("app"), runs("api", { main: true })]),
  ]).toEqual([
    [[undefined, "app", "worker"]],
    [
      ["changed", "api"],
      ["beside", "app"],
    ],
    [[undefined, "app", "api"]],
    [
      [undefined, "app"],
      ["main", "api"],
    ],
  ]);
});
