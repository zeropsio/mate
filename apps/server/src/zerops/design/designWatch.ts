// @effect-diagnostics nodeBuiltinImport:off
/** Folder watches for the designs: one per folder, told apart by the folder that changed. */
import * as NodeFS from "node:fs";

/**
 * Closes watches it no longer wants and arms the new ones; each change names its folder. A folder
 * whose watch closed by its own error, or could not be armed though the folder is there, is
 * `blind`: nothing tells of its changes, so whoever reads it looks at it themselves.
 */
export const makeWatches = (changed: (folder: string) => void) => {
  const open = new Map<string, NodeFS.FSWatcher>();
  const blind = new Set<string>();
  /** Why a folder could not be watched since last asked (an error's code), said by the reader. */
  const refused = new Set<string>();
  const refusedBy = (error: unknown) => {
    const code = (error as { readonly code?: unknown } | null)?.code;
    if (code !== "ENOENT") refused.add(typeof code === "string" ? code : String(error));
  };
  const arm = (folder: string): boolean => {
    try {
      const watcher = NodeFS.watch(folder, () => changed(folder)).on("error", (error) => {
        refusedBy(error);
        watcher.close();
        open.delete(folder);
        blind.add(folder);
        changed(folder);
      });
      open.set(folder, watcher);
      blind.delete(folder);
      return true;
    } catch (error) {
      // Gone between its read and its watch: the next read says so. Else it is there, unwatched.
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") blind.add(folder);
      refusedBy(error);
      return false;
    }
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
      for (const folder of blind) if (!wanted.has(folder)) blind.delete(folder);
      for (const folder of wanted) if (!open.has(folder) && arm(folder)) armed = true;
      return armed;
    },
    /** Watches these folders too; whether one of them was not watched before. */
    add: (folders: ReadonlyArray<string>): boolean => {
      let armed = false;
      for (const folder of folders) if (!open.has(folder) && arm(folder)) armed = true;
      return armed;
    },
    /** Watches no folder in or under `folder` any more. */
    drop: (folder: string) => {
      for (const [one, watcher] of open)
        if (one === folder || one.startsWith(`${folder}/`)) {
          watcher.close();
          open.delete(one);
        }
      for (const one of blind)
        if (one === folder || one.startsWith(`${folder}/`)) blind.delete(one);
    },
    /** Whether a folder's watch stands. */
    watching: (folder: string): boolean => open.has(folder),
    /** The folders that are there and that no watch tells of. */
    blind: (): ReadonlySet<string> => blind,
    /** The refusals since last asked, each once. */
    refusals: (): ReadonlyArray<string> => {
      const all = [...refused];
      refused.clear();
      return all;
    },
    close: () => {
      for (const watcher of open.values()) watcher.close();
      open.clear();
      blind.clear();
    },
  };
};
