import { expect, it } from "vite-plus/test";
import { AtomRegistry } from "effect/reactivity";
import { graceOver } from "../__fixtures__/account.ts";
import { makeAccountStore } from "../store.ts";
import { mateDesign } from "../projections/mateDesign.ts";
import { commitDesignAnswer, makeMateDesignSink } from "./mateDesign.ts";

const key = { environmentId: "mate", path: "app/design/checkout" };
const file = (name: string, revision: string, text = `<title>${name}</title>`) => ({
  file: name,
  revision,
  text,
  ids: [] as ReadonlyArray<string>,
});
const asset = (name: string, revision: string, url: string) => ({ file: name, revision, url });

function rig() {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const sink = makeMateDesignSink({ store, key });
  sink.session();
  sink.event({
    _tag: "snapshot",
    version: 1,
    seat: "juno",
    clock: 0,
    path: key.path,
    files: [file("home.html", "h1"), file("cart.html", "c1"), file("theme.css", "t1")],
    assets: [asset("assets/hero.png", "a1", "/api/assets/one")],
    skipped: [],
  });
  return {
    store,
    sink,
    read: () => registry.get(store.data.project(mateDesign, key)),
    dispose: () => registry.dispose(),
  };
}

// witness: packages/client-runtime/src/data/adapters/mateDesign.ts |   return held !== undefined && toldAlready(held, text) ? held : text; →   return text;
it("AD-DESIGNKEEPS: A change to one screen of a design keeps every other screen's file as the same object, so only that screen is drawn again", () => {
  const r = rig();
  try {
    const before = r.read();
    r.sink.event({
      _tag: "changed",
      version: 2,
      seat: "juno",
      clock: 0,
      files: [file("cart.html", "c2")],
      assets: [],
      removed: [],
    });
    const after = r.read();
    expect(after.files.get("cart.html")?.revision).toBe("c2");
    expect(after.files.get("home.html")).toBe(before.files.get("home.html"));
    expect(after.files.get("theme.css")).toBe(before.files.get("theme.css"));
    // A later snapshot naming the same revisions keeps them too, and drops what it no longer names.
    r.sink.event({
      _tag: "snapshot",
      version: 3,
      seat: "juno",
      clock: 0,
      path: key.path,
      files: [file("home.html", "h1"), file("cart.html", "c2")],
      assets: [],
      skipped: [],
    });
    expect(r.read().files.get("home.html")).toBe(before.files.get("home.html"));
    expect(r.read().files.get("cart.html")).toBe(after.files.get("cart.html"));
    expect([...r.read().files.keys()]).toEqual(["home.html", "cart.html"]);
  } finally {
    r.dispose();
  }
});

// witness: packages/client-runtime/src/data/adapters/mateDesign.ts | held !== undefined && toldAlready(held, text) ? held : text; → held !== undefined && held.revision === text.revision ? held : text;;
it("AD-DESIGNREMADE: A page made again as it was, told while this browser was away, comes with its new elements, though its text stands; breaks: Ana comes back, types on Home, and her words go back to what stood, each word she types naming an element that is gone", () => {
  const r = rig();
  try {
    const made = { ...file("home.html", "h1"), ids: ["s:mira:3:0"] };
    r.sink.event({
      _tag: "snapshot",
      version: 2,
      seat: "juno",
      clock: 3,
      path: key.path,
      files: [made, file("cart.html", "c1"), file("theme.css", "t1")],
      assets: [],
      skipped: [],
    });
    expect(r.read().files.get("home.html")?.ids).toEqual(made.ids);
  } finally {
    r.dispose();
  }
});

// witness: packages/client-runtime/src/data/adapters/mateDesign.ts |         : ([seat, held.get(seat) ?? "", clocks] as const); →         : ([seat, held.get(seat) ?? ""] as const);
it("AD-DESIGNLETGO: A file whose Mate says beside what it holds the steps it let go is read with both in its holds, per seat, so a canvas drops what was let go; a seat with only let-go steps is named too; breaks: Ana's canvas never hears that Juno let Ben's colour go, and shows it over Juno's page for good", () => {
  const r = rig();
  try {
    r.sink.event({
      _tag: "changed",
      version: 2,
      seat: "juno",
      clock: 4,
      files: [
        {
          ...file("theme.css", "t2"),
          holds: [["juno.a", "1-3"]],
          letGo: [
            ["juno.a", "4"],
            ["mira.b", "7-8"],
          ],
        },
      ],
      assets: [],
      removed: [],
    });
    expect(r.read().files.get("theme.css")?.holds).toEqual([
      ["juno.a", "1-3", "4"],
      ["mira.b", "", "7-8"],
    ]);
  } finally {
    r.dispose();
  }
});

