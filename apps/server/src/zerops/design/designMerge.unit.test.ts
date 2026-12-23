import { assert, describe, it } from "@effect/vitest";

import { againstMain, mergeFiles, mergeManifest, mergeTheme, versionFile } from "./designMerge.ts";
import { isDesignName, readSave, refusalOf, saveMessage, sittingsOf } from "./designSave.ts";

const files = (entries: Readonly<Record<string, string>>) => new Map(Object.entries(entries));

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

  // witness: apps/server/src/zerops/design/designMerge.ts | if (same(theirs, base)) return ours; → if (same(theirs, base)) return theirs;
  it("DG-MANIFEST: Where two people moved two screens, answered a note and added another at once, design.json keeps every one of these; breaks: the second save puts the first person's screens back where they stood", () => {
    const base = {
      name: "Shop",
      places: { "home.html": { x: 0, y: 0 }, "plans.html": { x: 10, y: 0 } },
      notes: [{ id: "n1", text: "Warmer", done: false }],
    };
    const ours = {
      ...base,
      places: { ...base.places, "home.html": { x: 5, y: 0 } },
      notes: [{ id: "n1", text: "Warmer", done: true }],
    };
    const theirs = {
      ...base,
      places: { ...base.places, "plans.html": { x: 90, y: 7 } },
      notes: [...base.notes, { id: "n2", text: "Bigger", done: false }],
    };
    const [a, b, c] = [base, ours, theirs].map((side) => JSON.stringify(side));
    assert.deepStrictEqual(JSON.parse(mergeManifest(a!, b!, c!)!.text), {
      name: "Shop",
      places: { "home.html": { x: 5, y: 0 }, "plans.html": { x: 90, y: 7 } },
      notes: [
        { id: "n1", text: "Warmer", done: true },
        { id: "n2", text: "Bigger", done: false },
      ],
    });
  });

  // witness: apps/server/src/zerops/design/designMerge.ts | for (const file of Object.keys(merged.places)) → for (const file of Object.keys(merged.rows))
  it("DG-ROWS: A screen one person dragged out of its row stands where they put it while the screens that arrived on the other side keep their row, and one two Mates each gave a row takes the saved one without a word; breaks: a dragged screen jumps back into its row, or the canvas tells two people they moved a screen neither touched", () => {
    const row = (at: number, n: number) => ({ at, n });
    const merge = (base: object, ours: object, theirs: object) => {
      const joined = mergeManifest(
        ...([base, ours, theirs].map((side) => JSON.stringify(side)) as [string, string, string]),
      );
      return { ...JSON.parse(joined!.text), met: joined!.met };
    };
    const base = { places: {}, rows: { "home.html": row(1, 0) } };
    assert.deepStrictEqual(
      merge(
        base,
        { places: { "home.html": { x: 40, y: 7 } }, rows: { "new.html": row(5, 0) } },
        // Their server went on with the row the dragged screen was in.
        {
          places: {},
          rows: { "home.html": row(1, 1), "cart.html": row(1, 0), "new.html": row(6, 0) },
        },
      ),
      {
        places: { "home.html": { x: 40, y: 7 } },
        rows: { "cart.html": row(1, 0), "new.html": row(6, 0) },
        met: [],
      },
    );
    assert.deepStrictEqual(
      merge(
        base,
        { ...base, rows: { "home.html": row(2, 0) } },
        { ...base, rows: { "home.html": row(3, 0) } },
      ),
      {
        places: {},
        rows: { "home.html": row(3, 0) },
        met: [{ file: "home.html", of: "place", label: "" }],
      },
    );
  });

  // witness: apps/server/src/zerops/design/designMerge.ts | pages.slice(1).find((page) => page.screens.includes(screen))?.name; → pages.find((page) => page.screens.includes(screen))?.name;
  it("DG-PAGES: Where two people sort a design's screens onto pages at once, every page either made stays with the screens put on it, a page one took away goes unless the other put a screen there, and only a screen both put on different pages is told, on the saved one; breaks: one person's pages vanish as the other's save comes in, or the canvas tells them they fought over screens neither moved", () => {
    const pages = (named: Readonly<Record<string, string>>) =>
      Object.entries(named).map(([name, screens]) => ({
        name,
        screens: screens === "" ? [] : screens.split(" "),
      }));
    const merge = (...sides: ReadonlyArray<Readonly<Record<string, string>> | null>) => {
      const [base, ours, theirs] = sides.map((side) =>
        JSON.stringify(side === null ? {} : { pages: pages(side) }),
      );
      const joined = mergeManifest(base!, ours!, theirs!)!;
      return [JSON.parse(joined.text).pages, joined.met.map(({ file, of }) => [file, of])];
    };
    // The first page is made with the rest of the screens as each side had them.
    assert.deepStrictEqual(
      merge(
        null,
        { "Page 1": "home plans", Buying: "cart" },
        { "Page 1": "cart plans", Way: "home" },
      ),
      [pages({ "Page 1": "plans", Way: "home", Buying: "cart" }), []],
    );
    const base = { "Page 1": "home plans", Buying: "cart", Old: "faq" };
    assert.deepStrictEqual(
      merge(
        base,
        { "Page 1": "home plans faq", Buying: "cart" },
        { ...base, "Page 1": "home", Old: "faq plans" },
      ),
      [pages({ "Page 1": "home faq", Buying: "cart", Old: "plans" }), []],
    );
    assert.deepStrictEqual(
      merge(base, { "Page 1": "home plans faq", Buying: "cart" }, { ...base, New: "" }),
      [pages({ "Page 1": "home plans faq", Buying: "cart", New: "" }), []],
    );
    assert.deepStrictEqual(
      merge(
        base,
        { ...base, "Page 1": "home", Buying: "cart plans" },
        { ...base, "Page 1": "home", Old: "faq plans" },
      ),
      [pages({ "Page 1": "home", Buying: "cart", Old: "faq plans" }), [["plans", "place"]]],
    );
  });

  // witness: apps/server/src/zerops/design/designMerge.ts | if (variablesOf(text).get(key)?.value === wanted) continue; → if (variablesOf(text).get(key)?.value !== wanted) continue;
  it("DG-THEME: Where two people added two colours at the same place and changed two others, light and dark, theme.css keeps every one of these; breaks: the second save drops a colour screens already use", () => {
    const theme = (light: string, dark: string) =>
      `@theme {\n${light}}\n[data-theme="dark"] {\n${dark}}\n`;
    const base = theme("  --color-ink: black;\n", "  --color-ink: white;\n");
    const ours = theme("  --color-ink: navy;\n  --color-sun: gold;\n", "  --color-ink: white;\n");
    const theirs = theme(
      "  --color-ink: black;\n  --color-leaf: green;\n",
      "  --color-ink: ivory;\n",
    );
    // Put together as git does with ours where the same lines met.
    const joined = theme("  --color-ink: navy;\n  --color-sun: gold;\n", "  --color-ink: ivory;\n");
    assert.strictEqual(
      mergeTheme(base, ours, theirs, joined).text,
      theme(
        "  --color-ink: navy;\n  --color-sun: gold;\n  --color-leaf: green;\n",
        "  --color-ink: ivory;\n",
      ),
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
    const message = saveMessage({ design: "Bean shop", screens: ["Home"], record });
    assert.strictEqual(message.split("\n")[0], "Bean shop: Home, by Dana Novak and Opal");
    assert.deepStrictEqual(readSave(message), {
      by: [
        { kind: "person", id: "u1", name: "Dana Novak" },
        { kind: "mate", id: "p1", name: "Opal" },
      ],
      files: record.files,
    });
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
  it("DG-SITTINGS: Many saves of one sitting read as one, named by its last state and by all who drew in it; a pause of over half an hour or hands that did not meet begin another, and a commit nobody drew in belongs to what stood before it; breaks: an afternoon's drawing is a list of eighty saves, or bringing back the last state loses the screen the server placed after it", () => {
    const saves = [
      save("8", "15:20", [], { "design.json": ["p2", "p3"] }),
      save("7", "14:10", [mira], { "cart.html": [null, "c1"] }),
      save("5", "14:00", [dana, opal], { "plans.html": [null, "q1"] }),
      save("4", "13:59", [], { "design.json": ["p1", "p2"] }),
      save("3", "13:40", [dana], { "home.html": ["h2", "h3"] }),
      save("2", "13:15", [opal], { "home.html": ["h1", "h2"], "theme.css": [null, "t1"] }),
      save("1", "12:00", [opal], { "home.html": [null, "h1"] }),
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
        from: at("13:15"),
        by: [dana, opal],
        files: ["plans.html", "design.json", "home.html", "theme.css"],
      },
      { id: "1", at: at("12:00"), from: at("12:00"), by: [opal], files: ["home.html"] },
    ]);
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
      save("4", "14:01", [dana], { "page.html": [null, "x1"] }),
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
