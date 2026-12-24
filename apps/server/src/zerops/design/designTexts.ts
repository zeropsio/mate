/**
 * The texts of a project's designs at hand: what was written or told of lately, what designs
 * were, and the titles their screens had, so a change on its fast way and a history waits for no
 * git where it need not.
 */
import { designFileKind } from "@t3tools/shared/design/format";
import { screenNames } from "@t3tools/shared/design/naming";
import { screenTitle } from "@t3tools/shared/design/tree";
import * as Effect from "effect/Effect";

import { contentId } from "./designFiles.ts";
import type { DesignGit } from "./designGit.ts";
import type { DesignFiles } from "./designMerge.ts";

const decoder = new TextDecoder();
const encoder = new TextEncoder();
/** How much text is kept at hand for changes on their fast way: some hundred screens. */
const RECENT_CHARACTERS = 4_000_000;
/** How much of what designs were is kept at hand, so a state looked at again is there at once. */
const PAST_BYTES = 8_000_000;
/** The titles screens ever had, by contents: a history names its screens from them. */
const TITLES_HELD = 10_000;

/** The latest of what was kept, by name, up to `limit` in all. */
const heldUpTo = <A extends { readonly length: number }>(limit: number) => {
  const held = new Map<string, A>();
  let size = 0;
  return {
    get: (id: string) => held.get(id),
    keep: (id: string, value: A) => {
      if (held.delete(id)) size -= value.length;
      held.set(id, value);
      size += value.length;
      for (const [oldest, { length }] of held) {
        if (size <= limit) break;
        held.delete(oldest);
        size -= length;
      }
    },
  };
};

/** A state's screens, by their contents. */
export const screensOf = (files: DesignFiles): ReadonlyArray<string> =>
  [...files].flatMap(([file, id]) => (designFileKind(file) === "screen" ? [id] : []));

export const makeDesignTexts = (git: DesignGit) => {
  /**
   * Texts written here or told of lately, by the name git gives them, the latest last: a change on
   * its fast way waits for no git.
   */
  const recent = heldUpTo<string>(RECENT_CHARACTERS);
  const remember = (text: string): string => {
    const id = contentId(encoder.encode(text));
    recent.keep(id, text);
    return id;
  };
  /** Texts of the designs as they were, by contents, which never change. */
  const pastTexts = heldUpTo<Uint8Array>(PAST_BYTES);
  /**
   * Contents of the designs as they were, read in one call where not at hand (a text written or
   * told lately is); the first stay longest.
   */
  const pastContents = (ids: ReadonlyArray<string>) =>
    Effect.gen(function* () {
      const held = new Map(
        ids.flatMap((id) => {
          const text = recent.get(id);
          const bytes = text === undefined ? pastTexts.get(id) : encoder.encode(text);
          return bytes === undefined ? [] : [[id, bytes] as const];
        }),
      );
      const read = yield* git.allContents(ids.filter((id) => !held.has(id)));
      for (const [id, bytes] of [...read].toReversed()) {
        held.set(id, bytes);
        pastTexts.keep(id, bytes);
      }
      return held as ReadonlyMap<string, Uint8Array>;
    });
  const titles = new Map<string, string>();
  /** Learns the titles of screens by their contents, in one call for those not known. */
  const learnTitles = (ids: Iterable<string>) =>
    Effect.gen(function* () {
      const unread = [...new Set(ids)].filter((id) => !titles.has(id));
      for (const [id, bytes] of yield* pastContents(unread))
        titles.set(id, screenTitle(decoder.decode(bytes)));
      for (const oldest of titles.keys()) {
        if (titles.size <= TITLES_HELD) break;
        titles.delete(oldest);
      }
    });
  /** What the screens of a state were called then, by file: each by what told it from the others. */
  const namedThen = (files: DesignFiles) =>
    screenNames(
      [...files].flatMap(([file, id]) =>
        designFileKind(file) === "screen" ? [{ file, title: titles.get(id) ?? "" }] : [],
      ),
    );
  const bytesOf = (id: string) =>
    Effect.suspend(() => {
      const text = recent.get(id);
      const bytes = text === undefined ? pastTexts.get(id) : encoder.encode(text);
      return bytes === undefined ? git.contents(id) : Effect.succeed(bytes);
    });
  /** Text of a content the repository or the folder holds. */
  const textOf = (id: string) => Effect.map(bytesOf(id), (bytes) => decoder.decode(bytes));
  return {
    remember,
    /** Whether a text is at hand from what was written or told lately. */
    atHand: (id: string) => recent.get(id) !== undefined,
    pastContents,
    learnTitles,
    namedThen,
    bytesOf,
    textOf,
  };
};
export type DesignTexts = ReturnType<typeof makeDesignTexts>;