// witness: packages/client-runtime/src/data/adapters/mateDesign.ts | if (fact?.content.kind !== "value") return; → if (fact?.content.kind === "value") return;
it("AD-DESIGNOWN: The person's own edit shows as soon as the Mate answers it, a change to another screen never undoes it, and the stream repeating it draws nothing again", () => {
  const r = rig();
  try {
    commitDesignAnswer(r.store, key, {
      _tag: "changed",
      version: 4,
      files: [file("home.html", "h2", "<title>Home</title><p>new</p>")],
      assets: [],
      removed: [],
    });
    const written = r.read().files.get("home.html");
    expect(written?.revision).toBe("h2");
    r.sink.event({
      _tag: "changed",
      version: 5,
      seat: "juno",
      clock: 0,
      files: [file("cart.html", "c2")],
      assets: [],
      removed: [],
    });
    expect(r.read().files.get("home.html")).toBe(written);
    const shown = r.read();
    r.sink.event({
      _tag: "changed",
      version: 6,
      seat: "juno",
      clock: 0,
      files: [file("home.html", "h2", "<title>Home</title><p>new</p>")],
      assets: [],
      removed: [],
    });
    expect(r.read().files).toBe(shown.files);
  } finally {
    r.dispose();
  }
});

// witness: packages/client-runtime/src/data/projections/mateDesign.ts | return beingMade(read, key) ? nothing("live") : nothing("gone", fact.value); → return beingMade(read, key) ? nothing("live") : nothing("live", fact.value);
it("AD-DESIGNGONE: A design whose folder is gone reads as gone with no screens, and shows its screens again when the folder returns", () => {
  const r = rig();
  try {
    r.sink.event({ _tag: "gone", version: 0 });
    expect(r.read().state).toBe("gone");
    expect(r.read().files.size).toBe(0);
    r.sink.event({
      _tag: "snapshot",
      version: 7,
      seat: "juno",
      clock: 0,
      path: key.path,
      files: [file("home.html", "h3")],
      assets: [],
      skipped: [],
    });
    expect(r.read().state).toBe("live");
    expect([...r.read().files.keys()]).toEqual(["home.html"]);
  } finally {
    r.dispose();
  }
});

// witness: packages/client-runtime/src/data/adapters/mateDesign.ts | ? readManifest(held.files.get(MANIFEST_FILE)?.text ?? null).name → ? null
it("AD-DESIGNWHOGONE: A design deleted while I have it open keeps the name it was called by, who deleted it and what brings it back; breaks: it goes from under me without a word, or comes back under its folder's name", () => {
  const r = rig();
  try {
    const manifest = file("design.json", "m1", JSON.stringify({ name: "Saturday invite" }));
    r.sink.event({
      _tag: "changed",
      version: 8,
      seat: "juno",
      clock: 0,
      files: [manifest],
      assets: [],
      removed: [],
    });
    const by = [{ kind: "person", id: "ana", name: "Ana" }] as const;
    const back = "a".repeat(40);
    r.sink.event({ _tag: "gone", version: 0, by, back });
    expect(r.read().gone).toMatchObject({ called: "Saturday invite", by, back });
    r.sink.event({ _tag: "gone", version: 0 });
    expect(r.read().gone).toMatchObject({ called: "Saturday invite", back });
  } finally {
    r.dispose();
  }
});

// witness: packages/client-runtime/src/data/projections/mateDesign.ts | state: liveOrHeld(stream) ? "live" : "away", → state: "live",
it("AD-DESIGNAWAY: A design whose Mate is not connected keeps its screens and says it is away; a refusal withholds them", () => {
  const r = rig();
  try {
    r.sink.lost({ outcome: "transient", message: "The Mate's socket is not connected." });
    for (const input of graceOver(r.store.state())) r.store.dispatch(input);
    expect(r.read().state).toBe("away");
    expect(r.read().files.get("home.html")?.revision).toBe("h1");
    r.sink.session();
    r.sink.lost({ outcome: "definitive-refusal", message: "No design here." });
    expect(r.read().state).toBe("refused");
    expect(r.read().files.size).toBe(0);
  } finally {
    r.dispose();
  }
});

