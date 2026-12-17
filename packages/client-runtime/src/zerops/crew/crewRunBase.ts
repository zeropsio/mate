/**
 * The code a crew's run builds on, the one rule both of a Mate's crew asks follow: the crew ask,
 * whose Create crew or Use crew starts its first run, and the crew run. A fence names an open Draft
 * (`{"number":3}`), says `"main"`, or says nothing; saying nothing builds in the conversation's own
 * Draft — the newest of the Mate's open Drafts its runs left — so work the conversation already
 * holds in a Draft goes on there where the Mate forgot to name it. Each card's line says the answer
 * (`crewDraftLine`), and its press starts the run on it.
 *
 * Pure: no I/O.
 */
import { CrewRunDraftKey } from "@t3tools/contracts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type { MateOpenDraft } from "../projectFlow.ts";

/** What a fence says its run builds on: a Draft it names, main, or nothing. */
export type CrewFenceBase = CrewRunDraftKey | "main" | undefined;

const decodeDraftKey = Schema.decodeUnknownOption(CrewRunDraftKey);

/** A fence's `draft`; `null` for words that name none, so its card never starts from main. */
export const crewFenceBaseOf = (value: unknown): CrewFenceBase | null =>
  value === undefined
    ? undefined
    : value === "main"
      ? "main"
      : Option.getOrNull(decodeDraftKey(value));

/**
 * The Draft a card's run works in, `undefined` for main: the one its fence names; main where it says
 * main; else the conversation's own. `chosen`: the card chose it, and the person may build on main
 * instead.
 */
export function crewRunBase(
  named: CrewFenceBase,
  /** The Mate's open Drafts; `null` while HQ has not said them. */
  open: ReadonlyArray<MateOpenDraft> | null,
  /**
   * The changes the conversation's runs left, by number, oldest first (`changesLeftIn`): setup
   * changes among them, which `open` never lists.
   */
  left: ReadonlySet<number>,
): { readonly draft: CrewRunDraftKey | undefined; readonly chosen: boolean } {
  if (named === "main") return { draft: undefined, chosen: false };
  if (named !== undefined) return { draft: named, chosen: false };
  const own = [...left].findLast((number) => open?.some((draft) => draft.number === number));
  return own === undefined
    ? { draft: undefined, chosen: false }
    : { draft: { number: own }, chosen: true };
}
