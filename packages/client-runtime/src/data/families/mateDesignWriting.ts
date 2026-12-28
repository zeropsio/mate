/**
 * The pages of one design of a Mate that agents' calls are writing now, as far as each has come
 * (`DesignWriting`): a picture of the work under way, never a file of the design, a step or a
 * save. One fact per Mate and folder, beside the design's own (`mateDesign`).
 */
import { scopeOf, type FamilySpec } from "./spec.ts";
import { mateDesignId, type MateDesignKey } from "./mateDesign.ts";

/** One page (or the theme) being written: by which call, its text so far, and how it stands. */
export interface PageBeingWritten {
  readonly call: string;
  readonly text: string;
  /** The call's input has closed it: its text is whole. */
  readonly whole: boolean;
  /** Null while its call runs; `written`: its file comes now; `failed`: it never does. */
  readonly ended: "written" | "failed" | null;
  /** For a page the design does not hold yet, the row its Mate would give it (`DesignWriting.place`). */
  readonly place: { readonly at: number; readonly n: number } | null;
}

/** By file. */
export type MateDesignWritingValue = ReadonlyMap<string, PageBeingWritten>;

declare module "../model.ts" {
  interface FamilyValues {
    readonly mateDesignWriting: MateDesignWritingValue;
  }
}

export const mateDesignWritingFamily: FamilySpec<"mateDesignWriting"> = {
  family: "mateDesignWriting",
  authority: "mate",
  scope: {
    source: "mate",
    suffix: "design-writing",
    leaving: "removed",
    demand: "detail",
    mode: "realtime",
  },
};

export const mateDesignWritingLink = (key: MateDesignKey) =>
  `mate:design-writing-${mateDesignId(key)}` as const;
export const mateDesignWritingScope = (key: MateDesignKey) =>
  scopeOf(mateDesignWritingFamily, `design-writing-${mateDesignId(key)}`);
