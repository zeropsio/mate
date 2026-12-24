/**
 * A design's steps as ops on element ids (the contract: SAVES-OPS.md in the design canvas's plans,
 * 12-24). An id names an element of a page or component, a token of the theme, or an entry of
 * `design.json`; it is kept beside the text, never written into it. Pure.
 *
 * Types first: the canvas (its edits and its undo stack), the Mate's save and the breaker's driver
 * are written against these.
 */
import type { WordRun } from "./model.ts";

/**
 * `s:<seat>:<clock>:<n>`: the n-th thing a step made, in the order its ops make things.
 * `c:<commit>:<n>`: the n-th element in document order of a file as that commit held it.
 * `body`: a page's or component's body, never deleted. `t:<--name>`: a theme token.
 * `p:<file>`, `x:<file>`, `g:<id>`, `n:<id>`, `d:<key>`: `design.json`'s page entry, a screen's
 * place, a guide, a note, a setting of the design's own.
 */
export type Id = string;

/** The ids of a page's or component's elements, by their place in document order. */
export type IdMap = ReadonlyMap<number, Id>;

/** Where a thing stands among its parent's children: after `after` (null: first). */
export interface Place {
  readonly parent: Id;
  readonly after: Id | null;
}

export type Op =
  /** One property as the inspector writes it; `when`: for one variant of a component only. */
  | {
      readonly op: "style";
      readonly id: Id;
      readonly prop: string;
      readonly to: string | null;
      readonly from: string | null;
      readonly when?: { readonly prop: string; readonly value: string };
    }
  /** One class that is no property of the inspector's: there or not. */
  | {
      readonly op: "class";
      readonly id: Id;
      readonly name: string;
      readonly to: boolean;
      readonly from: boolean;
    }
  /** An attribute other than `class`; null: absent. */
  | {
      readonly op: "attr";
      readonly id: Id;
      readonly name: string;
      readonly to: string | null;
      readonly from: string | null;
    }
  | { readonly op: "text"; readonly id: Id; readonly to: string; readonly from: string }
  | {
      readonly op: "runs";
      readonly id: Id;
      readonly to: ReadonlyArray<WordRun>;
      readonly from: ReadonlyArray<WordRun>;
    }
  /** A piece put in; its root takes `id`, its descendants the step's next ids in document order. */
  | ({ readonly op: "insert"; readonly id: Id; readonly html: string } & Place)
  /** A piece taken away: as it stood, with the ids of all of it, for `restore`. */
  | ({
      readonly op: "delete";
      readonly id: Id;
      readonly was: string;
      readonly ids: ReadonlyArray<Id>;
    } & Place)
  /** A deleted piece back with its own ids; what its author took away inside it since stays out. */
  | ({
      readonly op: "restore";
      readonly id: Id;
      readonly was: string;
      readonly ids: ReadonlyArray<Id>;
    } & Place)
  | ({ readonly op: "move"; readonly id: Id; readonly from: Place } & Place)
  | {
      readonly op: "head";
      readonly to: {
        readonly title?: string;
        readonly width?: number;
        readonly height?: number | null;
      };
      readonly from: {
        readonly title?: string;
        readonly width?: number;
        readonly height?: number | null;
      };
    }
  /** A theme token, or an entry of `design.json` (a JSON value); null: absent. */
  | {
      readonly op: "token";
      readonly id: Id;
      readonly to: string | null;
      readonly from: string | null;
    }
  | { readonly op: "entry"; readonly id: Id; readonly to: unknown; readonly from: unknown }
  | { readonly op: "make"; readonly file: string; readonly text: string }
  | { readonly op: "drop"; readonly file: string; readonly was: string }
  | { readonly op: "rename"; readonly file: string; readonly to: string }
  /** Any other text file, taken whole: the later stands. */
  | {
      readonly op: "whole";
      readonly file: string;
      readonly to: string | null;
      readonly from: string | null;
    };

/** One step: one write of one Mate, its ops on one file, in the order every Mate computes alike. */
export interface OpStep {
  readonly seat: string;
  readonly clock: number;
  readonly file: string;
  readonly ops: ReadonlyArray<Op>;
}

/** A design's files as text, with the ids of each page's and component's elements. */
export interface IdText {
  readonly text: string;
  readonly ids: IdMap;
}
