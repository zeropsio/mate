import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import * as Stream from "effect/Stream";
import type { DesignClash, Principal } from "@t3tools/contracts";

import { AssetSigningKey } from "../../assets/AssetSigningKey.ts";
import { DesignCopies, layer as copiesLayer } from "../../spi/designCopies.ts";
import * as VcsProcess from "../../vcs/VcsProcess.ts";
import { makeDesignDisk } from "./designDisk.ts";
import { revisionOf } from "./designFiles.ts";
import { designLooksIn } from "./designLooks.ts";
import * as Link from "./designLink.ts";
import * as Designs from "./Designs.ts";
import * as Project from "./ProjectDesigns.ts";

const ANA = { kind: "person", id: "u-ana", name: "Ana" } as const;
const page = (body: string) =>
  `<!doctype html>\n<html>\n<head><title>Home</title></head>\n<body class="relative w-[1280px] h-[900px] bg-white">\n${body}</body>\n</html>\n`;
const GIT_ENV = {
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@t",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@t",
};

const layer = Layer.mergeAll(
  VcsProcess.layer.pipe(Layer.provideMerge(NodeServices.layer)),
  Layer.succeed(AssetSigningKey, { get: Effect.succeed(new Uint8Array(32)) }),
);

/**
 * Juno, a Mate whose project's repository is a bare one beside it: its designs and Ana's canvas of
 * Shop, its pages Ana's and saved.
 */
const juno = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const vcs = yield* VcsProcess.VcsProcess;
  const root = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
  const git = (cwd: string, ...args: ReadonlyArray<string>) =>
    vcs.run({ operation: "test", command: "git", args, cwd, env: { ...process.env, ...GIT_ENV } });
  yield* git(root, "init", "-q", "--bare", "-b", "main", "hq.git");
  yield* git(root, "init", "-q", "-b", "main", "seed");
  yield* fs.writeFileString(`${root}/seed/README.md`, "x\n");
  yield* git(`${root}/seed`, "add", ".");
  yield* git(`${root}/seed`, "commit", "-q", "-m", "first");
  yield* git(`${root}/seed`, "push", "-q", `${root}/hq.git`, "main");
  const ws = `${root}/Juno`;
  const link = Context.get(yield* Layer.build(Link.layer), Link.DesignLink);
  const disk = yield* makeDesignDisk;
  const project = yield* Project.make({
    home: `${ws}/app-designs`,
    state: `${ws}/state`,
    disk,
    link,
    agentDrew: () => Effect.void,
    mate: Effect.succeed({ kind: "mate", id: "id-Juno", name: "Juno" } as const),
    hq: {
      changes: Effect.succeed({ drafts: [], landings: [] }),
      standing: () => Effect.succeed("working"),
      open: ({ branch }: { readonly branch: string }) =>
        Effect.succeed({ _tag: "opened", number: 8, branch, joined: true }),
      close: () => Effect.void,
      handOverAgain: () => Effect.succeed(true),
    },
    branchOf: () => Effect.succeed(null),
    askOf: () => Effect.succeed({ by: "person" as const }),
    remote: () =>
      Effect.succeed({ _tag: "remote", remote: { url: `${root}/hq.git`, env: {} } } as const),
  } as unknown as Parameters<typeof Project.make>[0]);
  const copies = Context.get(yield* Layer.build(copiesLayer), DesignCopies);
  const designs = yield* Designs.make({
    root: ws,
    disk,
    copies: Effect.succeed([]),
    settled: Stream.never,
    guide: Effect.succeed("x"),
    drawing: Stream.never,
    project: { home: "app-designs", designs: project, link },
  } as unknown as Parameters<typeof Designs.make>[0]).pipe(
    Effect.provideService(DesignCopies, copies),
  );
  yield* project.ready;
  // What Ana's canvas is told of what did not stand of hers.
  const clashes: Array<DesignClash> = [];
  // Each page as her canvas was last shown it.
  const shown = new Map<
    string,
    { readonly text: string; readonly revision: string; readonly ids: ReadonlyArray<string> }
  >();
  const heard: Array<() => void> = [];
  yield* Effect.forkScoped(
    Stream.runForEach(designs.subscribe(PATH), (event) =>
      Effect.sync(() => {
        for (const file of (event as { readonly files?: ReadonlyArray<never> }).files ?? []) {
          const one = file as {
            readonly file: string;
            readonly text?: string;
            readonly revision: string;
            readonly ids?: ReadonlyArray<string>;
          };
          if (one.text !== undefined)
            shown.set(one.file, { text: one.text, revision: one.revision, ids: one.ids ?? [] });
        }
        if (event._tag !== "changed" || event.clashes === undefined) return;
        clashes.push(...event.clashes);
        for (const done of heard.splice(0)) done();
      }),
    ),
  );
  /** Until Ana's canvas was told of `file`. */
  const toldOf = (file: string) =>
    Effect.callback<void>((resume) => {
      const look = () => {
        if (clashes.some((one) => one.file === file)) resume(Effect.void);
        else heard.push(look);
      };
      look();
    });
  /** A conversation's words, by whom; its copies are made before them. `steer`: into its turn. */
  const words = (conversation: string, text: string, whose: Principal | undefined, steer = false) =>
    Effect.flatMap(copies.answer, (answer) =>
      answer!
        .beforeWords(conversation, text, steer, whose)
        .pipe(Effect.flatMap(({ text, said }) => Effect.as(said, text))),
    );
  /** A conversation's agent writes `file` whole in its copy, then its turn ends. */
  const writes = (conversation: string, files: Readonly<Record<string, string>>) =>
    Effect.gen(function* () {
      const copy = `${ws}/app-designs/.drawing/${conversation}/design/shop`;
      for (const [file, text] of Object.entries(files))
        yield* fs.writeFileString(`${copy}/${file}`, text);
      yield* project.turnEnded(conversation);
    });
  yield* designs.write(
    {
      path: PATH,
      edits: [
        { file: "design.json", base: null, text: manifest(["p0.html", "q0.html", "r0.html"]) },
        { file: "p0.html", base: null, text: page('<div class="box">Her box</div>\n') },
        { file: "q0.html", base: null, text: page('<div class="card">Her card</div>\n') },
        { file: "r0.html", base: null, text: page('<p class="note">Her note</p>\n') },
      ],
    } as never,
    ANA as never,
  );
  let last: string | null = null;
  /** Until Shop is saved again: a page saved is no page of one conversation's alone. */
  const saved = designs.list.pipe(
    Stream.filterMap(({ designs: all }) => {
      const at = all.find(({ path }) => path === PATH)?.saved;
      return at?._tag === "saved" && at.at !== null && at.at !== last
        ? Result.succeed(at.at)
        : Result.failVoid;
    }),
    Stream.runHead,
    Effect.map((at) => {
      last = Option.getOrNull(at);
    }),
  );
  yield* saved;
  return { words, writes, toldOf, saved, clashes, ws, designs, shown, project };
});

