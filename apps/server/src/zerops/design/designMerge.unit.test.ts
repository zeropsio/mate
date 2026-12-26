import { assert, describe, it } from "@effect/vitest";

import { againstMain, calledAnew, mergeFiles, newNames, versionFile } from "./designMerge.ts";
import {
  drawersOf,
  isDesignName,
  readSave,
  refusalOf,
  saveHolds,
  saveMessage,
  sittingsOf,
  stretchesOf,
  savesDesign,
} from "./designSave.ts";

const files = (entries: Readonly<Record<string, string>>) => new Map(Object.entries(entries));

describe("a Mate far behind its project", () => {
  // witness: apps/server/src/zerops/design/designSave.ts | at === line.length - 1 → at === STRETCH * 5 - 1
  it("DG-FARBEHIND: A Mate more than five hundred saves behind reads every one of them, each once; breaks: the saves past the bound are passed by, and a page one of them changed goes back to what this Mate last knew", () => {
    const line = Array.from({ length: 501 }, (_, at) => `save ${String(at + 1)}`);
    const read = stretchesOf("known", line).flatMap(({ since, to }) =>
      line.slice(since === "known" ? 0 : line.indexOf(since) + 1, line.indexOf(to) + 1),
    );
    assert.deepStrictEqual(read, line);
  });
});

describe("a design two sides drew", () => {
  // witness: apps/server/src/zerops/design/designMerge.ts | if (saved === null) return { file, take: "ours", id: mine }; → if (saved === null) return { file, take: "theirs", id: saved };
  it("DG-SIDES: Each file of a design two Mates changed is the one's who changed it, a deletion never beats an edit, and only a file both rewrote is a clash; breaks: a Mate that saves second silently wipes the screen another Mate drew", () => {
    const merged = mergeFiles({
      base: files({ a: "1", b: "1", c: "1", d: "1", e: "1", f: "1", gone: "1" }),
      ours: files({ a: "2", b: "1", c: "2", d: "2", f: "1", mine: "1", both: "x" }),
      theirs: files({ a: "1", b: "2", c: "3", e: "2", gone: "1", yours: "1", both: "x" }),
    });
    assert.deepStrictEqual(
      merged.map((one) => [one.file, one.take, one.take === "both" ? "clash" : one.id]),
      [
        ["a", "ours", "2"],
        ["b", "theirs", "2"],
        ["both", "theirs", "x"],
        ["c", "both", "clash"],
        // Ours edited it, theirs removed it: the edit stands.
        ["d", "ours", "2"],
        // Theirs edited it, ours removed it: the edit stands.
        ["e", "theirs", "2"],
        // Ours left it alone, theirs removed it.
        ["f", "theirs", null],
        // Ours removed it, theirs left it alone.
        ["gone", "ours", null],
        ["mine", "ours", "1"],
        ["yours", "theirs", "1"],
      ],
    );
  });

  // witness: apps/server/src/zerops/design/designMerge.ts | if (!taken.has(file)) return file; → if (taken.has(file)) return file;
  it("DG-BESIDE: A screen both drew is kept beside the saved one under the first version name nobody has; breaks: the second drawing overwrites a version somebody asked for", () => {
    assert.strictEqual(
      versionFile("home.html", new Set(["home.html", "home.v2.html"])),
      "home.v3.html",
    );
    assert.strictEqual(versionFile("home.v2.html", new Set(["home.v2.html"])), "home.v3.html");
  });

  // witness: apps/server/src/zerops/design/designMerge.ts | if (other === id || older.has(id)) continue; → if (other !== id || older.has(id)) continue;
  it("DG-TWOMADE: Of two screens two people made under one name the later is a screen of its own under the next free one, with its place, its page and the links to it, and only one made as a version is the next version; breaks: a person's screen hangs under another's as its version, or their place and links lead to the other's", () => {
    const names = newNames({
      base: files({ "home.html": "1" }),
      ours: files({
        "home.html": "2",
        "screen-3.html": "mine",
        "home.v2.html": "mine",
        "same.html": "x",
        "old.html": "older",
        "cart.html": "mine",
      }),
      theirs: files({
        "home.html": "3",
        "screen-3.html": "theirs",
        "home.v2.html": "theirs",
        "same.html": "x",
        "old.html": "newer",
        "cart.html": "theirs",
        "cart-2.html": "theirs",
      }),
      older: new Set(["older"]),
    });
    assert.deepStrictEqual(
      [...names],
      [
        ["screen-3.html", "screen-4.html"],
        ["home.v2.html", "home.v3.html"],
        ["cart.html", "cart-3.html"],
      ],
    );
    assert.deepStrictEqual(
      JSON.parse(
        calledAnew(
          "design.json",
          JSON.stringify({
            places: { "screen-3.html": { x: 1, y: 2 }, "home.html": { x: 0, y: 0 } },
            pages: [{ name: "Page 1", screens: ["home.html", "screen-3.html"] }],
            notes: [{ id: "n1", text: "screen-3.html is new", screen: "screen-3.html" }],
          }),
          names,
        ),
      ),
      {
        places: { "screen-4.html": { x: 1, y: 2 }, "home.html": { x: 0, y: 0 } },
        pages: [{ name: "Page 1", screens: ["home.html", "screen-4.html"] }],
        notes: [{ id: "n1", text: "screen-3.html is new", screen: "screen-4.html" }],
      },
    );
    assert.strictEqual(
      calledAnew(
        "home.html",
        `<a href="screen-3.html#top">Map</a><a href="home.html">screen-3.html</a>`,
        names,
      ),
      `<a href="screen-4.html#top">Map</a><a href="home.html">screen-3.html</a>`,
    );
  });
});

