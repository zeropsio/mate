// @effect-diagnostics nodeBuiltinImport:off
/** Folder watches for the designs: one per folder, told apart by the folder that changed. */
import * as NodeFS from "node:fs";

/** Closes watches it no longer wants and arms the new ones; each change names its folder. */
export const makeWatches = (changed: (folder: string) => void) => {
  const open = new Map<string, NodeFS.FSWatcher>();
  return {
    set: (folders: ReadonlyArray<string>) => {
      const wanted = new Set(folders);
      for (const [folder, watcher] of open) {
        if (wanted.has(folder)) continue;
        watcher.close();
        open.delete(folder);
      }
      for (const folder of wanted) {
        if (open.has(folder)) continue;
        try {
          const watcher = NodeFS.watch(folder, () => changed(folder)).on("error", () => {
            watcher.close();
            open.delete(folder);
            changed(folder);
          });
          open.set(folder, watcher);
        } catch {
          // Gone between its read and its watch: the next read says so.
        }
      }
    },
    close: () => {
      for (const watcher of open.values()) watcher.close();
      open.clear();
    },
  };
};