const PATH = "app-designs/design/shop";
const manifest = (screens: ReadonlyArray<string>) =>
  `${JSON.stringify({ name: "Shop", pages: [{ name: "Main", screens }] })}\n`;
const AS_ANA = { kind: "person", subject: "zerops-user:u-ana" } as const;
const AS_BEN = { kind: "person", subject: "zerops-user:u-ben" } as const;

const DESIGN = (ws: string) => `${ws}/app-designs/design/shop`;

/**
 * Ana types into her card on q0.html; Juno's agent (c2, asked by Ben) writes q0.html whole straight
 * into the design's folder, from its own head. `look`: when it showed q0 whole in its copy, if at
 * all.
 */
const play = (look: "none" | "after" | "before") =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const mate = yield* juno;
    const typed = Effect.gen(function* () {
      const text = yield* fs.readFileString(`${DESIGN(mate.ws)}/q0.html`);
      yield* mate.designs.write(
        {
          path: PATH,
          edits: [
            {
              file: "q0.html",
              base: revisionOf(new TextEncoder().encode(text)),
              text: text.replace("Her card", "Her card, typed"),
            },
          ],
        } as never,
        ANA as never,
      );
      yield* Effect.sleep("800 millis");
    });
    const shownWhole = mate.project.callEnded(
      "c2",
      new Map([
        [
          "shop",
          { named: ["q0.html"], whole: ["q0.html"], wholeAny: false, part: [], partAny: false },
        ],
      ]),
    );
    if (look !== "before") yield* typed;
    yield* mate.words("c2", "Redo app-designs/design/shop q0", AS_BEN);
    if (look === "after") yield* shownWhole;
    if (look === "before") {
      yield* shownWhole;
      yield* typed;
    }
    yield* fs.writeFileString(
      `${DESIGN(mate.ws)}/q0.html`,
      page('<h1 class="card">Card two</h1>\n'),
    );
    yield* Effect.sleep("1500 millis");
    yield* mate.project.turnEnded("c2");
    yield* Effect.sleep("1200 millis");
    const next = yield* mate.words("c2", "Go on with app-designs/design/shop", AS_BEN);
    return {
      typed: (yield* fs.readFileString(`${DESIGN(mate.ws)}/q0.html`)).includes("Her card, typed"),
      told: mate.clashes
        .filter(({ file }) => file === "q0.html")
        .map(
          ({ kind, who, lost }) =>
            `${kind} ${who.map(({ name }) => name).join("+")}>${lost.map(({ name }) => name).join("+")}`,
        ),
      agent: next.includes("did not go in"),
    };
  }).pipe(Effect.scoped);

/** An agent writes its own page, made in its copy and untouched since, whole into the folder. */
const ownPage = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const mate = yield* juno;
  yield* mate.words("c1", "Add a page to app-designs/design/shop", AS_ANA);
  yield* mate.writes("c1", {
    "n1.html": page("<h1>New one</h1>\n"),
    "design.json": manifest(["p0.html", "q0.html", "r0.html", "n1.html"]),
  });
  yield* Effect.sleep("1200 millis");
  yield* mate.words("c1", "Change the new page in app-designs/design/shop", AS_ANA);
  yield* fs.writeFileString(`${DESIGN(mate.ws)}/n1.html`, page("<h1>New two</h1>\n"));
  yield* Effect.sleep("1500 millis");
  yield* mate.project.turnEnded("c1");
  yield* Effect.sleep("1200 millis");
  const next = yield* mate.words("c1", "Go on with app-designs/design/shop", AS_ANA);
  return [
    (yield* fs.readFileString(`${DESIGN(mate.ws)}/n1.html`)).includes("New two"),
    mate.clashes.length,
    next.includes("did not go in"),
  ];
}).pipe(Effect.scoped);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts | atWork.get(conversation)?.shown.get(name)?.get(file) ?? -1, → atWork.get(conversation)?.shown.get(name)?.get(file) ?? Infinity,
it.live(
  "DG-FOLDERUNREAD: Ana types into her card; an agent whose turn began after that writes the page whole straight into the design's folder without having shown it whole: her words stand, what it wrote is kept beside them on her canvas, and it hears at its next words that part of its write did not go in; having shown it whole in its copy after her typing, its write stands and she is told her card went; having shown it whole before her typing, her words stand; its own page, made in its copy and touched by nobody since, is taken as written, nothing kept out or told; breaks: an agent's whole write from its own head takes away words a person typed before its turn began, as if its words had been a look at them",
  () =>
    Effect.gen(function* () {
      const none = yield* play("none");
      const after = yield* play("after");
      const before = yield* play("before");
      const own = yield* ownPage;
      assert.deepStrictEqual(
        [
          own,
          [none.typed, none.told, none.agent],
          [after.typed, after.told],
          [before.typed, before.told],
        ],
        [
          [true, 0, false],
          [true, ["both Ana>Juno"], true],
          [false, ["gone Juno>Ana"]],
          [true, ["both Ana>Juno"]],
        ],
      );
    }).pipe(Effect.provide(layer)),
  180_000,
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |           wroteHere.add(file); →           knownAt[file] = was.at; wroteHere.add(file);
it.live(
  "DG-OWNWRITENOLOOK: Ana types into her card; an agent whose turn began after that, never having shown the page whole, writes it in its copy, then whole into the design's folder, then into the folder in two halves, then whole again: her words stand through every write; its own earlier write is no reading of what she typed; breaks: the agent's second write is judged as a change of what it wrote itself and takes her words, nobody told",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const mate = yield* juno;
      const text = yield* fs.readFileString(`${DESIGN(mate.ws)}/q0.html`);
      yield* mate.designs.write(
        {
          path: PATH,
          edits: [
            {
              file: "q0.html",
              base: revisionOf(new TextEncoder().encode(text)),
              text: text.replace("Her card", "Her card, typed"),
            },
          ],
        } as never,
        ANA as never,
      );
      yield* Effect.sleep("800 millis");
      yield* mate.words("c2", "Redo app-designs/design/shop q0", AS_BEN);
      const typed = Effect.map(fs.readFileString(`${DESIGN(mate.ws)}/q0.html`), (one) =>
        one.includes("Her card, typed"),
      );
      const ends: Array<boolean> = [];
      // A write in place fires no folder watch on every system: the folder is looked at once more.
      const looked = Effect.gen(function* () {
        yield* Effect.sleep("300 millis");
        yield* fs.writeFileString(`${DESIGN(mate.ws)}/poke.txt`, "x");
        yield* fs.remove(`${DESIGN(mate.ws)}/poke.txt`);
        yield* Effect.sleep("600 millis");
        // Its call's end: a write from its head, nothing changed where it stood.
        yield* mate.project.callEnded(
          "c2",
          new Map([
            ["shop", { named: ["q0.html"], whole: [], wholeAny: false, part: [], partAny: false }],
          ]),
        );
        yield* Effect.sleep("1200 millis");
        return yield* typed;
      });
      // In its copy.
      yield* fs.writeFileString(
        `${mate.ws}/app-designs/.drawing/c2/design/shop/q0.html`,
        page('<h1 class="card">Card one</h1>\n'),
      );
      yield* Effect.sleep("1500 millis");
      ends.push(yield* typed);
      // Whole into the folder.
      yield* fs.writeFileString(
        `${DESIGN(mate.ws)}/q0.html`,
        page('<h1 class="card">Card two</h1>\n'),
      );
      ends.push(yield* looked);
      // In two halves into the folder.
      const halves = page('<h1 class="card">Card three</h1>\n');
      const cut = halves.indexOf('class="card"') + 4;
      const file = yield* fs.open(`${DESIGN(mate.ws)}/q0.html`, { flag: "w" });
      yield* file.write(new TextEncoder().encode(halves.slice(0, cut)));
      yield* file.sync;
      yield* Effect.sleep("60 millis");
      yield* file.write(new TextEncoder().encode(halves.slice(cut)));
      yield* file.sync;
      ends.push(yield* looked);
      // Whole again.
      yield* fs.writeFileString(
        `${DESIGN(mate.ws)}/q0.html`,
        page('<h1 class="card">Card four</h1>\n'),
      );
      ends.push(yield* looked);
      yield* mate.project.turnEnded("c2");
      yield* Effect.sleep("1200 millis");
      ends.push(yield* typed);
      assert.deepStrictEqual(ends, [true, true, true, true, true]);
    }).pipe(Effect.scoped, Effect.provide(layer)),
  60_000,
);

