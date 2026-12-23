// @effect-diagnostics nodeBuiltinImport:off -- the server under test reads the disk itself.
import * as NodeEvents from "node:events";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import type { ViteDevServer } from "vite-plus";
import { expect, it, onTestFinished } from "vite-plus/test";

import { realChangesPlugin } from "../../scripts/realChanges";

// witness: apps/web/scripts/realChanges.ts | if (stampOf(file) === undefined || untouched(file)) return; → if (stampOf(file) !== undefined || untouched(file)) return;
it("WL-REALCHANGE: The dev server hears of a source file only when its content changed, also when a write follows a read at once; breaks: an agent's search reloads the pages, or its edit never shows", () => {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "real-changes-"));
  onTestFinished(() => NodeFS.rmSync(root, { recursive: true }));
  const sources = NodePath.join(root, "src");
  NodeFS.mkdirSync(sources);
  const [read, edited] = ["read.ts", "edited.ts"].map((name) => NodePath.join(sources, name)) as [
    string,
    string,
  ];
  NodeFS.writeFileSync(read, "1");
  NodeFS.writeFileSync(edited, "1");
  const watcher = new NodeEvents.EventEmitter();
  const heard: string[] = [];
  const looks: Array<() => void> = [];
  watcher.on("change", (file: string) => heard.push(file));
  const { configureServer } = realChangesPlugin([], (look) => looks.push(look));
  (configureServer as (server: ViteDevServer) => void)({
    config: { root, configFile: undefined, configFileDependencies: [] },
    watcher,
  } as unknown as ViteDevServer);
  const say = (file: string) => {
    watcher.emit("change", file);
    watcher.emit("all", "change", file);
  };

  say(read);
  say(edited);
  expect(heard).toEqual([]);
  NodeFS.writeFileSync(edited, "22");
  for (const look of looks) look();
  expect(heard).toEqual([edited]);

  NodeFS.writeFileSync(edited, "333");
  say(edited);
  expect(heard).toEqual([edited, edited]);
});
