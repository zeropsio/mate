/** One design's files as the account holds them, and where its stream stands. */
import type { DesignAsset, DesignRemoval } from "@t3tools/contracts";
import type { DesignText } from "@t3tools/shared/design/model";
import {
  mateDesignId,
  mateDesignScope,
  type DesignClashes,
  type DesignGone,
  type DesignOrder,
  type MateDesignKey,
} from "../families/mateDesign.ts";
import { liveOrHeld } from "../streamMachine.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { mateFeed } from "./mateFeeds.ts";

export interface MateDesignRead {
  /**
   * `reading`: nothing read yet, whether or not the link is up (a design never read is never an
   * empty one); `live`: the files stand as the Mate has them; `away`: the link is down, the files
   * last read stand; `gone`: the folder is not there; `refused`: the Mate will not
   * show it, or this reader may not see it.
   */
  /**
   * `behind`: what the Mate sends of the design cannot be read here, again and again: a Mate of
   * an older version, which reads it once it updates.
   */
  readonly state: "reading" | "live" | "away" | "gone" | "refused" | "behind";
  readonly files: ReadonlyMap<string, DesignText>;
  readonly assets: ReadonlyMap<string, DesignAsset>;
  /** What two people changed at once, as the server last told it (`MateDesignValue.clashes`). */
  readonly clashes: DesignClashes | null;
  /** Whose hand took each file away (`MateDesignValue.removedBy`); empty where none is known. */
  readonly removedBy: ReadonlyMap<string, Omit<DesignRemoval, "file">>;
  /** While `gone`: who deleted it and what brings it back. */
  readonly gone: DesignGone | null;
  /** The Mate's seat and the highest counter it has seen; null before the design is read. */
  readonly order: DesignOrder | null;
  /** By file, the Mate's state it was last taken in (`MateDesignValue.versions`). */
  readonly versions: ReadonlyMap<string, number>;
}

const NO_FILES: ReadonlyMap<string, DesignText> = new Map();
const NO_ASSETS: ReadonlyMap<string, DesignAsset> = new Map();
const NO_REMOVALS: ReadonlyMap<string, Omit<DesignRemoval, "file">> = new Map();
const NO_VERSIONS: ReadonlyMap<string, number> = new Map();
const nothing = (
  state: MateDesignRead["state"],
  gone: DesignGone | null = null,
): MateDesignRead => ({
  state,
  files: NO_FILES,
  assets: NO_ASSETS,
  clashes: null,
  removedBy: NO_REMOVALS,
  gone,
  order: null,
  versions: NO_VERSIONS,
});

/** The Mate lists the design as one an agent's call is making now, nothing in it yet (`writing`). */
const beingMade = (read: ProjectionReads, key: MateDesignKey): boolean => {
  const listed = read.derived(mateFeed("mateDesigns"), {
    family: "mateDesigns",
    environmentId: key.environmentId,
    input: {},
  });
  return (
    listed.state === "known" &&
    listed.value.designs.some(
      (design) =>
        design.path === key.path && design.screens === 0 && (design.writing?.length ?? 0) > 0,
    )
  );
};

/** Its maps are the fact's own, so a screen whose file did not change keeps its entry object. */
export const mateDesign: Projection<MateDesignKey, MateDesignRead> = {
  name: "mateDesign",
  keyOf: mateDesignId,
  equals: (left, right) =>
    left.state === right.state &&
    left.files === right.files &&
    left.assets === right.assets &&
    left.clashes === right.clashes &&
    left.removedBy === right.removedBy &&
    left.gone === right.gone &&
    left.order === right.order &&
    left.versions === right.versions,
  derive: (read, key) => {
    const stream = read.stream(mateDesignScope(key));
    const fact = read.fact("mateDesign", mateDesignId(key));
    if (stream.phase === "refused" || fact.kind === "withheld") return nothing("refused");
    // One an agent's call is making, whose folder is not there yet, stands empty while it is read,
    // its Mate's order still unknown, so nobody draws on it before its folder comes.
    if (fact.kind !== "known")
      return stream.fault?.defect === true
        ? nothing("behind")
        : beingMade(read, key)
          ? nothing("live")
          : nothing("reading");
    if (fact.value.kind === "gone")
      return beingMade(read, key) ? nothing("live") : nothing("gone", fact.value);
    return {
      state: liveOrHeld(stream) ? "live" : "away",
      files: fact.value.files,
      assets: fact.value.assets,
      clashes: fact.value.clashes ?? null,
      removedBy: fact.value.removedBy ?? NO_REMOVALS,
      gone: null,
      order: fact.value.order,
      versions: fact.value.versions,
    };
  },
};
