import { expect, it } from "vite-plus/test";

import {
  EMPTY_MANIFEST,
  layDesign,
  keepStanding,
  placeScreens,
  readManifest,
  rowArrivals,
  SCREEN_GAP,
  withNotesOf,
  writeManifest,
} from "./format.ts";

// witness: packages/shared/src/design/format.ts | if (key in known) { → if (true) {
it("DSG-MANIFEST: design.json reads what it can and leaves the rest at its default, and a write keeps the keys it does not know", () => {
  const before = `{"theme": "mine", "places": {"home.html": {"x": 10, "y": 20}, "bad.html": {"x": "1"}}, "slides": ["home.html", 3], "notes": [{"text": "no id"}]}`;
  const read = readManifest(before);
  expect(read).toEqual({
    ...EMPTY_MANIFEST,
    places: { "home.html": { x: 10, y: 20 } },
    slides: ["home.html"],
  });
  expect(JSON.parse(writeManifest(before, { ...read, name: "Shop", slides: [] }))).toEqual({
    theme: "mine",
    places: { "home.html": { x: 10, y: 20 } },
    name: "Shop",
  });
  expect(readManifest("{ not json")).toEqual(EMPTY_MANIFEST);
});

// witness: packages/shared/src/design/format.ts |     return { width: size.width, height: Math.max(heights.get(file) ?? 0, size.height) }; →     return { width: size.width, height: size.height };
it("DSG-PLACES: A screen stands at its own place, else in its row: each row under the row before it and under what stands in its way, as the screens show, left edges aligned, in its order, a phone screen after its desktop one, a screen without a row yet in the last row; breaks: a page taller than its file says lies under the row below it", () => {
  const head = (width: number) => ({ title: "", width, height: null });
  const places = placeScreens({
    screens: [
      { file: "a.html", head: head(1440) },
      { file: "b.html", head: head(390) },
      { file: "c-phone.html", head: head(390) },
      { file: "d.html", head: head(800) },
      { file: "c.html", head: head(1440) },
      { file: "e.html", head: head(800) },
    ],
    manifest: {
      ...EMPTY_MANIFEST,
      places: { "a.html": { x: 0, y: 100 } },
      rows: {
        "c-phone.html": { at: 5, n: 0 },
        "c.html": { at: 5, n: 1 },
        "d.html": { at: 9, n: 0 },
      },
    },
    // a shows 1800 tall, twice what its file says.
    heights: new Map([["a.html", 1800]]),
  });
  const first = 100 + 1800 + SCREEN_GAP * 2;
  const second = first + 900 + SCREEN_GAP * 2;
  expect([...places].map(([file, box]) => [file, box.x, box.y])).toEqual([
    ["a.html", 0, 100],
    ["b.html", 800 + SCREEN_GAP, second],
    ["c-phone.html", 1440 + SCREEN_GAP, first],
    ["d.html", 0, second],
    ["c.html", 0, first],
    ["e.html", 800 + SCREEN_GAP + 390 + SCREEN_GAP, second],
  ]);
});

// witness: packages/shared/src/design/format.ts |     let cursor = rowUnder(flowed); →     let cursor = rowUnder(standing);
it("DSG-PLACES-APART: A screen at a place of its own moves no row it does not lie in the way of: a frame drawn on the free ground beside or below the rows, or a copy put at its row's end, leaves every other screen where it stood; breaks: duplicating one screen throws the whole design a thousand pixels down and to the right, and a frame drawn at the lower right ends up above everything", () => {
  const head = { title: "", width: 1440, height: null };
  const screens = ["a.html", "b.html", "c.html", "copy.html", "frame.html"].map((file) => ({
    file,
    head,
  }));
  const rows = {
    "a.html": { at: 1, n: 0 },
    "b.html": { at: 1, n: 1 },
    "c.html": { at: 2, n: 0 },
  };
  const alone = placeScreens({
    screens: screens.slice(0, 3),
    manifest: { ...EMPTY_MANIFEST, rows },
  });
  const end = 2 * (1440 + SCREEN_GAP) + 40;
  const below = 2 * 900 + SCREEN_GAP * 2 + 400;
  const places = placeScreens({
    screens,
    manifest: {
      ...EMPTY_MANIFEST,
      rows,
      places: { "copy.html": { x: end, y: 0 }, "frame.html": { x: end, y: below } },
    },
  });
  for (const file of ["a.html", "b.html", "c.html"])
    expect(places.get(file)).toEqual(alone.get(file));
  expect([places.get("copy.html")!.x, places.get("frame.html")!.y]).toEqual([end, below]);
  // In a row's way it is stepped past: the row starts under it.
  const inWay = placeScreens({
    screens: screens.slice(0, 4),
    manifest: { ...EMPTY_MANIFEST, rows, places: { "copy.html": { x: 200, y: 950 } } },
  });
  expect(inWay.get("a.html")!.y).toBe(0);
  expect(inWay.get("c.html")!.y).toBe(950 + 900 + SCREEN_GAP * 2);
});