/**
 * Ana types into her card; Juno's agent c2 (asked by Ben), shown the page in part only, edits a line
 * of its copy, then changes the page in the design's folder: `how` (a script that reads it and takes
 * her card out, `sed -i` on her words, or a whole `cat >` from its head), its call's end naming it.
 * `other`: a second conversation at work that named the design too.
 */
const inPlace = (how: "script" | "sed" | "whole", other = false) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const mate = yield* juno;
    const folder = DESIGN(mate.ws);
    const text = yield* fs.readFileString(`${folder}/q0.html`);
    yield* mate.designs.write(
      {
        path: PATH,
        edits: [
          {
            file: "q0.html",
            base: revisionOf(new TextEncoder().encode(text)),
            text: text.replace("Her card", "Her card, typed"),
          },
        ],
      } as never,
      ANA as never,
    );
    yield* Effect.sleep("800 millis");
    yield* mate.words("c2", "Redo app-designs/design/shop q0", AS_BEN);
    if (other) yield* mate.words("c3", "Look at app-designs/design/shop q0", AS_BEN);
    // A partial read of the page.
    yield* mate.project.callEnded(
      "c2",
      new Map([
        [
          "shop",
          { named: ["q0.html"], whole: [], wholeAny: false, part: ["q0.html"], partAny: false },
        ],
      ]),
    );
    // An edit of one line of its copy.
    const copy = `${mate.ws}/app-designs/.drawing/c2/design/shop/q0.html`;
    const own = yield* fs.readFileString(copy);
    yield* fs.writeFileString(copy, own.replace("</body>", "<p>A note</p>\n</body>"));
    yield* Effect.sleep("1200 millis");
    const now = yield* fs.readFileString(`${folder}/q0.html`);
    const shell =
      how === "script"
        ? `python3 - <<'E'\nimport pathlib\np=pathlib.Path('${folder}/q0.html')\nt=p.read_text()\nassert t.count('Her card')==1\np.write_text(t.replace('<div class="card">Her card, typed</div>',''))\nE`
        : how === "sed"
          ? `sed -i 's/Her card, typed/Our card/' ${folder}/q0.html`
          : `cat > ${folder}/q0.html <<'E'\nx\nE`;
    const after =
      how === "script"
        ? now.replace('<div class="card">Her card, typed</div>\n', "")
        : how === "sed"
          ? now.replace("Her card, typed", "Our card")
          : page('<h1 class="card">Card two</h1>\n');
    yield* fs.writeFileString(`${folder}/q0.html`, after);
    yield* fs.writeFileString(`${folder}/poke.txt`, "x");
    yield* fs.remove(`${folder}/poke.txt`);
    yield* Effect.sleep("1200 millis");
    yield* mate.project.callEnded(
      "c2",
      designLooksIn({ shell, cwd: folder, read: [], edited: [], written: [] }, undefined, undefined)
        .looks,
    );
    yield* Effect.sleep("1500 millis");
    yield* mate.project.turnEnded("c2");
    if (other) yield* mate.project.turnEnded("c3");
    yield* Effect.sleep("1200 millis");
    const next = yield* mate.words("c2", "Go on with app-designs/design/shop", AS_BEN);
    const page2 = yield* fs.readFileString(`${folder}/q0.html`);
    return {
      hers: page2.includes("Her card, typed"),
      told: mate.clashes
        .filter(({ file, lost }) => file === "q0.html" && lost.some(({ name }) => name === "Ana"))
        .map(({ kind, who }) => `${kind} ${who.map(({ name }) => name).join("+")}`),
      agent: next.includes("did not go in"),
    };
  }).pipe(Effect.scoped);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |         writer === undefined ? -1 : inPlace.has(there) ? record.clock : writer.saw(there); →         writer === undefined ? -1 : writer.saw(there);
it.live(
  "DG-FOLDERCHANGED: Ana types into her card; an agent shown the page in part only, after an edit of its copy, changes the page in the design's folder in place: a script that reads it and takes her card out, or `sed -i` on her words: what it took or changed goes and she is told by Juno; also with another conversation at work on the design; a whole write from its head beside it keeps her words and the agent hears its write did not all go in; breaks: an agent's script takes a heading out of the page it read and the heading stands again seconds later, no step made, the agent told nothing",
  () =>
    Effect.gen(function* () {
      const script = yield* inPlace("script");
      const sed = yield* inPlace("sed");
      const two = yield* inPlace("script", true);
      const whole = yield* inPlace("whole");
      assert.deepStrictEqual(
        [script, sed, two, [whole.hers, whole.agent]],
        [
          { hers: false, told: ["gone Juno"], agent: false },
          { hers: false, told: ["both Juno"], agent: false },
          { hers: false, told: ["gone Juno"], agent: false },
          [true, true],
        ],
      );
    }).pipe(Effect.provide(layer)),
  240_000,
);

const BEN = { kind: "person", id: "u-ben", name: "Ben" } as const;

/**
 * Ana types her card's words, Ben types over them; Juno's agent c2 is shown the card's line only,
 * then wraps the card's last word in a mark in its copy: `how` an edit in place (A83's act), or a
 * whole write from its head.
 */
const cardOf = (text: string) => /<div class="card">([\s\S]*?)<\/div>/u.exec(text)?.[1];

