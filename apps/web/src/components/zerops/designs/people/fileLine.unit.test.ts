import { expect, it } from "vite-plus/test";

import {
  fileSaid,
  heardOf,
  mateSaid,
  momentSaid,
  ofSeat,
  pageOffered,
  wentApart,
  type FileHeard,
} from "./fileLine";

const ANA = { kind: "person", id: "ana", name: "Ana" } as const;
const BEN = { kind: "person", id: "ben", name: "Ben" } as const;
/** What Ana told Ben of his work: deleted, or set otherwise after him. */
const went = (
  kind: "gone" | "both",
  label: string,
  id?: string,
  of: "look" | "words" = "look",
) => ({
  file: "home.html",
  of,
  label,
  tag: "div",
  kind,
  ...(kind === "both" ? { after: true as const } : {}),
  ...(id === undefined ? {} : { id }),
  who: [ANA],
  lost: [BEN],
});

// witness: apps/web/src/components/zerops/designs/people/fileLine.ts |     ...(canvas === null || canvas.ids.some((id) => gone.has(id)) →     ...(canvas === null
it("PPL-FILELINE: Who deleted what of mine is said once, in the Mate's words, with the canvas's press where the canvas holds every thing it names to bring back, in whichever order the two came; the canvas alone tells only another happening, a look of mine set otherwise, and a look of a thing the Mate says was deleted is no note of its own; breaks: Ben is offered his move back on a box Ana deleted, beside the line that says she deleted it", () => {
  const mate = [went("gone", "r1", "c:1:4")];
  const back = { ids: ["c:1:4"], backable: true };
  const look = (id: string) => ({
    line: "Ana changed the look of “h2” on Home after you did.",
    ids: [id],
    backable: true,
  });
  const heard = (...steps: ReadonlyArray<Partial<FileHeard>>) =>
    fileSaid(steps.reduce<FileHeard | null>((was, now) => heardOf(was, now), null)!);
  expect([
    // The Mate's word first, then what the canvas holds, and the other way round.
    heard({ mate }, { back }),
    heard({ back }, { mate }),
    // Nothing the canvas can bring back; an older Mate that names no ids.
    heard({ mate }, { back: { ...back, backable: false } }),
    heard({ mate: [went("gone", "r1")] }, { back }),
    // The Mate alone; what the canvas saw deleted alone is the Mate's to tell.
    heard({ mate }),
    heard({ back }),
    // Another happening, a look of another thing set otherwise: both, one press.
    heard({ mate }, { canvas: look("c:1:9") }),
    heard({ mate }, { canvas: look("c:1:9") }, { back }),
    // Her look of the very thing she then deleted: the Mate's line alone.
    heard({ canvas: look("c:1:4") }, { mate }),
    // The canvas alone.
    heard({ canvas: look("c:1:9") }),
  ]).toEqual([
    [{ of: "mate", press: true }],
    [{ of: "mate", press: true }],
    [{ of: "mate", press: false }],
    [{ of: "mate", press: false }],
    [{ of: "mate", press: false }],
    [],
    [
      { of: "mate", press: false },
      { of: "canvas", press: true },
    ],
    [
      { of: "mate", press: true },
      { of: "canvas", press: false },
    ],
    [{ of: "mate", press: false }],
    [{ of: "canvas", press: true }],
  ]);
});

// witness: apps/web/src/components/zerops/designs/people/fileLine.ts | (clash.kind === "gone" || clash.kind === "undone" || clash.after === true) && → (clash.kind === "gone" || clash.kind === "undone" || clash.kind === "since") &&
it("PPL-FILELINESPLIT: Of a file's notes only what went of mine with another's deletion, or was set otherwise after me, waits for what the canvas holds to bring it back; an undo not taken beside it is said as it comes, and neither is lost; breaks: Ben's Not taken back vanishes behind the canvas's offer", () => {
  const ben = { kind: "person", id: "ben" };
  const ana = { kind: "person", id: "ana" };
  const { went, rest } = wentApart(
    [
      { kind: "gone", lost: [ben] },
      { kind: "since", lost: [ben] },
      { kind: "both", lost: [ben] },
      { kind: "gone", lost: [ana] },
      { kind: "both", after: true as const, lost: [ben] },
    ],
    "ben",
  );
  expect([went.map(({ kind }) => kind), rest.map(({ kind }) => kind)]).toEqual([
    ["gone", "both"],
    ["since", "both", "gone"],
  ]);
});

