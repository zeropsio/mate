// @effect-diagnostics nodeBuiltinImport:off -- Vite's dev server runs outside Effect.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import { normalizePath, type Plugin } from "vite-plus";

/** After a change the watcher stays silent about that file for 50 ms and says nothing of it later. */
const WATCHER_SILENT_MS = 60;

/**
 * Keeps a change that left a file as this server last saw it from Vite and the workspace packages' bundle.
 * On a Mate's working copy every read through the mount moves the file's change time (the platform's
 * SFTP server does it on open), and the watcher reports that as a change. For a config file Vite would
 * restart, which can keep over 1 GB; for a module it would send a hot update to every open page, and a
 * page still loading would load again. A file is unchanged while its modification time and size are.
 */
export function realChangesPlugin(
  bundled: ReadonlyArray<string>,
  afterSilence: (look: () => void) => void = (look) => setTimeout(look, WATCHER_SILENT_MS),
): Plugin {
  return {
    name: "t3code:real-changes",
    apply: "serve",
    configureServer(server) {
      const { root, configFile, configFileDependencies } = server.config;
      const stampOf = (file: string) => {
        const stats = NodeFS.statSync(file, { throwIfNoEntry: false });
        return stats === undefined ? undefined : `${stats.mtimeMs}:${stats.size}`;
      };
      const sources = NodePath.join(root, "src");
      const seen = new Map(
        [
          configFile,
          ...configFileDependencies,
          ...bundled,
          ...NodeFS.readdirSync(root).map((name) => NodePath.join(root, name)),
          ...NodeFS.readdirSync(sources, { recursive: true, encoding: "utf8" }).map((name) =>
            NodePath.join(sources, name),
          ),
        ]
          .filter((file) => file !== undefined)
          .map((file) => [normalizePath(file), stampOf(file)] as const),
      );
      const untouched = (file: string) => {
        const stamp = stampOf(file);
        if (seen.has(file) && seen.get(file) === stamp) return true;
        seen.set(file, stamp);
        return false;
      };
      // The watcher says each change twice, as "change" and then as "all": both go or both stay.
      let dropped: string | undefined;
      const emit = server.watcher.emit.bind(server.watcher) as (
        event: string | symbol,
        ...args: Array<unknown>
      ) => boolean;
      // An agent reads a file and writes it at once: the write can fall into the watcher's silence.
      const lookAgain = (path: string, file: string) =>
        afterSilence(() => {
          if (stampOf(file) === undefined || untouched(file)) return;
          emit("change", path);
          emit("all", "change", path);
        });
      server.watcher.emit = (event: string | symbol, ...args: Array<unknown>) => {
        if (event === "change" && typeof args[0] === "string") {
          const file = normalizePath(args[0]);
          dropped = untouched(file) ? file : undefined;
          if (dropped !== undefined) {
            lookAgain(args[0], file);
            return false;
          }
        } else if (event === "all" && args[0] === "change" && typeof args[1] === "string") {
          const twin = dropped === normalizePath(args[1]);
          dropped = undefined;
          if (twin) return false;
        }
        return emit(event, ...args);
      };
    },
  };
}