const wrapped = (how: "edit" | "whole", stamped = false, runs = false) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const mate = yield* juno;
    const folder = DESIGN(mate.ws);
    const typed = (by: typeof ANA | typeof BEN, from: string, to: string) =>
      Effect.gen(function* () {
        const text = yield* fs.readFileString(`${folder}/q0.html`);
        yield* mate.designs.write(
          {
            path: PATH,
            edits: [
              {
                file: "q0.html",
                base: revisionOf(new TextEncoder().encode(text)),
                text: text.replace(from, to),
              },
            ],
          } as never,
          by as never,
        );
        yield* Effect.sleep("800 millis");
      });
    yield* typed(ANA, "Her card", "Plants to swap near you");
    yield* typed(BEN, "Plants to swap near you", "Swap your plants here");
    yield* mate.words("c2", "Wrap the last word of the card in app-designs/design/shop q0", AS_ANA);
    // In seconds, as file times are set.
    const lookEnded = ((yield* Clock.currentTimeMillis) - 5) / 1000;
    yield* mate.project.callEnded(
      "c2",
      new Map([
        [
          "shop",
          { named: ["q0.html"], whole: [], wholeAny: false, part: ["q0.html"], partAny: false },
        ],
      ]),
    );
    const copy = `${mate.ws}/app-designs/.drawing/c2/design/shop/q0.html`;
    const own = yield* fs.readFileString(copy);
    const marked = own.replace(
      "Swap your plants here",
      'Swap your plants <span class="text-brand">here</span>',
    );
    // An edit writes the file where it stands (on some systems no watch sees it before the call's
    // end); a whole write puts a new file in its place.
    // Its call's input, heard as it runs: the edit changes q0.html where it stands.
    if (runs) yield* mate.project.callRuns("c2", new Map([["shop", ["q0.html"]]]));
    if (how === "edit") {
      yield* fs.writeFileString(copy, marked);
      // A disk whose clock for file times runs behind (Linux's coarse one): the edit's time is
      // before the look's call ended.
      if (stamped) yield* fs.utimes(copy, lookEnded, lookEnded);
    } else {
      yield* fs.writeFileString(`${copy}.new`, marked);
      yield* fs.rename(`${copy}.new`, copy);
    }
    yield* Effect.sleep("900 millis");
    const during = cardOf(yield* fs.readFileString(`${folder}/q0.html`));
    yield* mate.project.callEnded(
      "c2",
      designLooksIn(
        how === "edit"
          ? { read: [], edited: [copy], written: [] }
          : { read: [], edited: [], written: [copy] },
        undefined,
        undefined,
      ).looks,
    );
    yield* Effect.sleep("1500 millis");
    yield* mate.project.turnEnded("c2");
    yield* Effect.sleep("1500 millis");
    const next = yield* mate.words("c2", "Go on with app-designs/design/shop", AS_ANA);
    const card = cardOf(yield* fs.readFileString(`${folder}/q0.html`));
    return {
      ...(runs ? { during } : {}),
      card,
      copyAlike:
        (yield* fs.readFileString(copy)) === (yield* fs.readFileString(`${folder}/q0.html`)),
      agent: next.includes("did not go in"),
    };
  }).pipe(Effect.scoped);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |                 ? Math.max(knownAt[file] ?? -1, was.at) →                 ? (knownAt[file] ?? -1)
it.live(
  "DG-WRAPAFTERTYPING: Ana and Ben typed the card's words in turn; an agent shown that line only wraps its last word in a mark with an edit in its copy, its file's time before the look's call ended or after: the edit was made on the page as its copy held it, Ben's words in it, and goes in whole: his words with the agent's mark, the word once; breaks: the line's words are kept out for Ben's typing while the mark goes in beside them, and the word stands twice",
  () =>
    Effect.gen(function* () {
      const wanted = {
        card: 'Swap your plants <span class="text-brand">here</span>',
        copyAlike: true,
        agent: false,
      };
      // Also on a disk whose file times run behind the clock (Linux's coarse one).
      assert.deepStrictEqual(
        [yield* wrapped("edit"), yield* wrapped("edit", true)],
        [wanted, wanted],
      );
    }).pipe(Effect.provide(layer)),
  60_000,
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |                       (op.op === "insert" && cutLines.has(op.parent) && cutMarks.has(op.id)) || →                       false ||
it.live(
  "DG-WORDSWITHMARKS: The same wrap written whole from its head, never having read the line whole: its words are kept out for Ben's typing, and the mark they name stays out with them; his words stand once, the agent's copy gets the line as it stands and the agent hears part of its write did not go in; breaks: the mark goes in beside words kept out, and the word stands twice",
  () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* wrapped("whole"), {
        card: "Swap your plants here",
        copyAlike: true,
        agent: true,
      });
    }).pipe(Effect.provide(layer)),
  60_000,
);

/**
 * Ana typed her card before c2 (asked by Ben) was given the design; c2 never read the page whole.
 * Call A changes the page in place (a note at its end); call B writes it whole from its head, her
 * typing not in it, the watch seeing it before B's end. `where`: in its copy, or in the design's
 * folder.
 */
const inPlaceThenWhole = (where: "copy" | "folder") =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const mate = yield* juno;
    const folder = DESIGN(mate.ws);
    const text = yield* fs.readFileString(`${folder}/q0.html`);
    yield* mate.designs.write(
      {
        path: PATH,
        edits: [
          {
            file: "q0.html",
            base: revisionOf(new TextEncoder().encode(text)),
            text: text.replace("Her card", "Her card, typed"),
          },
        ],
      } as never,
      ANA as never,
    );
    yield* Effect.sleep("800 millis");
    yield* mate.words("c2", "Add a note to app-designs/design/shop q0", AS_BEN);
    const dir = where === "copy" ? `${mate.ws}/app-designs/.drawing/c2/design/shop` : folder;
    const file = `${dir}/q0.html`;
    const poke = Effect.andThen(
      fs.writeFileString(`${dir}/poke.txt`, "x"),
      fs.remove(`${dir}/poke.txt`),
    );
    // Call A: a note put in where the page stands.
    const own = yield* fs.readFileString(file);
    yield* fs.writeFileString(file, own.replace("</body>", "<p>A note</p>\n</body>"));
    yield* poke;
    yield* Effect.sleep("1200 millis");
    yield* mate.project.callEnded(
      "c2",
      designLooksIn({ read: [], edited: [file], written: [] }, undefined, undefined).looks,
    );
    // Call B: the page whole from its head, seen before its end.
    yield* fs.writeFileString(
      `${file}.new`,
      page('<div class="card">Her card</div>\n<p>A note</p>\n'),
    );
    yield* fs.rename(`${file}.new`, file);
    yield* poke;
    yield* Effect.sleep("1200 millis");
    yield* mate.project.callEnded(
      "c2",
      designLooksIn({ read: [], edited: [], written: [file] }, undefined, undefined).looks,
    );
    yield* Effect.sleep("1500 millis");
    yield* mate.project.turnEnded("c2");
    yield* Effect.sleep("1200 millis");
    const next = yield* mate.words("c2", "Go on with app-designs/design/shop", AS_BEN);
    const now = yield* fs.readFileString(`${folder}/q0.html`);
    return {
      hers: now.includes("Her card, typed"),
      note: now.includes("A note"),
      agent: next.includes("did not go in"),
    };
  }).pipe(Effect.scoped);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |               ? inPlace.has(file) →               ? true