describe("a design against main", () => {
  const stands = (
    saved: Readonly<Record<string, string>>,
    main: Readonly<Record<string, string>>,
    everSaved: ReadonlyArray<string>,
    everOnMain: ReadonlyArray<string>,
  ) =>
    againstMain({
      saved: files(saved),
      main: files(main),
      everSaved: new Set(everSaved),
      everOnMain: new Set(everOnMain),
    });

  // witness: apps/server/src/zerops/design/designMerge.ts | if (newer && !older) behind = true; → if (newer && !older) ahead = true;
  it("DG-AGAINSTMAIN: A design is ahead of main where main holds what it once was, behind where main holds what it never was, apart where both moved, and a screen missing on one side is new or removed by whether that side ever held it; breaks: the canvas offers to save over a newer design somebody merged", () => {
    assert.deepStrictEqual(
      [
        stands({ a: "1" }, {}, ["1"], []),
        stands({ a: "1" }, { a: "1" }, ["1"], ["1"]),
        // Drawn on since it merged.
        stands({ a: "2" }, { a: "1" }, ["1", "2"], ["1"]),
        // Changed on main by a Draft from elsewhere.
        stands({ a: "1" }, { a: "9" }, ["1"], ["1", "9"]),
        stands({ a: "2" }, { a: "9" }, ["1", "2"], ["1", "9"]),
        // One screen here, another there.
        stands({ a: "2", b: "1" }, { a: "1", b: "9" }, ["1", "2"], ["1", "9"]),
        // A screen drawn since, one deleted here since, one deleted on main.
        stands({ a: "1", b: "5" }, { a: "1" }, ["1", "5"], ["1"]),
        stands({ a: "1" }, { a: "1", b: "5" }, ["1", "5"], ["1", "5"]),
        stands({ a: "1", b: "5" }, { a: "1" }, ["1", "5"], ["1", "5"]),
      ],
      ["new", "same", "ahead", "behind", "apart", "apart", "ahead", "ahead", "behind"],
    );
  });
});

