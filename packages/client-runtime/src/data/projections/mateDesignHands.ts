/**
 * Who is drawing a design now, one hand per writer: a conversation of its Mate, the Mate's own or a
 * crewmate's, or a subagent either started, whose running turn has written a file of the design
 * (under its folder, or under the same `design/<name>` in another copy of the code, a crewmate's or
 * a lease's). A hand rests on the screen it last wrote while its turn (or subagent) runs, and leaves
 * when it ends. Read from what the account already holds (the Mate's conversation rows, the items
 * of runs it follows, HQ's crew digest), never asked of the Mate: a conversation the account does
 * not follow shows no hand.
 */
import type { Item } from "@t3tools/contracts";
import { MATE_TINT_IDS } from "@t3tools/shared/brand";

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
  /** The Mate itself, a subagent it or a crewmate started, or a crewmate. */
  readonly by: "mate" | "subagent" | "crewmate";
  /** Whose subagent it is: the Mate's or the crewmate's name; null for no subagent. */
  readonly of: string | null;
  /** It writes the design in another copy of the code: what it writes shows once it is brought back. */
  readonly copy: boolean;
  /** A write of it is under way now; else it rests where it last wrote while its turn runs. */
  readonly writing: boolean;
  /** The conversation whose turn it is: stopping that turn stops it, and its subagents with it. */
  readonly conversation: string;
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

/**
 * The file of the design a path names in another copy of the code, by the design's own
 * `design/<name>` folder; null when it names none, or names the design's own folder (`designScreenOf`).
 */
export function designScreenInCopy(changed: string, path: string): string | null {
  const own = /(?:^|\/)(design\/[^/]+)\/*$/u.exec(path)?.[1];
  if (own === undefined) return null;
  const at = changed.lastIndexOf(`/${own}/`);
  const start = at === -1 ? (changed.startsWith(`${own}/`) ? 0 : -1) : at + 1;
  if (start === -1) return null;
  const screen = changed.slice(start + own.length + 1);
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
      const by = profile?.kind === "crewmate" ? "crewmate" : "mate";
      const run = engineFactId(environmentId, row.value.activeRunId);
      const items: Array<Item> = [];
      for (const itemId of read.index("engineItemsOfRun", run)) {
        const item = read.fact("mateEngineItem", itemId);
        if (item.kind === "known") items.push(item.value);
      }
      // A subagent is named by what it was started for, and wears a tint the Mate does not.
      const tints = MATE_TINT_IDS.filter((tint) => tint !== face);
      const subagents = new Map<string, { readonly name: string | null; readonly face: string }>();
      const subagentOf = (helperId: string, title: string | null = null) => {
        const known = subagents.get(helperId);
        if (known !== undefined) return known;
        const made = { name: title, face: tints[subagents.size % tints.length] ?? face };
        subagents.set(helperId, made);
        return made;
      };
      // A subagent that ended is no hand any more, though its turn runs on.
      const ended = new Set<string>();
      for (const item of items) {
        if (item.kind !== "work" || item.workKind !== "helper") continue;
        subagentOf(item.work, item.title);
        if (item.status !== "running" && item.status !== "waiting") ended.add(item.work);
      }
      // Each writer's last write to the design: it rests there while its turn runs.
      const last = new Map<
        string,
        { item: Extract<Item, { kind: "call" }>; screen: string; own: boolean }
      >();
      for (const item of items.toSorted((a, b) => a.seq - b.seq)) {
        if (item.kind !== "call") continue;
        const writer = item.by.kind === "helper" ? item.by.helperId : "";
        if (writer !== "" && ended.has(writer)) continue;
        for (const changed of extractChangedFiles({ data: item.shows ?? null })) {
          const own = designScreenOf(changed, path, root);
          const screen = own ?? designScreenInCopy(changed, path);
          if (screen !== null) last.set(writer, { item, screen, own: own !== null });
        }
      }
      for (const [writer, { item, screen, own }] of last) {
        const helper = writer === "" ? null : subagentOf(writer);
        hands.push({
          id: `${rowId}\u0000${writer}`,
          name: helper === null ? name : (helper.name ?? `${name}'s subagent`),
          face: helper === null ? face : helper.face,
          screen,
          by: helper === null ? by : "subagent",
          of: helper === null ? null : name,
          copy: !own,
          writing: item.state === "running",
          conversation: row.value.conversationId,
        });
      }
    }
    return hands.length === 0 ? NO_HANDS : hands;
  },
};