// witness: apps/web/src/components/zerops/designs/people/fileLine.ts |   return clashes.filter((clash) => clash.lost.some(here) || !clash.lost.some(hers)); →   return clashes.filter((clash) => clash.lost.some(hers) || !clash.lost.some(hers));
it("PPL-SEATONLY: What the Mate tells of what Ana did through another of her Mates is said only there: her tab with Mira hears nothing of Fern's deletion of what she changed with Juno, her Juno tab does, and what she did here or anybody else lost is said as ever; breaks: her Mira tab reads that Fern deleted a heading she never touched there, beside the note of it at Juno", () => {
  const ana = (mate?: string) => ({
    kind: "person",
    id: "ana",
    ...(mate === undefined ? {} : { mate }),
  });
  const said = (mate: string) =>
    ofSeat(
      [
        { kind: "gone", lost: [ana("juno")] },
        { kind: "gone", lost: [ana("mira")] },
        { kind: "gone", lost: [ana()] },
        { kind: "gone", lost: [{ kind: "person", id: "ben", mate: "juno" }] },
      ],
      "ana",
      mate,
    ).map(({ lost }) => lost[0]!.mate ?? lost[0]!.id);
  expect([said("mira"), said("juno")]).toEqual([
    ["mira", "ana", "juno"],
    ["juno", "ana", "juno"],
  ]);
});

// witness: apps/web/src/components/zerops/designs/people/fileLine.ts |   mate: [...(was?.mate ?? []), ...(now.mate ?? [])], →   mate: now.mate ?? was?.mate ?? [],
it("PPL-WENTJOINED: Whatever the Mate tells of mine in one file within the moment, in several events, is one note that says all of it: Ana's look of h1, her deletion of k43 and her words, each as what happened; breaks: only the last event is said and Ben never hears that Ana deleted his box", () => {
  const heard = [
    { mate: [went("both", "h1", "c:1:1")] },
    { mate: [went("gone", "k43", "c:1:4"), went("gone", "k43", "c:1:4")] },
    { mate: [went("both", "t320x", "c:1:7", "words")] },
  ].reduce<FileHeard | null>((was, now) => heardOf(was, now), null)!;
  const said = mateSaid("home.html", heard.mate, () => "Home", BEN.id, {
    own: "mira",
    nameOf: () => null,
  });
  expect([fileSaid(heard), said?.line.split("\n").toSorted()]).toEqual([
    [{ of: "mate", press: false }],
    [
      "Ana changed the look of “h1” on Home and the words of Home's text after you did.",
      "Ana deleted “k43”, which you changed.",
    ],
  ]);
});

// witness: apps/web/src/components/zerops/designs/people/fileLine.ts |   return { offers, note: lines.length === 0 ? null : lines.join("\n") }; →   return { offers, note: lines.length === 0 ? null : lines.at(-1)! };
it("PPL-MOMENTSAID: Whatever of mine the Mate tells went within a moment, over any number of files, in one event or in several close together, is said together: each file's line in one note (several things in one file said as one file's note says them), and where the canvas holds what brings a file's things back, an offer for each file; one file alone is said as before; breaks: the line of one file takes the other's place, and k231 with Ben's words in it is never named", () => {
  const ben = { own: "mira", nameOf: () => null };
  const pages: Record<string, string> = { "plans.html": "Plans", "s170.html": "Screen 170" };
  const at = (file: string, clash: ReturnType<typeof went>) => ({ ...clash, file });
  /** The moment as the files' events come into it, one by one. */
  const moment = (...events: ReadonlyArray<ReadonlyArray<ReturnType<typeof went>>>) => {
    const files = new Map<string, FileHeard>();
    for (const event of events)
      for (const file of new Set(event.map((clash) => clash.file)))
        files.set(
          file,
          heardOf(files.get(file) ?? null, { mate: event.filter((one) => one.file === file) }),
        );
    return files;
  };
  const said = (files: ReadonlyMap<string, FileHeard>, backable: ReadonlySet<string> = new Set()) =>
    momentSaid(files, {
      mate: (file) =>
        mateSaid(file, files.get(file)!.mate, (one) => pages[one] ?? one, BEN.id, ben)?.line ??
        null,
      offers: (file, of) => of === "mate" && backable.has(file),
    });
  const k231 = at("plans.html", went("gone", "k231", "c:1:2", "words"));
  const k261 = at("s170.html", went("gone", "k261", "c:2:5"));
  const k262 = at("s170.html", went("gone", "k262", "c:2:6"));
  const names = (note: string | null) =>
    ["k231", "k261", "k262"].filter((one) => note?.includes(`“${one}”`) === true);
  // Two files in one event; the same two in two events 300 ms apart; three things in two files.
  expect(names(said(moment([k231, k261])).note)).toEqual(["k231", "k261"]);
  expect(names(said(moment([k231], [k261])).note)).toEqual(["k231", "k261"]);
  expect(names(said(moment([k231], [k261, k262])).note)).toEqual(["k231", "k261", "k262"]);
  // Where the canvas holds what brings both back: an offer for each, nothing said beside them.
  const held = new Map(
    [...moment([k231, k261])].map(([file, heard]) => [
      file,
      heardOf(heard, {
        back: {
          ids: heard.mate.flatMap(({ id }) => (id === undefined ? [] : [id])),
          backable: true,
        },
      }),
    ]),
  );
  expect(said(held, new Set(["plans.html", "s170.html"]))).toEqual({
    offers: [
      { file: "plans.html", of: "mate" },
      { file: "s170.html", of: "mate" },
    ],
    note: null,
  });
  // One file alone: the note is that file's line, as before.
  const one = moment([k261, k262]);
  expect(said(one).note).toBe(
    mateSaid("s170.html", one.get("s170.html")!.mate, (file) => pages[file]!, BEN.id, ben)?.line,
  );
});

