import { assert, describe, it } from "@effect/vitest";

import { liveFiles, type LiveWrite, othersHeld, takeLive } from "./designLive.ts";

const write = (path: string, text: string | null, over: Partial<LiveWrite> = {}): LiveWrite => ({
  path,
  before: "was",
  was: "",
  text,
  blob: text === null ? null : `blob of ${path}`,
  by: null,
  ...over,
});

describe("a design's change on its fast way to the other Mates", () => {
  // witness: apps/server/src/zerops/design/designLive.ts | if (mine === base || mine === last) return "take"; → if (mine !== null) return "take";
  it("DG-LIVETAKE: A file another Mate wrote is taken where it was made from what stands here, or where what stands is the last one taken of that Mate; put together where both wrote since; and left to the next save where a removal meets an edit or nothing says what it was made from; breaks: a change that comes late puts back words a newer save replaced", () => {
    const cases: ReadonlyArray<
      readonly [
        mine: string | null,
        theirs: string | null,
        base: string | null,
        last: string | null | undefined,
        how: ReturnType<typeof takeLive>,
      ]
    > = [
      ["b", "b", "a", undefined, "none"],
      ["a", "b", "a", undefined, "take"],
      [null, "b", null, undefined, "take"],
      ["a", null, "a", undefined, "take"],
      // The frame between was lost, and nobody here wrote since the last one taken.
      ["b", "d", "c", "b", "take"],
      ["mine", "b", "a", undefined, "join"],
      // The save that came since holds more than this late one.
      ["saved", "b", "a", "a", "join"],
      ["mine", null, "a", undefined, "wait"],
      [null, "b", "a", undefined, "wait"],
      ["mine", "b", null, undefined, "wait"],
    ];
    assert.deepStrictEqual(
      cases.map(([mine, theirs, base, last]) => takeLive({ mine, theirs, base, last })),
      cases.map(([, , , , how]) => how),
    );
  });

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

  // witness: apps/server/src/zerops/design/designLive.ts | (input.folder.get(file) ?? null) === id && → (input.folder.get(file) ?? null) !== null &&
  // witness: apps/server/src/zerops/design/designLive.ts | here !== undefined && here !== id && id !== null → here !== undefined && id !== null
  it("DG-LIVEHELD: What only another Mate drew is never saved here: a file that stands exactly as their change left it waits for their save and goes back to what stood before it past the due time, while a file somebody here edited since is drawn on, what they wrote to be put on what stood before the other's change; breaks: an undo lost on its way comes back for everyone through the Mate that only received it, or with the save of somebody who drew in the same page", () => {
    const within = 45_000;
    const others = new Map([
      ["home.html", { id: "rectangle", before: "plain", at: 1_000 }],
      ["plans.html", { id: "theirs", before: "plans", at: 1_000 }],
      ["old.html", { id: null, before: "old", at: 1_000 }],
      ["new.html", { id: "made", before: null, at: 30_000 }],
      // Their change put back what stood: nothing of theirs is left in it.
      ["same.html", { id: "saved", before: "saved", at: 1_000 }],
    ]);
    const folder = new Map([
      ["home.html", "rectangle"],
      // Written on here since it came.
      ["plans.html", "theirs and mine"],
      ["new.html", "made"],
      ["same.html", "saved"],
    ]);
    assert.deepStrictEqual(othersHeld({ folder, others, now: 20_000, within }), {
      waits: ["home.html", "old.html", "new.html"],
      late: [],
      drawnOn: ["plans.html"],
    });
    assert.deepStrictEqual(othersHeld({ folder, others, now: 50_000, within }), {
      waits: ["home.html", "old.html", "new.html"],
      late: ["home.html", "old.html"],
      drawnOn: ["plans.html"],
    });
  });
});