// witness: packages/client-runtime/src/data/adapters/mateDesign.ts | held !== undefined && held.revision === next.revision && held.url === next.url ? held : next; → held !== undefined && held.revision === next.revision ? held : next;
it("AD-DESIGNASSET: A picture's renewed address replaces the one that lapses, though the picture did not change", () => {
  const r = rig();
  try {
    r.sink.event({
      _tag: "changed",
      version: 9,
      seat: "juno",
      clock: 0,
      files: [],
      assets: [asset("assets/hero.png", "a1", "/api/assets/two")],
      removed: [],
    });
    expect(r.read().assets.get("assets/hero.png")?.url).toBe("/api/assets/two");
  } finally {
    r.dispose();
  }
});

// witness: packages/client-runtime/src/data/adapters/mateDesign.ts | if ((versions.get(file) ?? floor) > event.version) return false; → if (versions.get(file) === -2) return false;
it("AD-DESIGNORDER: What the Mate shows of a design is taken per file by the number of the state it was read at: an older answer never replaces a newer change, of that file only, a file removed later is not brought back by an older answer, the Mate's counter never goes back, and a snapshot of a Mate started again begins anew", () => {
  const r = rig();
  try {
    const changed = (
      version: number,
      over: Partial<Extract<Parameters<typeof r.sink.event>[0], { _tag: "changed" }>> = {},
    ) =>
      r.sink.event({
        _tag: "changed",
        version,
        seat: "juno",
        clock: 0,
        files: [],
        assets: [],
        removed: [],
        ...over,
      });
    const answer = (version: number, files: ReadonlyArray<ReturnType<typeof file>>) =>
      commitDesignAnswer(r.store, key, {
        _tag: "changed",
        version,
        files,
        assets: [],
        removed: [],
      });
    changed(7, { files: [file("cart.html", "c7")] });
    answer(6, [file("cart.html", "c6"), file("home.html", "h6")]);
    expect(r.read().files.get("cart.html")?.revision).toBe("c7");
    expect(r.read().files.get("home.html")?.revision).toBe("h6");
    changed(8, { removed: ["theme.css"] });
    answer(7, [file("theme.css", "t7")]);
    expect(r.read().files.has("theme.css")).toBe(false);
    changed(9, { clock: 5 });
    changed(10, { clock: 3 });
    expect(r.read().order?.clock).toBe(5);
    r.sink.event({
      _tag: "changed",
      version: 11,
      seat: "juno",
      clock: 3,
      files: [file("cart.html", "c11")],
      assets: [],
      removed: [],
    });
    expect(r.read().files.get("cart.html")?.revision).toBe("c11");
    r.sink.session();
    r.sink.event({
      _tag: "snapshot",
      version: 1,
      seat: "juno",
      clock: 0,
      path: key.path,
      files: [file("cart.html", "c1")],
      assets: [],
      skipped: [],
    });
    expect(r.read().files.get("cart.html")?.revision).toBe("c1");
    // A snapshot is the whole design at its number: an older answer brings back nothing it lacks.
    r.sink.session();
    r.sink.event({
      _tag: "snapshot",
      version: 9,
      seat: "juno",
      clock: 0,
      path: key.path,
      files: [file("cart.html", "c9")],
      assets: [],
      skipped: [],
    });
    answer(6, [file("plans.html", "p6")]);
    expect(r.read().files.has("plans.html")).toBe(false);
    changed(10, { files: [file("plans.html", "p10")] });
    expect(r.read().files.get("plans.html")?.revision).toBe("p10");
  } finally {
    r.dispose();
  }
});

// witness: packages/client-runtime/src/data/adapters/mateDesign.ts |         removedBy.delete(file.file); →         void file;
it("AD-REMOVEDBY: Who took a screen away is read with the design as the change said it, for the canvas to name, until the screen stands again; an older Mate's removal names nobody; breaks: Home brought back still reads as taken away by Ana", () => {
  const ana = { kind: "person", id: "ana", name: "Ana" } as const;
  const { sink, read, dispose } = rig();
  const change = (version: number, more: Record<string, unknown>) =>
    sink.event({
      _tag: "changed",
      version,
      seat: "juno",
      clock: 0,
      files: [],
      assets: [],
      removed: [],
      ...more,
    });
  change(2, {
    removed: ["home.html"],
    removedBy: [{ file: "home.html", by: "project", who: [ana] }],
  });
  expect([...read().removedBy]).toEqual([["home.html", { by: "project", who: [ana] }]]);
  change(3, { files: [file("home.html", "h2")] });
  expect([...read().removedBy]).toEqual([]);
  change(4, { removed: ["home.html"] });
  expect([...read().removedBy]).toEqual([]);
  dispose();
});
