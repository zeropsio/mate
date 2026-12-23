/**
 * Who is writing a design's files now: a conversation of its Mate, the Mate's own or a crewmate's,
 * whose run has a call open that changes a file under the design's folder. Read from what the
 * account already holds (the Mate's conversation rows, the items of runs it follows, HQ's crew
 * digest), never asked of the Mate: a conversation the account does not follow shows no hand.
 */
import { recordedMateFace } from "../../zerops/mateTints.ts";
import { extractChangedFiles } from "../../work-log/activityNormalization.ts";
import { engineFactId, engineRowsKey } from "../families/mateEngine.ts";
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";
import { hqMateIdentities } from "./hqMateIdentity.ts";
import { hqMateOverview } from "./hqMates.ts";

/** Someone working on a screen now, in the shape the canvas draws (`DesignHand`). */
export interface MateDesignHand {
  /** One per open call and file. */
  readonly id: string;
  readonly name: string;
  /** The tint its face wears, as `MateFace` takes it. */
  readonly face: string;
  /** The file under the design's folder: `home.html`, `parts/button.html`. */
  readonly screen: string;
}

export interface MateDesignHandsKey {
  readonly environmentId: string;
  /** The design's folder, relative to the Mate's workspace. */
  readonly path: string;
  /** The Mate's workspace (its server's `cwd`): what an absolute path in a call is read against. */
  readonly root: string | null;
  /** The Mate's project and organization, for its face and its crewmates'; null while unplaced. */
  readonly orgId: string | null;
  readonly projectId: string | null;
}

/**
 * The file of the design a call's path names, or `null` for a path outside it. An absolute path
 * is read against the workspace; a relative one is the workspace's already.
 */
export function designScreenOf(changed: string, path: string, root: string | null): string | null {
  let inWorkspace: string;
  if (changed.startsWith("/")) {
    const base = root?.replace(/\/+$/u, "") ?? null;
    if (base === null || !changed.startsWith(`${base}/`)) return null;
    inWorkspace = changed.slice(base.length + 1);
  } else inWorkspace = changed.replace(/^\.\//u, "");
  const folder = `${path.replace(/\/+$/u, "")}/`;
  if (!inWorkspace.startsWith(folder)) return null;
  const screen = inWorkspace.slice(folder.length);
  return screen.length === 0 || screen.split("/").includes("..") ? null : screen;
}

const NO_HANDS: ReadonlyArray<MateDesignHand> = [];

export const mateDesignHands: Projection<MateDesignHandsKey, ReadonlyArray<MateDesignHand>> = {
  name: "mateDesignHands",
  keyOf: (key) => JSON.stringify(key),
  equals: sameValue,
  derive: (read, { environmentId, path, root, orgId, projectId }) => {
    const mate =
      orgId === null || projectId === null
        ? undefined
        : read.derived(hqMateIdentities, orgId)[projectId];
    const overview =
      orgId === null || projectId === null
        ? null
        : read.derived(hqMateOverview, { orgId, projectId });
    const crewmates = overview?.crew?.status === "applied" ? overview.crew.crewmates : [];
    const mateFace = mate?.tint ?? recordedMateFace(undefined).tint;
    const hands: Array<MateDesignHand> = [];
    for (const rowId of read.index("engineRowsOf", engineRowsKey(environmentId))) {
      const row = read.fact("mateEngineRow", rowId);
      if (row.kind !== "known" || row.value.activeRunId === null) continue;
      const profile = row.value.agent?.profile;
      const crewmate =
        profile?.kind === "crewmate"
          ? (crewmates.find((one) => one.handle === profile.id) ?? null)
          : null;
      const name =
        profile?.kind === "crewmate"
          ? (crewmate?.displayName ?? profile.name)
          : (mate?.name ?? "Your Mate");
      const face = crewmate?.tint ?? mateFace;
      const run = engineFactId(environmentId, row.value.activeRunId);
      for (const itemId of read.index("engineItemsOfRun", run)) {
        const item = read.fact("mateEngineItem", itemId);
        if (item.kind !== "known" || item.value.kind !== "call" || item.value.state !== "running")
          continue;
        for (const changed of extractChangedFiles({ data: item.value.shows ?? null })) {
          const screen = designScreenOf(changed, path, root);
          if (screen !== null)
            hands.push({ id: `${item.value.id}\u0000${screen}`, name, face, screen });
        }
      }
    }
    return hands.length === 0 ? NO_HANDS : hands;
  },
};