describe("a save's words", () => {
  // witness: apps/server/src/zerops/design/designSave.ts | if (line.startsWith(FILE)) files.push(line.slice(FILE.length)); → if (line.startsWith(BY)) files.push(line.slice(FILE.length));
  it("DG-SAVEWORDS: A save says whose it was and which screens it touched, and reads back as exactly that; breaks: the project's list names the wrong person as the last who drew", () => {
    const record = {
      by: [
        { kind: "person", id: "u1", name: "Dana\nNovak" },
        { kind: "mate", id: "p1", name: "Opal" },
      ] as const,
      files: ["home.html", "parts/bean card.html"],
    };
    const message = saveMessage({ design: "Bean shop", name: "shop", screens: ["Home"], record });
    assert.strictEqual(message.split("\n")[0], "Bean shop: Home, by Dana Novak and Opal");
    assert.deepStrictEqual(readSave(message), {
      by: [
        { kind: "person", id: "u1", name: "Dana Novak" },
        { kind: "mate", id: "p1", name: "Opal" },
      ],
      files: record.files,
    });
  });

  // witness: apps/server/src/zerops/design/designSave.ts | return said === undefined || said === name; → return said === undefined || said.startsWith(name);
  it("DG-SAVENAMED: A save says which design it saves, and on a line two designs share only that design takes it, while a save that names none is read as before; breaks: Blog is merged into main in Git, and the first Mate to open Shop takes Blog's steps on its home page and gives Shop's elements Blog's ids", () => {
    const save = (name: string) =>
      saveMessage({
        design: "Fernwood",
        name,
        screens: ["Home"],
        record: { by: [], files: ["home.html"], steps: "[]" },
      });
    const older = "Fernwood: Home\n\nDesign-Steps: []\n\nDesign-File: home.html\n";
    assert.deepStrictEqual(
      [save("shop"), save("shop.log"), save("blog"), older].map((one) => savesDesign(one, "shop")),
      [true, false, false, true],
    );
  });

  // witness: apps/server/src/zerops/design/designSave.ts | ?? -Infinity) >= step.clock → ?? -Infinity) === step.clock
  it("DG-LONGAGO: A step sent again days later is known by the save that held a later one of its canvas in that page; breaks: a tab opened again puts a person's old value over the one she saved after it", () => {
    const save = readSave(
      saveMessage({
        design: "Shop",
        name: "shop",
        screens: ["Home"],
        record: { by: [], files: ["home.html"], holds: { "m1.tab": { "home.html": 9 } } },
      }),
    );
    const sentAgain = (clock: number, file = "home.html", seat = "m1.tab") =>
      saveHolds(save, { seat, clock, file });
    assert.deepStrictEqual(
      [
        sentAgain(8),
        sentAgain(9),
        sentAgain(10),
        sentAgain(8, "cart.html"),
        sentAgain(8, "home.html", "m1.ta"),
      ],
      [true, true, false, false, false],
    );
  });

  // witness: apps/server/src/zerops/design/designSave.ts | ? by.filter(({ id }) => drew.includes(id)) → ? by
  it("DG-DRAWNLAST: Whoever only wrote a note, or put a screen elsewhere, drew nothing, in a save of their own and in one beside somebody who did; breaks: a design reads as drawn last by the person who asked a question on it", () => {
    const dana = { kind: "person", id: "u1", name: "Dana" } as const;
    const juno = { kind: "mate", id: "p1", name: "Juno" } as const;
    const drawers = (record: Parameters<typeof drawersOf>[0]) =>
      drawersOf(readSave(saveMessage({ design: "Shop", name: "shop", screens: [], record }))).map(
        (one) => one.name,
      );
    const both = { by: [dana, juno], files: ["design.json", "home.html"] };
    assert.deepStrictEqual(drawers({ by: [dana], files: ["design.json"] }), []);
    assert.deepStrictEqual(drawers({ ...both, drew: ["p1"] }), ["Juno"]);
    assert.deepStrictEqual(drawers(both), ["Dana", "Juno"]);
    assert.deepStrictEqual(drawers({ by: [dana], files: [] }), ["Dana"]);
  });

  // witness: apps/server/src/zerops/design/designSave.ts | const BEHIND = /non_fast_forward|\bstale\b|ref_conflict| → const BEHIND = /non_fast_forward|\bstale\b|
  it("DG-REFUSAL: HQ's word that another Mate saved first makes the save again on top of theirs at once, a full workspace waits, and any other word is a refusal a person hears; breaks: two Mates saving in one instant read as HQ refusing one of them, for half a minute", () => {
    assert.deepStrictEqual(
      [
        "ref_conflict",
        "stale",
        "non_fast_forward",
        "fetch first",
        "Git workspace is full, try again in a minute",
        "unrelated_history",
        "change_closed",
        "object 0123: missingEmail: invalid author/committer line - missing email",
      ].map(refusalOf),
      ["behind", "behind", "behind", "behind", "busy", "refused", "refused", "refused"],
    );
  });

  // witness: apps/server/src/zerops/design/designSave.ts | !/^[.-]|\.\.|@\{|\.$|\.lock$/u.test(name) && → !/^[.-]/u.test(name) &&
  it("DG-BRANCHABLE: A folder whose name git takes for no branch is no design of the project's; breaks: one oddly named folder fails every save of every design", () => {
    assert.deepStrictEqual(
      [
        "checkout",
        "coffee-subscription",
        "Účet 2",
        "a..b",
        "x.lock",
        "-x",
        "a/b",
        "bean-shop.",
      ].map(isDesignName),
      [true, true, false, false, false, false, false, false],
    );
  });
});