it.live(
  "DG-INPLACETHENWHOLE: Ana typed her card before an agent never shown the page whole was given it; one call changes the page in place, the next writes it whole from its head without her words, the watch seeing that write before its call ends: in its copy and in the design's folder her words stand, the first call's note stays and the agent hears its write did not all go in; breaks: the first call's change in place, kept past its end, makes the whole write one on the page as it stood, and her words go",
  () =>
    Effect.gen(function* () {
      const wanted = { hers: true, note: true, agent: true };
      assert.deepStrictEqual(
        [yield* inPlaceThenWhole("copy"), yield* inPlaceThenWhole("folder")],
        [wanted, wanted],
      );
    }).pipe(Effect.provide(layer)),
  60_000,
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |         inPlace.size === 0 && live !== undefined && changed.every((file) => live.has(file)); →         false;
it.live(
  "DG-TAKENWHILECALLRUNS: The same edit made by a call whose input, heard as it runs, says it changes the page in place: it goes in while the call still runs, his words with the agent's mark, so the call's own look at the saved page finds it; breaks: the edit waits for its call's end, a script that writes and then looks at the page in the same call finds nothing and tells the person it was not saved",
  () =>
    Effect.gen(function* () {
      const marked = 'Swap your plants <span class="text-brand">here</span>';
      assert.deepStrictEqual(yield* wrapped("edit", false, true), {
        during: marked,
        card: marked,
        copyAlike: true,
        agent: false,
      });
    }).pipe(Effect.provide(layer)),
  60_000,
);

/**
 * c2 (asked by Ben) is given Shop and works; Ana then types into her card; Ben's second words reach
 * c2's running turn. `running`: a call of c2 that changes q0.html in place runs as they come.
 */
const steered = (running: boolean) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const mate = yield* juno;
    const folder = DESIGN(mate.ws);
    yield* mate.words("c2", "Make app-designs/design/shop q0 warmer", AS_BEN);
    const text = yield* fs.readFileString(`${folder}/q0.html`);
    yield* mate.designs.write(
      {
        path: PATH,
        edits: [
          {
            file: "q0.html",
            base: revisionOf(new TextEncoder().encode(text)),
            text: text.replace("Her card", "Her card, typed"),
          },
        ],
      } as never,
      ANA as never,
    );
    yield* Effect.sleep("800 millis");
    if (running) yield* mate.project.callRuns("c2", new Map([["shop", ["q0.html"]]]));
    yield* mate.words("c2", "And the card a little bolder", AS_BEN, true);
    const copy = yield* fs.readFileString(`${mate.ws}/app-designs/.drawing/c2/design/shop/q0.html`);
    return copy.includes("Her card, typed");
  }).pipe(Effect.scoped);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |         const steered = steer →         const steered = false
it.live(
  "DG-STEERGIVES: Words that reach an agent's running turn give its copy the design as it stands, Ana's typing since its turn began in it, as words at a turn's start do; a copy a call of its writes in now stays as it is; breaks: a second ask in the middle of a turn finds the copy as it was before Ana typed, the agent's repeated edit changes nothing there and never goes in",
  () =>
    Effect.gen(function* () {
      assert.deepStrictEqual([yield* steered(false), yield* steered(true)], [true, false]);
    }).pipe(Effect.provide(layer)),
  60_000,
);

/**
 * c2 (asked by Ana) reads q0.html whole; then Ana puts a paragraph "Text" into it and Ben a named
 * note; c2, given the design again at its next words, deletes both in its copy where they stand:
 * `how` (a Python script that reads, asserts and writes, `sed -i`, or an edit to nothing).
 */
const deletedInPlace = (how: "python" | "sed" | "edit") =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const mate = yield* juno;
    const folder = DESIGN(mate.ws);
    const dir = `${mate.ws}/app-designs/.drawing/c2/design/shop`;
    const copy = `${dir}/q0.html`;
    yield* mate.words("c2", "Look at app-designs/design/shop q0", AS_ANA);
    yield* mate.project.callEnded(
      "c2",
      designLooksIn(
        { read: [{ path: copy }], edited: [], written: [] } as never,
        undefined,
        undefined,
      ).looks,
    );
    yield* mate.project.turnEnded("c2");
    const add = (by: typeof ANA | typeof BEN, what: string) =>
      Effect.gen(function* () {
        const text = yield* fs.readFileString(`${folder}/q0.html`);
        yield* mate.designs.write(
          {
            path: PATH,
            edits: [
              {
                file: "q0.html",
                base: revisionOf(new TextEncoder().encode(text)),
                text: text.replace("</body>", `${what}\n</body>`),
              },
            ],
          } as never,
          by as never,
        );
        yield* Effect.sleep("800 millis");
      });
    yield* add(ANA, '<p class="w-fit">Text</p>');
    yield* add(BEN, '<p data-name="Note" class="w-fit">Ben note</p>');
    yield* mate.words("c2", "Delete the paragraph that reads only Text, and the note", AS_ANA);
    const own = yield* fs.readFileString(copy);
    const shell =
      how === "python"
        ? `cd ${mate.ws}/app-designs; python3 -I - <<'E'\np='.drawing/c2/design/shop/q0.html'\ns=open(p).read()\nassert s.count('>Text<')==1\nopen(p,'w').write(s.replace('<p class="w-fit">Text</p>\\n','').replace('<p data-name="Note" class="w-fit">Ben note</p>\\n',''))\nE\nsleep 45`
        : how === "sed"
          ? `sed -i '/>Text</d;/Ben note/d' ${copy}`
          : undefined;
    yield* fs.writeFileString(
      copy,
      own
        .replace('<p class="w-fit">Text</p>\n', "")
        .replace('<p data-name="Note" class="w-fit">Ben note</p>\n', ""),
    );
    yield* Effect.sleep("1200 millis");
    yield* mate.project.callEnded(
      "c2",
      designLooksIn(
        shell === undefined
          ? ({ read: [], edited: [copy], written: [] } as never)
          : ({ shell, cwd: dir, read: [], edited: [], written: [] } as never),
        undefined,
        undefined,
      ).looks,
    );
    yield* Effect.sleep("1500 millis");
    yield* mate.project.turnEnded("c2");
    yield* Effect.sleep("1200 millis");
    const next = yield* mate.words("c2", "Thanks", AS_ANA);
    const page = yield* fs.readFileString(`${folder}/q0.html`);
    return {
      gone: !page.includes(">Text<") && !page.includes("Ben note"),
      told: mate.clashes
        .filter(({ file }) => file === "q0.html")
        .flatMap(({ lost }) => lost.map(({ name }) => name))
        .toSorted(),
      agent: next.includes("did not go in"),
    };
  }).pipe(Effect.scoped);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |             ...(inPlace.has(file) ? (was?.files[file]?.ids ?? []) : []), →             ...(inPlace.has(file) ? [] : []),