// witness: packages/shared/src/design/format.ts |       height: top + (row.length > 0 ? LINE_GAP + rowHeight : 0), →       height: top,
it("DSG-NO-OVERLAP: In a tidied design no two screens, versions or pages of the app stand over each other, nor their names: a line takes in its screens' versions and the pages built from them, and a page of the app with no place stands in a line of its own; breaks: Home's versions lie under the second line of the row, names over names", () => {
  const head = (width: number) => ({ title: "", width, height: null });
  const files = [
    ["home.html", 1440, 2040],
    ["home-phone.html", 390, 1700],
    ["checkout.html", 1440, 1284],
    ["parcel.html", 1440, 1400],
    ["roastery.html", 1440, 1800],
    ["roastery-phone.html", 390, 1600],
    ["beans.html", 1440, 1500],
    ["gift.html", 1440, 1350],
    ["account.html", 1440, 1300],
    ["home.v2.html", 1440, 2040],
    ["home.v3.html", 1440, 1900],
    ["home.v4.html", 1440, 2000],
  ] as const;
  const flow = files.filter(([file]) => !file.includes(".v")).map(([file]) => file);
  const laid = layDesign({
    screens: files.map(([file, width]) => ({ file, head: head(width) })),
    manifest: {
      ...EMPTY_MANIFEST,
      rows: Object.fromEntries(flow.map((file, n) => [file, { at: 1, n }])),
      live: [
        {
          id: "app",
          service: "app",
          path: "/",
          url: null,
          picture: null,
          title: null,
          screen: null,
          placed: false,
          x: 0,
          y: 0,
          width: 1440,
          height: 900,
        },
      ],
    },
    heights: new Map(files.map(([file, , height]) => [file, height])),
  });
  // Each as it shows, with its name's strip above it.
  const NAME = 24;
  const boxes = [
    ...[...laid.screens].map(([file, box]) => ({
      name: file,
      ...box,
      height: files.find(([each]) => each === file)![2],
    })),
    ...[...laid.live].map(([id, box]) => ({ name: id, ...box })),
  ].map((box) => ({ ...box, y: box.y - NAME, height: box.height + NAME }));
  const over: string[] = [];
  for (const a of boxes) {
    for (const b of boxes) {
      if (a.name >= b.name) continue;
      if (
        a.x < b.x + b.width &&
        b.x < a.x + a.width &&
        a.y < b.y + b.height &&
        b.y < a.y + a.height
      ) {
        over.push(`${a.name} × ${b.name}`);
      }
    }
  }
  expect(over).toEqual([]);
  expect(laid.live.has("app")).toBe(true);
});

// witness: packages/shared/src/design/format.ts |     notes: next.notes.length > 0 ? next.notes.map(noteInFile) : undefined, →     notes: next.notes.length > 0 ? next.notes : undefined,
it("DSG-DRAWINGS: What a person drew over a screen stands in the file beside its note, by the note's id, and is the note's again when read; breaks: a Mate that writes the notes with the fields it knows drops somebody's drawing", () => {
  const note = `{"id": "n1", "text": "Swap these", "by": "Ana", "at": "", "screen": "home.html", "done": false, "color": null, "picture": null, "x": 10, "y": 20, "replies": []}`;
  const file = `{"notes": [${note}], "drawings": {"n1": [[0, 0, 40, 12], [5], "no line"], "gone": [[0, 0, 1, 1]]}}`;
  const read = readManifest(file);
  expect(read.notes[0]?.lines).toEqual([[0, 0, 40, 12]]);
  expect(JSON.parse(writeManifest(file, read))).toEqual({
    notes: [JSON.parse(note)],
    drawings: { n1: [[0, 0, 40, 12]] },
  });
});

// witness: packages/shared/src/design/format.ts | const TALK = ["notes", "drawings"] as const; → const TALK = ["notes"] as const;
it("DSG-PASTNOTES: An earlier state of a design comes back with the notes it has now, their answers and drawn lines, and with its own places, pages and name as they were; one that had no list then gets only the notes, and the same notes leave the file as it was; breaks: a whole conversation of two people goes with the drawing one of them took back", () => {
  const list = (said: object) => JSON.stringify(said);
  const asked = { id: "n1", text: "Hours?", replies: [] };
  const answered = { ...asked, replies: [{ by: "Ana", at: "2026-12-23T12:51:06Z", text: "Noon" }] };
  const drawn = { id: "n2", text: "", replies: [] };
  const then = list({ name: "Invite", places: { "home.html": { x: 0, y: 0 } }, notes: [asked] });
  const talk = { notes: [answered, drawn], drawings: { n2: [[0, 0, 4, 4]] } };
  const now = list({ name: "Party", places: { "home.html": { x: 90, y: 7 } }, ...talk });
  const read = (text: string | null) => JSON.parse(text!);
  expect(read(withNotesOf(then, now))).toEqual({ ...read(then), ...talk });
  expect(read(withNotesOf(now, then))).toEqual({
    name: "Party",
    places: { "home.html": { x: 90, y: 7 } },
    notes: [asked],
  });
  expect(read(withNotesOf(null, now))).toEqual(talk);
  expect([withNotesOf(then, then), withNotesOf(null, null)]).toEqual([then, null]);
});