// witness: apps/web/src/components/zerops/designs/people/fileLine.ts |   return ids.length === deletions.length ? [...new Set(ids)] : null; →   return [...new Set(ids)];
it("PPL-NOTEDELETED: The Mate's note that Ana deleted things of mine names them by their ids, for it to go once they all stand again; a note that tells something else too, or a thing named by no id, names none and stays until I answer it; breaks: Ben's note goes while a box the Mate named no id of is still gone", () => {
  const deleted = (...clashes: ReadonlyArray<ReturnType<typeof went>>) =>
    mateSaid("home.html", clashes, () => "Home", BEN.id, { own: "mira", nameOf: () => null })?.words
      .deleted;
  expect([
    deleted(went("gone", "w127", "c:1:4"), went("gone", "k43", "c:1:5")),
    deleted(went("gone", "w127", "c:1:4"), went("both", "t320x", "c:1:7", "words")),
    deleted(went("gone", "w127", "c:1:4"), went("gone", "k43")),
  ]).toEqual([["c:1:4", "c:1:5"], undefined, undefined]);
});

// witness: apps/web/src/components/zerops/designs/people/fileLine.ts |     if (words.offered?.has(file) === true) continue; →     if (false) continue;
it("PPL-PAGEONELINE: Ana's page is deleted while she writes in it and she is offered it back with her words: what her Mate says of the page's going is that same line, said no more beside it, while a line of another page in the same moment is said; breaks: two bars say the one fact, the offer and the Mate's line under it", () => {
  const ben = { own: "mira", nameOf: () => null };
  const pages: Record<string, string> = { "home-2.html": "Home 2", "plans.html": "Plans" };
  const gone = { ...went("gone", "k231", "c:1:2", "words"), file: "home-2.html" };
  const other = { ...went("gone", "k261", "c:2:5"), file: "plans.html" };
  const moment = new Map<string, FileHeard>([
    ["home-2.html", heardOf(null, { mate: [gone] })],
    ["plans.html", heardOf(null, { mate: [other] })],
  ]);
  const offered = pageOffered(
    [
      { change: { file: "home-2.html", theirs: "", mine: "<title>Home 2</title>" } },
      // Brought back beside a new page under its name: that page stands, its line is its own.
      { change: { file: "plans.html", theirs: "", mine: "<title>Plans</title>" } },
      { change: { file: "cart.html", theirs: "<p>Theirs</p>", mine: "<p>Mine</p>" } },
    ],
    new Map([["plans.html", {}]]),
  );
  const said = momentSaid(moment, {
    offered,
    mate: (file) =>
      mateSaid(file, moment.get(file)!.mate, (one) => pages[one] ?? one, BEN.id, ben)?.line ?? null,
    offers: () => false,
  });
  expect([
    [...offered],
    ["k231", "k261"].filter((one) => said.note?.includes(`“${one}”`) === true),
  ]).toEqual([["home-2.html"], ["k261"]]);
});
