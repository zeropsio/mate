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

  // witness: apps/server/src/zerops/design/designLive.ts | changes.length > 0 && at + input.within <= input.now ? [file] : [], → changes.length > 0 ? [file] : [],
  it("DG-LIVEHELD: Another Mate's live change its own save has not followed in time is taken back out here, and only then; breaks: an undo lost on its way stays for everyone through the Mate that only received it, or a colleague's drawing vanishes while they still draw", () => {
    const within = 45_000;
    const others = new Map([
      [
        "home.html",
        { id: "rectangle", changes: [{ before: "plain", after: "rectangle" }], at: 1_000 },
      ],
      ["new.html", { id: "made", changes: [{ before: null, after: "made" }], at: 30_000 }],
      // Their own save held all they changed: nothing of theirs is left to wait for.
      ["same.html", { id: "saved", changes: [], at: 1_000 }],
    ]);
    assert.deepStrictEqual(othersHeld({ others, now: 20_000, within }), { late: [] });
    assert.deepStrictEqual(othersHeld({ others, now: 50_000, within }), { late: ["home.html"] });
  });
});