// witness: packages/shared/src/design/format.ts |     if (moved.length === 0) break; →     break;
it("DSG-STAND-STILL: What a person puts down stands where they put it and moves nothing else: a screen nudged or dragged out of its row leaves its neighbours where they stood, and a page drawn half over a row lies over it while the row stays; breaks: Ana nudges Home one pixel and every other page of the design jumps a row down, or draws a box over the corner of Cart and all the pages under it fall six hundred pixels", () => {
  const head: { title: string; width: number; height: number | null } = {
    title: "",
    width: 1440,
    height: null,
  };
  const screens = ["a.html", "b.html", "c.html", "d.html"].map((file) => ({ file, head }));
  const rows = {
    "a.html": { at: 1, n: 0 },
    "b.html": { at: 1, n: 1 },
    "c.html": { at: 2, n: 0 },
    "d.html": { at: 2, n: 1 },
  };
  const before = { screens, manifest: { ...EMPTY_MANIFEST, rows } };
  const was = placeScreens(before);
  const standing = (after: typeof before, moved: string) => {
    const now = placeScreens({ ...after, manifest: keepStanding(before, after) });
    for (const file of ["a.html", "b.html", "c.html", "d.html"].filter((one) => one !== moved))
      expect(now.get(file), file).toEqual(was.get(file));
    return now;
  };
  // a nudged by 11 out of its row: b stays beside where it was, the second row stays.
  const nudged = standing(
    { ...before, manifest: { ...before.manifest, places: { "a.html": { x: 11, y: 0 } } } },
    "a.html",
  );
  expect(nudged.get("a.html")).toMatchObject({ x: 11, y: 0 });
  // A page drawn over the corner of the second row: the row stays under it.
  const box = { file: "box.html", head: { title: "", width: 300, height: 200 } };
  const drawn = standing(
    {
      screens: [...screens, box],
      manifest: { ...before.manifest, places: { "box.html": { x: -100, y: 1000 } } },
    },
    "box.html",
  );
  expect(drawn.get("box.html")).toMatchObject({ x: -100, y: 1000 });
});

// witness: packages/shared/src/design/format.ts |       : unrowed.filter((file) => !input.came!.has(file)); →       : [];
it("DSG-ROWS-STAY: A page that stood with no row, as Home the start page made before any row, is given the place it stands at as the next page comes, whoever writes it, so nothing moves as pages are added; with no row yet, it leads the new pages' row; breaks: Home jumps from the front of the canvas to the last row beside the newest page, away from its phone page", () => {
  const head = (width: number) => ({ title: "", width, height: null });
  const first = ["home-phone", "contact", "contact-phone", "tickets", "tickets-phone"];
  const rows = Object.fromEntries(
    first.map((name, n) => [`${name}.html`, { at: 3, n: name.endsWith("phone") ? n - 1 : n }]),
  );
  const manifest = { ...EMPTY_MANIFEST, rows };
  const files = ["home.html", ...first.map((name) => `${name}.html`)];
  const lay = (all: ReadonlyArray<string>, given: typeof manifest) =>
    placeScreens({
      screens: all.map((file) => ({ file, head: head(file.endsWith("phone.html") ? 390 : 1440) })),
      manifest: given,
    });
  const before = lay(files, manifest);
  // Fleet comes a minute later: a row of its own.
  const withFleet = [...files, "fleet.html"];
  const came = rowArrivals({
    files: withFleet,
    manifest,
    open: null,
    now: 60_003,
    came: new Set(["fleet.html"]),
  });
  const after = lay(withFleet, { ...manifest, rows: { ...rows, ...came.rows } });
  for (const file of files) expect(after.get(file), file).toEqual(before.get(file));
  expect(after.get("fleet.html")!.y).toBeGreaterThan(before.get("home.html")!.y);
  // A design with no row yet: Home leads the row the new pages open.
  const fresh = rowArrivals({
    files: ["home.html", "about.html"],
    manifest: EMPTY_MANIFEST,
    open: null,
    now: 5,
    came: new Set(["about.html"]),
  });
  expect(fresh.rows["home.html"]!.n).toBeLessThan(fresh.rows["about.html"]!.n);
});