it.live(
  "DG-DELETEDINPLACE: An agent whose last whole look at a page came before Ana put a paragraph into it and Ben a named note deletes both in its copy where they stand, after its copy was given them: a Python script that reads, asserts and writes, `sed -i`, or an edit to nothing; both go, Ana and Ben are told, and the agent hears nothing kept; breaks: the deletion makes no step, the paragraph stands again in its copy after its turn, and the agent has told Ana it deleted it",
  () =>
    Effect.gen(function* () {
      const wanted = { gone: true, told: ["Ana", "Ben"], agent: false };
      assert.deepStrictEqual(
        [
          yield* deletedInPlace("python"),
          yield* deletedInPlace("sed"),
          yield* deletedInPlace("edit"),
        ],
        [wanted, wanted, wanted],
      );
    }).pipe(Effect.provide(layer)),
  60_000,
);

/**
 * Ana typed her card before c2 (asked by Ben), never shown the page whole, was given it; in one
 * call c2 writes the page whole by `shellOf` its copy's folder, its card "Our card".
 */
const wholeInOneCall = (shellOf: (dir: string) => string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const mate = yield* juno;
    const folder = DESIGN(mate.ws);
    const text = yield* fs.readFileString(`${folder}/q0.html`);
    yield* mate.designs.write(
      {
        path: PATH,
        edits: [
          {
            file: "q0.html",
            base: revisionOf(new TextEncoder().encode(text)),
            text: text.replace("Her card", "Her card, typed"),
          },
        ],
      } as never,
      ANA as never,
    );
    yield* Effect.sleep("800 millis");
    yield* mate.words("c2", "Redo app-designs/design/shop q0", AS_BEN);
    const dir = `${mate.ws}/app-designs/.drawing/c2/design/shop`;
    const shell = shellOf(dir);
    yield* fs.writeFileString(`${dir}/q0.html`, page('<div class="card">Our card</div>\n'));
    yield* Effect.sleep("1200 millis");
    yield* mate.project.callEnded(
      "c2",
      designLooksIn(
        { shell, cwd: dir, read: [], edited: [], written: [] } as never,
        undefined,
        undefined,
      ).looks,
    );
    yield* Effect.sleep("1500 millis");
    yield* mate.project.turnEnded("c2");
    yield* Effect.sleep("1200 millis");
    const next = yield* mate.words("c2", "Go on with app-designs/design/shop", AS_BEN);
    return {
      hers: (yield* fs.readFileString(`${folder}/q0.html`)).includes("Her card, typed"),
      agent: next.includes("did not go in"),
    };
  }).pipe(Effect.scoped);

// witness: apps/server/src/zerops/design/designLooks.ts |         changed: [...one.changed].filter((file) => !one.wholly.has(file)), →         changed: [...one.changed],
it.live(
  "DG-WHOLETHENSED: Ana typed her card before an agent never shown the page whole was given it; in one call the agent writes the page whole from its head (`cat >`) and then changes it with `sed -i`: the whole write rules, her words stand and the agent hears its write did not all go in; breaks: the call is taken as a change in place on the page as its copy held it, and her words go",
  () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(
        yield* wholeInOneCall(
          (dir) =>
            `cat > ${dir}/q0.html <<'E'\n<div class="card">Card</div>\nE\nsed -i 's/Card/Our card/' ${dir}/q0.html`,
        ),
        { hers: true, agent: true },
      );
    }).pipe(Effect.provide(layer)),
  60_000,
);

// witness: apps/server/src/zerops/design/designLooks.ts | const writesBody = (text: string) => /<body/u.test(text) && /<\/body>/u.test(text); → const writesBody = (text: string) => false;
it.live(
  "DG-BODYANEW: Ana typed her card before an agent never shown the page whole was given it; the agent's script reads the page, keeps its head and writes its own body: the page is put in anew, her words stand and the agent hears its write did not all go in; breaks: the script is taken as a change in place on the page as its copy held it, and her words go",
  () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(
        yield* wholeInOneCall(
          (dir) =>
            `python3 - <<'E'\np='${dir}/q0.html'\ns=open(p).read()\nhead=s.split('<body')[0]\nopen(p,'w').write(head+'<body><div class="card">Our card</div></body></html>')\nE`,
        ),
        { hers: true, agent: true },
      );
    }).pipe(Effect.provide(layer)),
  60_000,
);

/** The first bytes of a picture and of a video, as a maker sends them. */
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const MP4 = new Uint8Array([0, 0, 0, 24, ...new TextEncoder().encode("ftypisom"), 0, 0, 2, 0]);

