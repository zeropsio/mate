import { assert, describe, it } from "@effect/vitest";

import { liveFiles, type LiveWrite } from "./designLive.ts";

const write = (path: string, text: string | null, over: Partial<LiveWrite> = {}): LiveWrite => ({
  path,
  before: "was",
  was: "",
  text,
  blob: text === null ? null : `blob of ${path}`,
  by: null,
  steps: [],
  ...over,
});

describe("a design's change on its fast way to the other Mates", () => {
  // witness: apps/server/src/zerops/design/designLive.ts | if (room < 0) break; → if (room < -1_000_000) break;
  it("DG-LIVEFRAME: One write goes in one frame within what HQ takes: the texts that fit with their contents, one too large by its name alone for the others to read from git, a removal as one, whose hand each was; a write of more files than a frame may hold goes by git alone; breaks: HQ ends the Mate's link for a frame past its bounds, and with it everything the link carries", () => {
    const dana = { userId: "u1", name: "Dana" };
    const large = "x".repeat(49_000);
    assert.deepStrictEqual(
      liveFiles([
        write("home.html", large),
        write("theme.css", "a", { by: dana }),
        write("new.html", "b", { before: null, was: null }),
        write("old.html", null),
        write("plans.html", "y".repeat(1_000)),
      ]),
      {
        whole: false,
        files: [
          { path: "home.html", blob: "blob of home.html", base: "was" },
          { path: "theme.css", content: "a", blob: "blob of theme.css", base: "was", by: dana },
          { path: "new.html", content: "b", blob: "blob of new.html" },
          { path: "old.html", content: null, base: "was" },
          {
            path: "plans.html",
            content: "y".repeat(1_000),
            blob: "blob of plans.html",
            base: "was",
          },
        ],
      },
    );
    assert.deepStrictEqual(
      liveFiles(Array.from({ length: 65 }, (_, at) => write(`${String(at)}.html`, "z"))),
      { files: [], whole: false },
    );
  });
});
