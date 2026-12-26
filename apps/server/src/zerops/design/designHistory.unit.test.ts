import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import type { DesignGit } from "./designGit.ts";
import { makeDesignHistory } from "./designHistory.ts";
import type { DesignTexts } from "./designTexts.ts";

const page = (title: string, words: string) =>
  `<!doctype html><title>${title}</title><body><h1>${words}</h1></body>\n`;

// witness: apps/server/src/zerops/design/designHistory.ts | const began = line.length < HISTORY_SAVES ? first : undefined; → const began = first;
it.effect(
  "DG-FIRST-SAVE: Only the first save a design has reads as the one that drew it all; the oldest of a history read only so far back says what it changed; breaks: a design with more saves than are read tells its oldest row 'Drawn', as if the design began there",
  () =>
    Effect.gen(function* () {
      // Juno drew Home, then for weeks changed its words; early on she added Cart.
      const texts = new Map<string, string>();
      const id = (text: string) => {
        const key = `c${String(texts.size)}`;
        texts.set(key, text);
        return key;
      };
      type Save = {
        sha: string;
        at: string;
        message: string;
        changes: Array<{ file: string; before: string | null; after: string | null }>;
      };
      const saves: Save[] = [];
      let home = id(page("Home", "Hello 0"));
      // An hour apart: each save a sitting of its own.
      const at = (n: number) =>
        `2026-01-${String(1 + Math.floor(n / 24)).padStart(2, "0")}T${String(n % 24).padStart(2, "0")}:00:00.000Z`;
      const save = (n: number, changes: Save["changes"]) =>
        saves.unshift({
          sha: n.toString(16).padStart(40, "0"),
          at: at(n),
          message: "Fernwood: Home\n\nDesign-By: person juno Juno",
          changes,
        });
      save(0, [{ file: "home.html", before: null, after: home }]);
      // The oldest save the history reads adds Cart: every file it touches is new.
      save(1, [{ file: "cart.html", before: null, after: id(page("Cart", "Your cart")) }]);
      // The history reads a design's newest 500 saves: here there are 501.
      for (let n = 2; n <= 500; n++) {
        const next = id(page("Home", `Hello ${String(n)}`));
        save(n, [{ file: "home.html", before: home, after: next }]);
        home = next;
      }
      const bytes = (ids: ReadonlyArray<string>) =>
        new Map(
          ids.flatMap((key) => {
            const text = texts.get(key);
            return text === undefined ? [] : [[key, new TextEncoder().encode(text)] as const];
          }),
        );
      const git = {
        tracked: Effect.succeed(new Map([["main", "tip"]])),
        line: (_tip: string, _name: string, limit: number) => Effect.succeed(saves.slice(0, limit)),
        everySave: () => Effect.succeed([]),
        filesAt: () => Effect.succeed(new Map([["home.html", home]])),
      } as unknown as DesignGit;
      const read = {
        learnTitles: () => Effect.void,
        namedThen: () => new Map<string, string>(),
        pastContents: (ids: ReadonlyArray<string>) => Effect.succeed(bytes(ids)),
      } as unknown as DesignTexts;
      const history = yield* makeDesignHistory(git, read).historyOf("fernwood");
      const oldest = history.sittings.at(-1)!;
      assert.deepStrictEqual(oldest.files, ["cart.html"]);
      assert.notStrictEqual(oldest.what, undefined);
    }),
);