// witness: apps/server/src/zerops/design/Designs.ts | const file = name.endsWith(extension) ? name : `${name}${extension}`; → const file = name.endsWith(`.${extension}`) ? name : `${name}.${extension}`;
it.live(
  "DG-MADEGOESIN: A picture and a video made for a box go into the design as what they are and stand in their boxes, and the picture is one a next make can start from; breaks: a made picture is called red-shed..png, and no picture of the design can be the start of another",
  () =>
    Effect.gen(function* () {
      const mate = yield* juno;
      const boxOf = (screen: string) => {
        const { text, ids } = mate.shown.get(screen)!;
        // The page's elements in order: its title, its body, then the one thing in it.
        return { screen, element: ids.at(-1)!, text };
      };
      yield* mate.designs.write(
        {
          path: PATH,
          edits: [
            {
              file: "q0.html",
              base: mate.shown.get("q0.html")!.revision,
              text: page('<div class="size-40"></div>\n'),
            },
            {
              file: "r0.html",
              base: mate.shown.get("r0.html")!.revision,
              text: page('<div class="size-40"></div>\n'),
            },
          ],
        } as never,
        ANA as never,
      );
      yield* Effect.sleep("300 millis");
      const picture = yield* mate.designs.putMade(PATH, "assets/red-shed-m1", PNG, ANA as never);
      const video = yield* mate.designs.putMade(PATH, "assets/slow-pan-m2", MP4, ANA as never);
      const inPicture = yield* mate.designs.placeMade({
        ...boxOf("q0.html"),
        path: PATH,
        file: picture,
        kind: "picture",
      });
      const inVideo = yield* mate.designs.placeMade({
        ...boxOf("r0.html"),
        path: PATH,
        file: video,
        kind: "video",
      });
      yield* Effect.sleep("300 millis");
      const from = yield* mate.designs.assetBytes(PATH, picture);
      assert.deepStrictEqual(
        {
          files: [picture, video],
          placed: [inPicture, inVideo],
          stands: [
            mate.shown.get("q0.html")!.text.includes("assets/red-shed-m1.png"),
            mate.shown.get("r0.html")!.text.includes('src="assets/slow-pan-m2.mp4"'),
          ],
          from: from.mimeType,
        },
        {
          files: ["assets/red-shed-m1.png", "assets/slow-pan-m2.mp4"],
          placed: ["placed", "placed"],
          stands: [true, true],
          from: "image/png",
        },
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  60_000,
);
// witness: apps/server/src/zerops/design/ProjectDesigns.ts |         const free = there !== file && record.folder[there] === undefined; →         const free = false;
it.live(
  "DG-APARTMAKES: An agent read q0.html whole; another conversation takes it away and Ana makes a page of her own at that name, which comes into the agent's copy; the agent writes q0.html whole: its write is a page of its own kept beside hers at a free name, made there whole, and it is told so; breaks: its write becomes steps on the page it once read, under a name where no page stands, so it stands nowhere, no copy kept beside, and the agent hears nothing",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const mate = yield* juno;
      const folder = DESIGN(mate.ws);
      const copy = `${mate.ws}/app-designs/.drawing/c2/design/shop/q0.html`;
      yield* mate.words("c2", "Work on app-designs/design/shop", AS_BEN);
      yield* mate.project.callEnded(
        "c2",
        designLooksIn(
          { read: [{ path: copy, whole: true }], edited: [], written: [] } as never,
          undefined,
          undefined,
        ).looks,
      );
      yield* mate.project.turnEnded("c2");
      yield* mate.words("c3", "Tidy app-designs/design/shop", AS_BEN);
      yield* fs.remove(`${folder}/q0.html`);
      yield* mate.project.callEnded(
        "c3",
        designLooksIn(
          { shell: `rm ${folder}/q0.html`, read: [], edited: [], written: [] } as never,
          undefined,
          undefined,
        ).looks,
      );
      yield* mate.project.turnEnded("c3");
      yield* Effect.sleep("1500 millis");
      yield* mate.designs.write(
        {
          path: PATH,
          edits: [
            { file: "q0.html", base: null, text: page('<div class="card">Ana anew</div>\n') },
          ],
        } as never,
        ANA as never,
      );
      yield* Effect.sleep("1500 millis");
      yield* mate.words("c2", "Again app-designs/design/shop", AS_BEN);
      yield* fs.writeFileString(copy, page('<h1 class="absolute left-[144px]">Its own</h1>\n'));
      yield* Effect.sleep("1200 millis");
      yield* mate.project.callEnded(
        "c2",
        designLooksIn(
          { shell: `cat > ${copy} <<'E'\nx\nE`, read: [], edited: [], written: [] } as never,
          undefined,
          undefined,
        ).looks,
      );
      yield* mate.project.turnEnded("c2");
      yield* Effect.sleep("1500 millis");
      const next = yield* mate.words("c2", "Go on with app-designs/design/shop", AS_BEN);
      const files = (yield* fs.readDirectory(folder)).filter((one) => one.startsWith("q0"));
      const beside = files.includes("q0-2.html")
        ? yield* fs.readFileString(`${folder}/q0-2.html`)
        : "";
      assert.deepStrictEqual(
        {
          hers: (yield* fs.readFileString(`${folder}/q0.html`)).includes("Ana anew"),
          beside: beside.includes("Its own"),
          told: next.includes("kept beside it as q0-2.html"),
        },
        { hers: true, beside: true, told: true },
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  60_000,
);

/**
 * When a write's call ends against when the watch sees it: `watch` waits past the watch first, as
 * Linux sees a write within milliseconds; `end` ends the call at once, before it, as a slow watch
 * does. A take's case runs in both.
 */
type Order = "watch" | "end";
const ORDERS: ReadonlyArray<Order> = ["watch", "end"];
const untilCallEnds = (order: Order) =>
  Effect.sleep(order === "watch" ? "1500 millis" : "0 millis");

/**
 * One conversation puts a line into q0.html in its copy; a moment later another, never shown the
 * page, writes it whole straight into the design's folder from its head. `order`: of the second
 * write's call end and its watch.
 */
const othersLineGone = (order: Order) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const mate = yield* juno;
    const folder = DESIGN(mate.ws);
    yield* mate.words("c3", "Add a line to app-designs/design/shop q0", AS_BEN);
    const copy = `${mate.ws}/app-designs/.drawing/c3/design/shop/q0.html`;
    const own = yield* fs.readFileString(copy);
    yield* fs.writeFileString(copy, own.replace("</body>", "<p>Its own line</p>\n</body>"));
    yield* untilCallEnds(order);
    yield* mate.project.callEnded(
      "c3",
      designLooksIn({ read: [], edited: [copy], written: [] } as never, undefined, undefined).looks,
    );
    yield* mate.project.turnEnded("c3");
    yield* Effect.sleep("800 millis");
    const there = yield* fs.readFileString(`${folder}/q0.html`);
    yield* mate.words("c2", "Redo app-designs/design/shop q0", AS_BEN);
    yield* fs.writeFileString(`${folder}/q0.html`, page('<div class="card">Her card</div>\n'));
    yield* untilCallEnds(order);
    yield* mate.project.callEnded(
      "c2",
      designLooksIn(
        {
          shell: `cat > ${folder}/q0.html <<'E'\nx\nE`,
          cwd: folder,
          read: [],
          edited: [],
          written: [],
        } as never,
        undefined,
        undefined,
      ).looks,
    );
    yield* mate.project.turnEnded("c2");
    // Until what c3 is to be told is kept on its copy: told by the steps' telling, whenever it runs.
    for (let look = 0; look < 400; look += 1) {
      const record = JSON.parse(
        yield* fs.readFileString(`${mate.ws}/state/design-records/shop.json`),
      ) as { readonly copies?: Readonly<Record<string, { readonly kept?: object }>> };
      if (Object.keys(record.copies?.["c3"]?.kept ?? {}).length > 0) break;
      yield* Effect.sleep("50 millis");
    }
    const next = yield* mate.words("c3", "Go on with app-designs/design/shop", AS_BEN);
    return [
      there.includes("Its own line"),
      (yield* fs.readFileString(`${folder}/q0.html`)).includes("Its own line"),
      next.includes(
        "Another conversation of yours wrote q0.html whole since you wrote it, and that page stands in place of yours.",
      ),
    ];
  }).pipe(Effect.scoped);

// witness: apps/server/src/zerops/design/designSteps.ts |       (one.by?.kind === "mate" || one.conversation !== undefined) && →       one.by?.kind === "mate" &&
it.live(
  "DG-OTHERSLINEGONE: One conversation puts a line into q0.html in its copy; a moment later another, never shown the page, writes it whole straight into the design's folder from its head, without that line: the line goes and the first conversation hears at its next words, by whom, that its line no longer stands; with the watch before each call's end, as on Linux, and after it; breaks: two agents write one page within a second and the one whose lines went is told nothing",
  () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(
        yield* Effect.forEach(ORDERS, othersLineGone),
        ORDERS.map(() => [true, false, true]),
      );
    }).pipe(Effect.provide(layer)),
  90_000,
);

