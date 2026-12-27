// @effect-diagnostics nodeBuiltinImport:off
/** Folder watches for the designs: one per folder, told apart by the folder that changed. */
import * as NodeFS from "node:fs";

/** Closes watches it no longer wants and arms the new ones; each change names its folder. */
export const makeWatches = (changed: (folder: string) => void) => {
  const open = new Map<string, NodeFS.FSWatcher>();
  /** Why a folder could not be watched since last asked (an error's code): its writes wait for a pass. */
  const refused = new Set<string>();
  const refusedBy = (error: unknown) => {
    const code = (error as { readonly code?: unknown } | null)?.code;
    if (code !== "ENOENT") refused.add(typeof code === "string" ? code : String(error));
  };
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
          const watcher = NodeFS.watch(folder, () => changed(folder)).on("error", (error) => {
            refusedBy(error);
            watcher.close();
            open.delete(folder);
            changed(folder);
          });
          open.set(folder, watcher);
          armed = true;
        } catch (error) {
          // Gone between its read and its watch: the next read says so. Any other refusal is told.
          refusedBy(error);
        }
      }
      return armed;
    },
    /** The refusals since last asked, each once. */
    refusals: (): ReadonlyArray<string> => {
      const all = [...refused];
      refused.clear();
      return all;
    },
    close: () => {
      for (const watcher of open.values()) watcher.close();
      open.clear();
    },
  };
};
