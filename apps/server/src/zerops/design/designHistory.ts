/**
 * A design's history in sittings, as its newest save holds it, with the files each sitting left:
 * that save never changes, so neither does what it holds.
 */
import type { DesignHistory } from "@t3tools/contracts";
import { changeWords } from "@t3tools/shared/design/changed";
import * as Effect from "effect/Effect";

import { isDesignTextFile } from "./designFiles.ts";
import type { DesignGit } from "./designGit.ts";
import type { DesignFiles } from "./designMerge.ts";
import {
  designBranch,
  lastTouched,
  readSave,
  sittingsOf,
  type SavedChanges,
} from "./designSave.ts";
import { type DesignTexts, screensOf } from "./designTexts.ts";

/** How far back a design's history is read. */
const HISTORY_SAVES = 500;
const decoder = new TextDecoder();

/** Files with what a save changed of them undone (`before`), or done (`after`). */
const withChanges = (
  files: DesignFiles,
  changes: SavedChanges,
  side: "before" | "after",
): DesignFiles => {
  const next = new Map(files);
  for (const { file, [side]: id } of changes)
    if (id === null) next.delete(file);
    else next.set(file, id);
  return next;
};

export const makeDesignHistory = (git: DesignGit, texts: DesignTexts) => {
  const { learnTitles, namedThen, pastContents } = texts;
  /**
   * Each design's history as its newest save holds it, with the files each sitting left: that save
   * never changes, so neither does what it holds.
   */
  const histories = new Map<
    string,
    {
      readonly tip: string;
      readonly history: DesignHistory;
      readonly states: ReadonlyMap<string, DesignFiles>;
      /** What each sitting changed, in words, by its contents before and after. */
      readonly words: ReadonlyMap<string, string | null>;
    }
  >();
  const historyOf = (name: string) =>
    Effect.gen(function* () {
      const tracked = yield* git.tracked;
      const tip = tracked.get(designBranch(name)) ?? tracked.get("main");
      if (tip === undefined) return { sittings: [], last: [] };
      const known = histories.get(name);
      if (known?.tip === tip) return known.history;
      const [line, every, now] = yield* Effect.all(
        [
          git.line(tip, name, HISTORY_SAVES),
          git.everySave(tip, name, HISTORY_SAVES),
          git.filesAt(tip, name),
        ],
        { concurrency: 3 },
      );
      const saves = line.map((save) => ({ ...save, ...readSave(save.message) }));
      const onLine = new Set(line.map(({ sha }) => sha));
      const besides = every
        .filter(({ sha }) => !onLine.has(sha))
        .map((save) => ({ ...save, ...readSave(save.message) }))
        .filter(({ by, changes }) => by.length > 0 && changes.length > 0)
        .map(({ sha: id, at, by, changes }) => ({ id, at, from: at, by, changes, beside: true }));
      const sittings = [
        ...sittingsOf(saves).map((sitting) => ({ ...sitting, beside: false })),
        ...besides,
      ].toSorted((a, b) => Date.parse(b.at) - Date.parse(a.at));

      // The files at each save, from the newest back over what each changed: no call of its own.
      const wanted = new Set(sittings.map(({ id }) => id));
      const states = new Map<string, DesignFiles>();
      let files = now;
      for (const { sha, changes } of line) {
        if (wanted.has(sha)) states.set(sha, files);
        files = withChanges(files, changes, "before");
      }
      /** The design as a sitting left it, and the screens it took away. */
      const seen = ({ id, changes }: (typeof sittings)[number]): DesignFiles => {
        const left = states.get(id) ?? withChanges(now, changes, "after");
        return new Map([
          ...changes.flatMap(({ file, before, after }) =>
            after === null && before !== null ? [[file, before] as const] : [],
          ),
          ...left,
        ]);
      };
      yield* learnTitles(sittings.flatMap((sitting) => screensOf(seen(sitting))));
      /** What a sitting changed, in words, read once: neither side of a change ever changes. */
      const words = new Map<string, string | null>();
      const contentsOf = (changes: SavedChanges, side: "before" | "after") =>
        new Map(
          changes.flatMap(({ file, [side]: id }) => {
            const bytes = id === null ? undefined : texts.get(id);
            return bytes === undefined ? [] : [[file, decoder.decode(bytes)] as const];
          }),
        );
      const keyOf = (changes: SavedChanges) =>
        changes.map(({ file, before, after }) => [file, before, after].join(" ")).join("\n");
      const unread = sittings.filter(({ changes }) => known?.words.has(keyOf(changes)) !== true);
      const texts = yield* pastContents(
        unread.flatMap(({ changes }) =>
          changes.flatMap(({ file, before, after }) =>
            isDesignTextFile(file) ? [before, after].filter((id) => id !== null) : [],
          ),
        ),
      );
      const names = new Map(sittings.map((sitting) => [sitting, namedThen(seen(sitting))]));
      for (const sitting of sittings) {
        const { changes } = sitting;
        const key = keyOf(changes);
        const said = known?.words.get(key);
        // A long history's pages are read one row at a time, never holding up who draws.
        if (said === undefined) yield* Effect.yieldNow;
        words.set(
          key,
          said !== undefined
            ? said
            : changeWords(
                contentsOf(changes, "before"),
                contentsOf(changes, "after"),
                changes.map(({ file }) => file),
                Object.fromEntries(names.get(sitting)!),
              ),
        );
      }
      // The design's first save, where the line read reaches it: one read only so far back holds more.
      const first = sittings.findLast(({ beside }) => !beside);
      const began = line.length < HISTORY_SAVES ? first : undefined;
      const history: DesignHistory = {
        sittings: sittings.map((sitting) => {
          const { changes, beside, ...told } = sitting;
          const called = names.get(sitting)!;
          // The first drew all there is: its screens say it better.
          const what =
            sitting === began && changes.every(({ before }) => before === null)
              ? null
              : words.get(keyOf(changes));
          return {
            ...told,
            ...(what === null || what === undefined ? {} : { what }),
            files: changes.map(({ file }) => file),
            names: Object.fromEntries(
              changes.flatMap(({ file }) => {
                const said = called.get(file);
                return said === undefined ? [] : [[file, said]];
              }),
            ),
            ...(beside ? { beside: true as const } : {}),
          };
        }),
        last: lastTouched(saves),
      };
      histories.set(name, { tip, history, states, words });
      return history;
    });
  return {
    historyOf,
    /** A state the history last read holds, by its save; undefined where it was not read. */
    stateOf: (name: string, id: string) => histories.get(name)?.states.get(id),
  };
};