/**
 * c2 (asked by Ben) writes in its copy, in one call: a web page it saved (`saved.html`), p0.html of
 * the design with a stylesheet from elsewhere added, a page whose words say canonical, and three
 * pages a loop names; its turn ends, and its words come twice. `order`: of its call's end and the
 * watch.
 */
const webPages = (order: Order) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const mate = yield* juno;
    const folder = DESIGN(mate.ws);
    const dir = `${mate.ws}/app-designs/.drawing/c2/design/shop`;
    yield* mate.words("c2", "Look into app-designs/design/shop", AS_BEN);
    const saved =
      '<!doctype html><html><head><title>Example</title><link rel="canonical" href="https://example.com/" /><script src="https://example.com/app.js"></script></head><body><h1>Example Inc</h1></body></html>\n';
    const p0 = yield* fs.readFileString(`${dir}/p0.html`);
    yield* fs.writeFileString(`${dir}/saved.html`, saved);
    yield* fs.writeFileString(
      `${dir}/p0.html`,
      p0.replace(
        "</head>",
        '<link rel="stylesheet" href="https://fonts.example.com/inter.css" /></head>',
      ),
    );
    yield* fs.writeFileString(
      `${dir}/canon.html`,
      page("<p>Set a canonical link in your head tag.</p>\n"),
    );
    for (const n of [1, 2, 3])
      yield* fs.writeFileString(
        `${dir}/loop${String(n)}.html`,
        page(`<h1>Loop ${String(n)}</h1>\n`),
      );
    yield* untilCallEnds(order);
    yield* mate.project.callEnded(
      "c2",
      designLooksIn(
        {
          read: [],
          edited: [],
          written: [
            "saved.html",
            "p0.html",
            "canon.html",
            "loop1.html",
            "loop2.html",
            "loop3.html",
          ].map((one) => `${dir}/${one}`),
        } as never,
        undefined,
        undefined,
      ).looks,
    );
    yield* mate.project.turnEnded("c2");
    yield* Effect.sleep("1500 millis");
    const first = yield* mate.words("c2", "Go on with app-designs/design/shop", AS_BEN);
    yield* mate.project.turnEnded("c2");
    const second = yield* mate.words("c2", "And on with app-designs/design/shop", AS_BEN);
    const inDesign = (file: string) => fs.exists(`${folder}/${file}`);
    return {
      design: {
        saved: yield* inDesign("saved.html"),
        canon: yield* inDesign("canon.html"),
        loops: (yield* Effect.forEach([1, 2, 3], (n) => inDesign(`loop${String(n)}.html`))).every(
          Boolean,
        ),
        p0Linked: (yield* fs.readFileString(`${folder}/p0.html`)).includes("fonts.example.com"),
      },
      stillInCopy: yield* fs.exists(`${dir}/saved.html`),
      first: [
        first.includes(
          "saved.html is a web page you saved, not a page of the design; it stays in your copy and is not shown.",
        ),
        first.includes(
          "Your write of p0.html was not taken: it names a stylesheet from elsewhere; fonts and scripts of a design are its own, see the guide.",
        ),
      ],
      second: second.includes("web page you saved") || second.includes("was not taken: it names"),
    };
  }).pipe(Effect.scoped);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |         if (web !== null) { →         if (false) {
it.live(
  "DG-WEBPAGENOTTAKEN: An agent's web page saved into its copy is no page of the design: it stays in its copy, unshown, through a put-in, and its agent is told once where it lies; written over a page of the design (a stylesheet from elsewhere added), that page stands as it was and the write is told as not taken, why; a page whose words say canonical and three pages a loop names come in; with the watch before the call's end and after; breaks: five web pages an agent's script downloaded into the folder its shell stood in become pages of the design on the person's canvas",
  () =>
    Effect.gen(function* () {
      const wanted = {
        design: { saved: false, canon: true, loops: true, p0Linked: false },
        stillInCopy: true,
        first: [true, true],
        second: false,
      };
      assert.deepStrictEqual(
        yield* Effect.forEach(ORDERS, webPages),
        ORDERS.map(() => wanted),
      );
    }).pipe(Effect.provide(layer)),
  90_000,
);

/**
 * c2 (asked by Ben) writes a web page it saved straight into the design's folder; c3, given Shop
 * after, and the design's record: whether either holds it. `order`: of the call's end and the watch.
 */
const webPageInFolder = (order: Order) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const mate = yield* juno;
    const folder = DESIGN(mate.ws);
    yield* mate.words("c2", "Look into app-designs/design/shop", AS_BEN);
    const saved =
      '<!doctype html><html><head><title>Example</title><link rel="stylesheet" href="https://example.com/site.css" /></head><body><h1>Example Inc</h1></body></html>\n';
    yield* fs.writeFileString(`${folder}/saved.html`, saved);
    yield* untilCallEnds(order);
    yield* mate.project.callEnded(
      "c2",
      designLooksIn(
        { read: [], edited: [], written: [`${folder}/saved.html`] } as never,
        undefined,
        undefined,
      ).looks,
    );
    yield* mate.project.turnEnded("c2");
    yield* Effect.sleep("2500 millis");
    const told = yield* mate.words("c2", "Go on with app-designs/design/shop", AS_BEN);
    yield* mate.words("c3", "Look at app-designs/design/shop", AS_BEN);
    const record = JSON.parse(
      yield* fs.readFileString(`${mate.ws}/state/design-records/shop.json`),
    ) as {
      readonly folder: Readonly<Record<string, unknown>>;
    };
    return {
      inRecord: record.folder["saved.html"] !== undefined,
      inOthersCopy: yield* fs.exists(`${mate.ws}/app-designs/.drawing/c3/design/shop/saved.html`),
      told: told.includes(
        "saved.html is a web page you saved, not a page of the design; it stays where you saved it and is not shown.",
      ),
    };
  }).pipe(Effect.scoped);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |           person === undefined && now.text !== null && isPageFile(file) →           person === undefined && copy !== undefined && now.text !== null && isPageFile(file)
it.live(
  "DG-WEBPAGEINFOLDER: An agent's web page saved straight into the design's folder is no page of the design either: the design's record does not hold it, another conversation's copy is not given it, and its agent is told; with the watch before the call's end and after; breaks: a page an agent's script downloaded into the design's folder becomes a page on every canvas and in every copy",
  () =>
    Effect.gen(function* () {
      const wanted = { inRecord: false, inOthersCopy: false, told: true };
      assert.deepStrictEqual(
        yield* Effect.forEach(ORDERS, webPageInFolder),
        ORDERS.map(() => wanted),
      );
    }).pipe(Effect.provide(layer)),
  90_000,
);
