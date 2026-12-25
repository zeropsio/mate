import { assert, describe, it } from "@effect/vitest";

import {
  EMPTY_RECORD,
  folderFiles,
  readEnded,
  readFrom,
  readSeen,
  readsAfter,
  readsOf,
  readVersions,
} from "./designRecord.ts";

const HOME = { files: ["home.html"], any: false };

describe("a design's record beside its folder", () => {
  // witness: apps/server/src/zerops/design/designRecord.ts | if (before !== undefined && now === before.id) return { _tag: "unwritten", held: expected }; → if (before !== undefined && now === expected.id) return { _tag: "unwritten", held: expected };
  it("DG-RECORDSTOP: A file whose write the record announced and the folder never got is written again, never taken as a step; one written over since is a step on what the folder held; breaks: a Mate killed between its record and its folder saves the others' live change as its own", () => {
    const record = {
      ...EMPTY_RECORD,
      folder: {
        "home.html": { id: "e2", ids: ["c:1:0", "s:b:4:0"] },
        "plans.html": { id: "p2", ids: ["c:1:0"] },
        "about.html": { id: "a1", ids: [] },
      },
      before: {
        "home.html": { id: "e1", ids: ["c:1:0"] },
        "plans.html": { id: "p1", ids: [] },
      },
    };
    const files = folderFiles(
      record,
      new Map([
        ["home.html", "e1"],
        ["plans.html", "p3"],
        ["about.html", "a1"],
      ]),
    );
    assert.deepStrictEqual(files.get("home.html"), {
      _tag: "unwritten",
      held: { id: "e2", ids: ["c:1:0", "s:b:4:0"] },
    });
    assert.deepStrictEqual(files.get("plans.html"), {
      _tag: "written",
      on: [
        { id: "p2", ids: ["c:1:0"] },
        { id: "p1", ids: [] },
      ],
    });
    assert.deepStrictEqual(files.get("about.html"), { _tag: "same" });
  });
  // witness: apps/server/src/zerops/design/designRecord.ts | const start = Math.min(...starts); → const start = Math.max(...starts);
  it("DG-AGENTREADS: What an agent's write may be made on is every version of the file since the earliest reading of any conversation began, a call that may write beginning one in every design and a call that named the design beginning its own anew, what stood when each reading began and the newest kept; breaks: a second conversation's agent writes its old copy over a box drawn since its read", () => {
    const home = (n: number) => ({ "home.html": { id: `h${n}`, ids: [`c:1:${n}`] } });
    const versions = (reads: ReturnType<typeof readsOf>) =>
      readVersions(reads, "home.html").map(({ id }) => id);
    // Juno's command begins (it may write anything); Ana draws meanwhile.
    const drawn = readsAfter({
      reads: readsOf(EMPTY_RECORD),
      before: home(0),
      after: home(1),
      opening: ["juno"],
      open: [0],
    });
    assert.deepStrictEqual(versions(drawn), ["h0", "h1"]);
    // Mira's agent reads the page in a call of its own, from version 1; Ana draws again.
    const read = readFrom(drawn, "mira", drawn.at, HOME, []);
    assert.deepStrictEqual(versions(read), ["h0", "h1"]);
    const again = readsAfter({
      reads: read,
      before: home(1),
      after: home(2),
      opening: ["juno"],
      open: [],
    });
    // Juno's agent reads it anew: Mira's reading still holds what stood when it began.
    const both = readFrom(again, "juno", again.at, HOME, []);
    assert.deepStrictEqual(versions(both), ["h1", "h2"]);
    // Twenty more changes while both readings stay open: what each began at, and the newest.
    let long = both;
    for (let n = 2; n < 22; n++)
      long = readsAfter({
        reads: long,
        before: home(n),
        after: home(n + 1),
        opening: [],
        open: [],
      });
    assert.deepStrictEqual(versions(long), [
      "h1",
      "h2",
      ...Array.from({ length: 14 }, (_, n) => `h${n + 9}`),
    ]);
    // Nobody reading: nothing kept.
    assert.deepStrictEqual(
      versions(
        readsAfter({
          reads: readsOf(EMPTY_RECORD),
          before: home(0),
          after: home(1),
          opening: [],
          open: [],
        }),
      ),
      [],
    );
  });
  // witness: apps/server/src/zerops/design/designRecord.ts |     Object.entries(reads.from).filter(([key]) => readerOf(key) !== conversation), →     Object.entries(reads.from),
  it("DG-READSEND: A conversation's reading leaves the design's record when its turn ends, and the versions only it held go with it, while another conversation's reading stays; breaks: a conversation from the morning keeps its first version as a base all day, and a box an agent saw and removed comes back", () => {
    const home = (n: number) => ({ "home.html": { id: `h${n}`, ids: [`c:1:${n}`] } });
    const versions = (reads: ReturnType<typeof readsOf>) =>
      readVersions(reads, "home.html").map(({ id }) => id);
    const juno = readsAfter({
      reads: readsOf(EMPTY_RECORD),
      before: home(0),
      after: home(1),
      opening: ["juno"],
      open: [],
    });
    const mira = readFrom(
      readsAfter({ reads: juno, before: home(1), after: home(2), opening: [], open: [] }),
      "mira",
      2,
      HOME,
      [],
    );
    assert.deepStrictEqual(versions(mira), ["h0", "h1", "h2"]);
    const ended = readEnded(mira, "juno", []);
    assert.deepStrictEqual(Object.keys(ended.from), ["mira\nhome.html"]);
    assert.deepStrictEqual(versions(ended), ["h2"]);
    assert.deepStrictEqual(versions(readEnded(ended, "mira", [])), []);
  });
  // witness: apps/server/src/zerops/design/designRecord.ts |   for (const file of named.files) from[readKey(conversation, file)] = at; →   for (const file of named.files) from[conversation] = at;
  it("DG-READBYFILE: An agent's reading of a file begins anew only at a call that named that file: reading another page of the design, or the design by a listing or a glob, ends no reading that began before; breaks: the agent reads Home, Ana deletes a box there, the agent reads Plans and writes Home from its first read, and her box comes back", () => {
    const pages = (n: number) => ({
      "home.html": { id: `h${n}`, ids: n === 0 ? ["c:1:0", "c:1:1"] : ["c:1:0"] },
      "plans.html": { id: "p0", ids: [] },
    });
    const ana = (reads: ReturnType<typeof readsOf>) =>
      readsAfter({ reads, before: pages(0), after: pages(1), opening: [], open: [] });
    const first = readFrom(
      readsAfter({
        reads: readsOf(EMPTY_RECORD),
        before: {},
        after: pages(0),
        opening: [],
        open: [],
      }),
      "juno",
      1,
      HOME,
      [],
    );
    const drawn = ana(first);
    for (const named of [
      { files: ["plans.html"], any: false },
      { files: [], any: true },
      { files: ["plans.html"], any: true },
    ]) {
      const later = readFrom(drawn, "juno", drawn.at, named, []);
      // What the agent read of Home is still a base of its write, the box it saw among it.
      assert.deepStrictEqual(
        readVersions(later, "home.html").map(({ id }) => id),
        ["h0", "h1"],
      );
      assert.deepStrictEqual([...(readSeen(later, "home.html", []) ?? [])].toSorted(), [
        "c:1:0",
        "c:1:1",
      ]);
    }
    // Read first by a glob, then the design listed again: the first reading stands.
    const globbed = ana(
      readFrom(
        readsAfter({
          reads: readsOf(EMPTY_RECORD),
          before: {},
          after: pages(0),
          opening: [],
          open: [],
        }),
        "mira",
        1,
        { files: [], any: true },
        [],
      ),
    );
    const listed = readFrom(globbed, "mira", globbed.at, { files: [], any: true }, []);
    assert.deepStrictEqual([...(readSeen(listed, "home.html", []) ?? [])].toSorted(), [
      "c:1:0",
      "c:1:1",
    ]);
    // Home itself read again: its reading begins there, the box it no longer saw is no base.
    const again = readFrom(drawn, "juno", drawn.at, HOME, []);
    assert.deepStrictEqual(
      readVersions(again, "home.html").map(({ id }) => id),
      ["h1"],
    );
  });
});
