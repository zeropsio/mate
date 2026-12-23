/**
 * The files of the Mate's workspace the conversation's last turn wrote, once it ended: what a
 * design beside it reads again of the app (its linked components' files, its theme's stylesheet),
 * so a line that said "Changed here" settles when the Mate built it. Nothing while a turn runs.
 */
import type { DesignAppWrites } from "@t3tools/shared/design/model";

import { extractChangedFiles } from "../../work-log/activityNormalization.ts";
import { engineFactId, engineRowsKey } from "../families/mateEngine.ts";
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";

export interface DesignAppWritesKey {
  readonly environmentId: string;
  readonly conversationId: string;
  /** The Mate's workspace (its server's `cwd`): what an absolute path in a call is read against. */
  readonly root: string | null;
}

/** A path a call named, as the workspace names it; an absolute one outside it stays absolute. */
const inWorkspace = (changed: string, root: string | null): string => {
  const base = root?.replace(/\/+$/u, "") ?? null;
  if (changed.startsWith("/"))
    return base !== null && changed.startsWith(`${base}/`)
      ? changed.slice(base.length + 1)
      : changed;
  return changed.replace(/^\.\//u, "");
};

export const designAppWrites: Projection<DesignAppWritesKey, DesignAppWrites | null> = {
  name: "designAppWrites",
  keyOf: (key) => JSON.stringify(key),
  equals: sameValue,
  derive: (read, { environmentId, conversationId, root }) => {
    for (const rowId of read.index("engineRowsOf", engineRowsKey(environmentId))) {
      const row = read.fact("mateEngineRow", rowId);
      if (row.kind !== "known" || row.value.conversationId !== conversationId) continue;
      const latest = row.value.latestRun;
      if (row.value.activeRunId !== null || latest === null || latest.end === null) return null;
      const files: Array<string> = [];
      for (const itemId of read.index("engineItemsOfRun", engineFactId(environmentId, latest.id))) {
        const item = read.fact("mateEngineItem", itemId);
        if (item.kind !== "known" || item.value.kind !== "call" || item.value.state === "failed")
          continue;
        for (const changed of extractChangedFiles({ data: item.value.shows ?? null })) {
          const file = inWorkspace(changed, root);
          if (!files.includes(file)) files.push(file);
        }
      }
      return files.length === 0 ? null : { run: latest.id, files };
    }
    return null;
  },
};
