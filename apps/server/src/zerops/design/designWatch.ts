// @effect-diagnostics nodeBuiltinImport:off
/** Folder watches for the designs: one per folder, told apart by the folder that changed. */
import * as NodeFS from "node:fs";

/** Closes watches it no longer wants and arms the new ones; each change names its folder. */
export const makeWatches = (changed: (folder: string) => void) => {
  const open = new Map<string, NodeFS.FSWatcher>();
  return {
    /** Watches exactly these folders; whether one of them was not watched before. */
    set: (folders: ReadonlyArray<string>): boolean => {
      const wanted = new Set(folders);
      let armed = false;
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
          armed = true;
        } catch {
          // Gone between its read and its watch: the next read says so.
        }
      }
      return armed;
    },
    close: () => {
      for (const watcher of open.values()) watcher.close();
      open.clear();
    },
  };
};
