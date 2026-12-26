/**
 * One design of a Mate (`design/<name>` of a working copy), as its stream and our own writes say
 * it: one fact per Mate and folder, its files folded from the snapshot and each change after it.
 */
import type {
  DesignAside,
  DesignAsset,
  DesignBy,
  DesignClash,
  DesignRemoval,
} from "@t3tools/contracts";
import type { DesignText } from "@t3tools/shared/design/model";
import { scopeOf, type FamilySpec } from "./spec.ts";

/** What one saved change could keep of one person only, and what brings the other's back. */
export interface DesignClashes {
  readonly seq: number;
  readonly list: ReadonlyArray<DesignClash>;
  readonly asides: ReadonlyArray<DesignAside>;
}

/**
 * Where a Mate stands in the order of steps: its seat, and the highest counter it has seen.
 * `look`: the design stands in a copy, only looked at (`DesignSnapshot.look`).
 */
export interface DesignOrder {
  readonly seat: string;
  readonly clock: number;
  readonly look?: true;
}

/** What is known of a design that is gone. */
export interface DesignGone {
  /** What it was called while this account held it; null where it never did, or it had no name. */
  readonly called: string | null;
  /** Who deleted it; empty where no hand is known. */
  readonly by: ReadonlyArray<DesignBy>;
  /** The state that brings it back whole; null where nothing does. */
  readonly back: string | null;
}

export type MateDesignValue =
  | {
      readonly kind: "files";
      /** In the order the snapshot named them, a later file after them. */
      readonly files: ReadonlyMap<string, DesignText>;
      readonly assets: ReadonlyMap<string, DesignAsset>;
      /** Files the Mate left out for their size. */
      readonly skipped: ReadonlyArray<string>;
      /**
       * What two people changed at once, each their own way, as the server last told it: a moment,
       * numbered so a reader says each once; nothing before the first.
       */
      readonly clashes?: DesignClashes;
      /**
       * Whose hand took each file away, by file, as the change that took it said
       * (`DesignEvent.changed.removedBy`): until it stands again or a snapshot comes.
       */
      readonly removedBy?: ReadonlyMap<string, Omit<DesignRemoval, "file">>;
      /**
       * The Mate's seat and the highest counter of a step it has seen of the design, as it last
       * said them (`DesignSnapshot`).
       */
      readonly order: DesignOrder;
      /**
       * By file (and picture), the number of the Mate's state it was last taken from, a removal's
       * too (`DesignSnapshot.version`): an older answer or change never replaces it.
       */
      readonly versions: ReadonlyMap<string, number>;
      /** The number of the snapshot it began from: a file it did not hold is gone as of it. */
      readonly floor: number;
    }
  /** The folder is not there: deleted, or its working copy is on a branch without it. */
  | ({ readonly kind: "gone" } & DesignGone);

declare module "../model.ts" {
  interface FamilyValues {
    readonly mateDesign: MateDesignValue;
  }
}

export const mateDesignFamily: FamilySpec<"mateDesign"> = {
  family: "mateDesign",
  authority: "mate",
  scope: {
    source: "mate",
    suffix: "design",
    leaving: "removed",
    demand: "detail",
    mode: "realtime",
  },
};

const encode = (parts: ReadonlyArray<string>) => encodeURIComponent(JSON.stringify(parts));

export interface MateDesignKey {
  readonly environmentId: string;
  /** The design's folder, relative to the Mate's workspace: `app/design/checkout`. */
  readonly path: string;
}

export const mateDesignId = (key: MateDesignKey): string => encode([key.environmentId, key.path]);
/** One link and one scope per design the account holds. */
export const mateDesignLink = (key: MateDesignKey) => `mate:design-${mateDesignId(key)}` as const;
export const mateDesignScope = (key: MateDesignKey) =>
  scopeOf(mateDesignFamily, `design-${mateDesignId(key)}`);