describe("a design's history", () => {
  const dana = { kind: "person", id: "u1", name: "Dana" } as const;
  const mira = { kind: "person", id: "u2", name: "Mira" } as const;
  const opal = { kind: "mate", id: "p1", name: "Opal" } as const;
  const at = (time: string) => `2026-12-23T${time}:00Z`;
  /** A save by what it changed: each file by its contents before and after, null for none. */
  const save = (
    sha: string,
    time: string,
    by: ReadonlyArray<typeof dana | typeof mira | typeof opal>,
    changes: Readonly<Record<string, readonly [string | null, string | null]>>,
    back?: string,
  ) => ({
    sha,
    at: at(time),
    by,
    files: Object.keys(changes),
    changes: Object.entries(changes).map(([file, [before, after]]) => ({ file, before, after })),
    ...(back === undefined ? {} : { back }),
  });
  const read = (saves: ReadonlyArray<ReturnType<typeof save>>) =>
    sittingsOf(saves).map(({ changes, ...told }) => ({
      ...told,
      files: changes.map(({ file }) => file),
    }));

  // witness: apps/server/src/zerops/design/designSave.ts | Date.parse(at) <= SITTING_PAUSE_MS; → Date.parse(at) > SITTING_PAUSE_MS;
  it("DG-SITTINGS: Many saves of one sitting read as one, named by its last state and by all who drew in it; a pause of over two minutes or hands that did not meet begin another, and a commit nobody drew in belongs to what stood before it; breaks: an afternoon's drawing is a list of eighty saves, or bringing back the last state loses the screen the server placed after it", () => {
    const saves = [
      save("8", "15:20", [], { "design.json": ["p2", "p3"] }),
      save("7", "14:10", [mira], { "cart.html": [null, "c1"] }),
      save("5", "14:00", [dana, opal], { "plans.html": [null, "q1"] }),
      save("4", "13:59", [], { "design.json": ["p1", "p2"] }),
      save("3", "13:58", [dana], { "home.html": ["h2", "h3"] }),
      save("2", "13:57", [opal], { "home.html": ["h1", "h2"], "theme.css": [null, "t1"] }),
      save("1", "13:50", [opal], { "home.html": [null, "h1"] }),
    ];
    assert.deepStrictEqual(read(saves), [
      {
        id: "8",
        at: at("14:10"),
        from: at("14:10"),
        by: [mira],
        files: ["design.json", "cart.html"],
      },
      {
        id: "5",
        at: at("14:00"),
        from: at("13:57"),
        by: [dana, opal],
        files: ["plans.html", "design.json", "home.html", "theme.css"],
      },
      { id: "1", at: at("13:50"), from: at("13:50"), by: [opal], files: ["home.html"] },
    ]);
  });

  // witness: apps/server/src/zerops/design/designSave.ts | Date.parse(at) <= SITTING_LASTS_MS; → Date.parse(at) >= 0;
  it("DG-SITTINGLASTS: Drawing that goes on without a pause is a row for each ten minutes or less of it; breaks: an hour's work has one state to go back to, the one that stands", () => {
    const saves = Array.from({ length: 30 }, (_, n) =>
      save(String(n), `14:${String(59 - n).padStart(2, "0")}`, [dana], {
        "home.html": [`h${String(n + 1)}`, `h${String(n)}`],
      }),
    );
    assert.deepStrictEqual(
      read(saves).map(({ id }) => id),
      ["0", "11", "22"],
    );
  });

  // witness: apps/server/src/zerops/design/designSave.ts | open = back === undefined ? sitting : undefined; → open = sitting;
  it("DG-BROUGHTBACK: Bringing an earlier state back is a sitting of its own among the same person's drawing, before it and after it, and what stood until then keeps its own; breaks: a person who brought back the wrong state can never reach the one they left a second ago", () => {
    const saves = [
      save("4", "14:04", [dana], { "home.html": ["h1", "h3"] }),
      save("3", "14:02", [dana], { "home.html": ["h2", "h1"] }, at("11:00")),
      save("2", "14:01", [dana], { "home.html": ["h1", "h2"] }),
      save("1", "11:00", [dana], { "home.html": [null, "h1"] }),
    ];
    assert.deepStrictEqual(
      read(saves).map(({ id, back }) => [id, back]),
      [
        ["4", undefined],
        ["3", at("11:00")],
        ["2", undefined],
        ["1", undefined],
      ],
    );
  });

  // witness: apps/server/src/zerops/design/designSave.ts | changes: sitting.changes.filter(({ before, after }) => before !== after), → changes: sitting.changes.filter(() => true),
  it("DG-CAMEANDWENT: A sitting is named by what differs between the design before it and as it left it: a screen that came and went is not in it, and one that left all as it was is none; breaks: a row names a screen no state of the design holds", () => {
    const saves = [
      save("5", "14:06", [dana], { "page.html": ["x1", null], "design.json": ["p1", "p2"] }),
      save("4", "14:05", [dana], { "page.html": [null, "x1"] }),
      save("3", "12:02", [opal], { "home.html": ["h2", "h1"] }),
      save("2", "12:00", [opal], { "home.html": ["h1", "h2"] }),
      save("1", "09:00", [opal], { "home.html": [null, "h1"] }),
    ];
    assert.deepStrictEqual(
      read(saves).map(({ id, files }) => [id, files]),
      [
        ["5", ["design.json"]],
        ["1", ["home.html"]],
      ],
    );
  });
});
