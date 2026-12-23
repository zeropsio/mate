import { assert, it } from "vite-plus/test";

import { joinFile, mergeManifest, mergeTheme } from "./join.ts";

// witness: packages/shared/src/design/join.ts | if (same(theirs, base)) return ours; → if (same(theirs, base)) return theirs;
it("DSG-JOINMANIFEST: Where two people moved two screens, answered a note and added another at once, design.json keeps every one of these; breaks: the second save puts the first person's screens back where they stood", () => {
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

// witness: packages/shared/src/design/join.ts | if (path.length === 3 && path[0] === "notes" && Array.isArray(ours) && Array.isArray(theirs)) → if (path.length === 9 && path[0] === "notes" && Array.isArray(ours) && Array.isArray(theirs))
it("DSG-JOINREPLIES: Two people's answers to one note both stand, in the order they were said, whichever was saved first, as do two new notes and two hands drawing on one; a reply or a line one took away is gone, and only a note's own words both rewrote are a choice, named by them; breaks: Ana's answer goes from under her eyes because Ben sent his in the same quarter of a minute", () => {
  const reply = (at: string, text: string) => ({ by: "Ana", at, text });
  const [asked, noon, prints] = [
    reply("2026-12-23T12:50:00Z", "When?"),
    reply("2026-12-23T12:51:06Z", "I will write noon."),
    reply("2026-12-23T12:51:00Z", "And who prints them?"),
  ];
  const [one, two, three] = [
    [0, 0, 4, 4],
    [5, 5, 9, 9],
    [2, 0, 2, 8],
  ];
  const file = (
    replies: ReadonlyArray<object>,
    lines: ReadonlyArray<ReadonlyArray<number>>,
    notes: ReadonlyArray<object> = [],
    text = "Hours?",
  ) =>
    JSON.stringify({
      notes: [{ id: "n1", text, replies }, ...notes],
      drawings: { n1: lines },
    });
  const both = (base: string, ours: string, theirs: string) => {
    const joined = mergeManifest(base, ours, theirs)!;
    return { ...JSON.parse(joined.text), met: joined.met };
  };
  const base = file([asked], [one]);
  const [ana, ben] = [
    file([asked, noon], [one, two], [{ id: "a", text: "Ana's" }]),
    file([asked, prints], [one, three], [{ id: "b", text: "Ben's" }]),
  ];
  for (const { notes, drawings, met } of [both(base, ana, ben), both(base, ben, ana)]) {
    assert.deepStrictEqual(notes[0].replies, [asked, prints, noon]);
    assert.sameDeepMembers(drawings.n1, [one, two, three]);
    assert.sameMembers(
      notes.map(({ id }: { id: string }) => id),
      ["n1", "a", "b"],
    );
    assert.deepStrictEqual(met, []);
  }
  assert.deepStrictEqual(both(base, file([], []), ben).notes[0].replies, [prints]);
  assert.deepStrictEqual(
    both(base, file([asked], [one], [], "Noon?"), file([asked], [one], [], "Six?")).met,
    [{ file: "design.json", of: "note", label: "Six?" }],
  );
});

// witness: packages/shared/src/design/join.ts | if (ours === undefined && base !== undefined && path.length === 2 && path[0] === "notes") → if (ours === undefined && base !== undefined && path.length === 1 && path[0] === "notes")
it("DSG-JOINNOTEGONE: A note one person deleted while another answered it stands with the answer and its drawn lines, the one who deleted it is told by its words, and their removal can still be had; breaks: a drawn note is back without its drawing, or a question I closed is open again with no word", () => {
  const note = { id: "n1", text: "Who prints them?", replies: [] };
  const answered = { ...note, replies: [{ by: "Ben", at: "2026-12-23T12:51:00Z", text: "I do" }] };
  const lines = { n1: [[0, 0, 4, 4]] };
  const [base, gone, theirs] = [
    { name: "Invite", notes: [note], drawings: lines },
    { name: "Invite" },
    { name: "Invite", notes: [answered], drawings: lines },
  ].map((side) => JSON.stringify(side));
  const stands = mergeManifest(base!, gone!, theirs!)!;
  assert.deepStrictEqual(JSON.parse(stands.text), JSON.parse(theirs!));
  assert.deepStrictEqual(stands.met, [
    { file: "design.json", of: "note", label: "Who prints them?", removal: true },
  ]);
  const removed = joinFile("design.json", base!, theirs!, gone!, "stand")!;
  assert.deepStrictEqual(JSON.parse(removed.text).notes ?? [], []);
});

// witness: packages/shared/src/design/join.ts | for (const file of Object.keys(merged.places)) → for (const file of Object.keys(merged.rows))
it("DSG-JOINROWS: A screen one person dragged out of its row stands where they put it while the screens that arrived on the other side keep their row, and one two Mates each gave a row takes the saved one without a word; breaks: a dragged screen jumps back into its row, or the canvas tells two people they moved a screen neither touched", () => {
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

// witness: packages/shared/src/design/join.ts | pages.slice(1).find((page) => page.screens.includes(screen))?.name; → pages.find((page) => page.screens.includes(screen))?.name;
it("DSG-JOINPAGES: Where two people sort a design's screens onto pages at once, every page either made stays with the screens put on it, a page one took away goes unless the other put a screen there, and only a screen both put on different pages is told, on the saved one; breaks: one person's pages vanish as the other's save comes in, or the canvas tells them they fought over screens neither moved", () => {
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

// witness: packages/shared/src/design/join.ts | if (variablesOf(text).get(key)?.value === wanted) continue; → if (variablesOf(text).get(key)?.value !== wanted) continue;
it("DSG-JOINTHEME: Where two people added two colours at the same place and changed two others, light and dark, theme.css keeps every one of these; breaks: the second save drops a colour screens already use", () => {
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
  assert.deepStrictEqual(
    mergeTheme(base, ours, theirs, joined).text,
    theme(
      "  --color-ink: navy;\n  --color-sun: gold;\n  --color-leaf: green;\n",
      "  --color-ink: ivory;\n",
    ),
  );
});

// witness: packages/shared/src/design/join.ts | const page = mergePage(base, ours, theirs, removals); → const page = mergePage(base, theirs, ours, removals);
it("DSG-JOINASIDE: What did not stand where two people changed one thing comes back with the sides turned, and nothing else does: words, the order of parts, a line somebody deleted, a colour and a screen's place, while what changed since stays; breaks: bringing my sentence back takes the other person's later work with it", () => {
  const page = (...lines: ReadonlyArray<string>) =>
    `<title>Invite</title>\n<body>\n${lines.map((line) => `  <p>${line}</p>\n`).join("")}</body>\n`;
  const theme = (sun: string, ink: string) =>
    `@theme {\n  --color-sun: ${sun};\n  --color-ink: ${ink};\n}\n`;
  const places = (home: number, cart: number) =>
    `${JSON.stringify({ places: { "home.html": { x: home, y: 0 }, "cart.html": { x: cart, y: 0 } } }, null, 2)}\n`;
  // The file both began with, mine, the one that stands, what was changed in it since, and it with
  // mine back.
  const cases: ReadonlyArray<readonly [string, ...ReadonlyArray<string>]> = [
    [
      "invite.html",
      page("Saturday", "At the drum", "RSVP"),
      page("Saturday", "In the garden", "RSVP"),
      page("Saturday", "On the roof", "RSVP"),
      page("Sunday", "On the roof", "RSVP", "Bring cake"),
      page("Sunday", "In the garden", "RSVP", "Bring cake"),
    ],
    [
      "invite.html",
      page("One", "Two", "Three", "Four"),
      page("Two", "Three", "One", "Four"),
      page("Two", "Three", "Four", "One"),
      page("Two", "Three!", "Four", "One"),
      page("Two", "Three!", "One", "Four"),
    ],
    [
      "theme.css",
      theme("gold", "black"),
      theme("green", "black"),
      theme("orange", "black"),
      theme("orange", "navy"),
      theme("green", "navy"),
    ],
    ["design.json", places(0, 0), places(5, 0), places(9, 0), places(9, 7), places(5, 7)],
  ];
  for (const [file, base, mine, theirs, since, back] of cases) {
    const stands = joinFile(file, base!, mine!, theirs!)!.text;
    const aside = joinFile(file, base!, theirs!, mine!)!.text;
    assert.deepStrictEqual([file, stands], [file, theirs]);
    assert.deepStrictEqual([file, joinFile(file, stands, since!, aside)!.text], [file, back]);
  }
  // A line somebody deleted while it was written in: the one written comes back where it stood.
  assert.deepStrictEqual(
    joinFile(
      "invite.html",
      page("Saturday", "Dress warm", "RSVP", "Bring cake"),
      page("Saturday", "RSVP", "Bring a cake"),
      page("Saturday", "Dress very warm", "RSVP", "Bring cake"),
    )!.text,
    page("Saturday", "Dress very warm", "RSVP", "Bring a cake"),
  );
});

// witness: packages/shared/src/design/merge.ts | if (other === O) clashes.push({ label: node.label, tag: node.tag, of: "words", removal: true }); → // nobody is told
it("DSG-JOINREMOVAL: A line one person deleted while another wrote in it stands, the one who deleted it is named as overruled, and their removal can still be had, as long as the line does not change again; breaks: a line I deleted is back without a word", () => {
  const page = (...lines: ReadonlyArray<string>) =>
    `<title>Invite</title>\n<body>\n${lines.map((line) => `  <p>${line}</p>\n`).join("")}</body>\n`;
  const was = page("Saturday", "Dress warm", "RSVP", "Bring cake");
  const deleted = page("Saturday", "RSVP", "Bring cake");
  const written = page("Saturday", "Dress very warm", "RSVP", "Bring cake");
  const joined = joinFile("invite.html", was, deleted, written);
  assert.deepStrictEqual(joined, {
    text: written,
    met: [{ file: "invite.html", label: "Dress very warm", tag: "p", of: "words", removal: true }],
  });
  // Written first and deleted after: it stands, and the one who wrote is overruled in nothing.
  assert.deepStrictEqual(joinFile("invite.html", was, written, deleted), {
    text: written,
    met: [],
  });
  const mine = joinFile("invite.html", was, written, deleted, "stand")!.text;
  assert.strictEqual(mine, deleted);
  const since = page("Sunday", "Dress very warm", "RSVP", "Bring cake");
  assert.strictEqual(
    joinFile("invite.html", written, since, mine)!.text,
    page("Sunday", "RSVP", "Bring cake"),
  );
});

// witness: packages/shared/src/design/join.ts |   if (theirs === base) return { text: ours, met: [] }; →   if (theirs === base) return { text: theirs, met: [] };
it("DSG-JOIN-MARKS: Words with marks in them, written by two people at once, stand joined with every mark as it was written: two lines each keep their slanted and their bold word, and one line both wrote in keeps both writings where they do not meet; breaks: a merge writes a headline's slanted word anew without its colour, or one person's words in a line the other also wrote in are lost", () => {
  const page = (headline: string, sentence: string) =>
    `<!doctype html>\n<title>Home</title>\n<body>\n  <h1 class="font-display">${headline}</h1>\n  <p>${sentence}</p>\n</body>\n`;
  const sentence = "Fresh bread from <strong>eight</strong>, coffee until the pot is empty.";
  const base = page(
    'Breakfast at <em class="text-brand">Ida\'s</em>.<br />Every weekend.',
    sentence,
  );
  const ours = page(
    'Lunch at <em class="text-brand">Ida\'s own</em>.<br />Every weekend.',
    sentence,
  );
  // One person alone: her words, the marks byte for byte.
  assert.strictEqual(joinFile("home.html", base, ours, base)?.text, ours);
  // Another wrote the sentence under it meanwhile.
  const theirs = page(
    'Breakfast at <em class="text-brand">Ida\'s</em>.<br />Every weekend.',
    "Warm bread from <strong>seven</strong>, coffee until the pot is empty.",
  );
  assert.strictEqual(
    joinFile("home.html", base, ours, theirs)?.text,
    page(
      'Lunch at <em class="text-brand">Ida\'s own</em>.<br />Every weekend.',
      "Warm bread from <strong>seven</strong>, coffee until the pot is empty.",
    ),
  );
  // Both wrote in the headline, at its two ends.
  const theirLine = page(
    'Breakfast at <em class="text-brand">Ida\'s</em>.<br />Every Saturday.',
    sentence,
  );
  assert.strictEqual(
    joinFile("home.html", base, ours, theirLine)?.text,
    page('Lunch at <em class="text-brand">Ida\'s own</em>.<br />Every Saturday.', sentence),
  );
});
