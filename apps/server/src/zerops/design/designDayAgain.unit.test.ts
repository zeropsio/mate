import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import type * as PlatformError from "effect/PlatformError";
import * as Stream from "effect/Stream";

import { AssetSigningKey } from "../../assets/AssetSigningKey.ts";
import * as VcsProcess from "../../vcs/VcsProcess.ts";
import { makeDesignDisk } from "./designDisk.ts";
import * as Link from "./designLink.ts";
import * as Designs from "./Designs.ts";
import * as Project from "./ProjectDesigns.ts";

const PATH = "app-designs/design/summit";
const ANA = { kind: "person", id: "u-ana", name: "Ana" } as const;
const page = (body: string) =>
  `<!doctype html>\n<html>\n<head><title>Home</title></head>\n<body class="relative w-[1280px] h-[900px] bg-white">\n${body}</body>\n</html>\n`;
const DAY = page(
  '<div class="absolute left-[0px] top-[0px] w-[1280px] h-[300px] bg-[#88aacc]">Peaks</div>\n',
);
const EVENING = page(
  '<div class="absolute left-[0px] top-[0px] w-[1280px] h-[300px] bg-[#334466]">Peaks</div>\n<div class="absolute left-[600px] top-[200px] w-[40px] h-[40px] bg-[#ffcc66]">Lamp</div>\n',
);
const colour = (text: string) => /h-\[300px\] bg-\[#([0-9a-f]{6})\]/u.exec(text)?.[1];

/** Juno, a Mate whose HQ does not answer, with Ana's day page of Summit. */
const juno = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const root = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
  const ws = `${root}/Juno`;
  yield* fs.makeDirectory(ws, { recursive: true });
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
      standing: () => Effect.succeed(null),
      open: () => Effect.succeed({ _tag: "silent" }),
      close: () => Effect.void,
      handOverAgain: () => Effect.void,
    },
    branchOf: () => Effect.succeed(null),
    personAsked: () => Effect.succeed(true),
    askOf: () => Effect.succeed({ by: "person" as const }),
    remote: () =>
      Effect.succeed({ _tag: "remote", remote: { url: `${root}/hq.git`, env: {} } } as const),
  } as unknown as Parameters<typeof Project.make>[0]);
  const designs = yield* Designs.make({
    root: ws,
    disk,
    copies: Effect.succeed([]),
    settled: Stream.never,
    guide: Effect.succeed("x"),
    project: { home: "app-designs", designs: project, link },
  } as unknown as Parameters<typeof Designs.make>[0]);
  yield* designs.write(
    {
      path: PATH,
      edits: [
        {
          file: "design.json",
          base: null,
          text: `${JSON.stringify({ name: "Summit", pages: [{ name: "Main", screens: ["home.html"] }] })}\n`,
        },
        { file: "home.html", base: null, text: DAY },
      ],
    } as never,
    ANA as never,
  );
  yield* Effect.forkScoped(Stream.runDrain(designs.subscribe(PATH)));
  yield* Effect.sleep("2500 millis");
  const inDesign = `${ws}/app-designs/design/summit/home.html`;
  const inCopy = `${ws}/app-designs/.drawing/c1/design/summit/home.html`;
  /** A turn of c1: its words, then what its commands write, then its end. */
  /** A turn of c1's that writes; `watch`: the watch sees the write before the turn ends, else after. */
  const turn = (write: Effect.Effect<void, PlatformError.PlatformError>, watch = true) =>
    Effect.gen(function* () {
      yield* project.copyFor("c1", ["summit"], false).pipe(Effect.tap(({ said }) => said));
      yield* write;
      yield* Effect.sleep(watch ? "1500 millis" : "0 millis");
      yield* project.turnEnded("c1");
      yield* Effect.sleep("1000 millis");
    });
  const read = (file: string) => fs.readFileString(file);
  return { project, turn, inDesign, inCopy, read };
});

const layer = Layer.mergeAll(
  VcsProcess.layer.pipe(Layer.provideMerge(NodeServices.layer)),
  Layer.succeed(AssetSigningKey, { get: Effect.succeed(new Uint8Array(32)) }),
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |             ...page.ids.filter((id) => ownStamps.has(id.slice(0, id.lastIndexOf(":") + 1))), →             ...[],
it.live(
  "DG-DAYAGAIN: An agent that read Summit by day, gave it the evening in the design's own folder and then, in its copy, brings the day back by a command (the mountains' colour, its lamp gone) leaves the design by day: what it made itself it has seen, and what it leaves in its copy is its change, even an older version; breaks: the canvas stays in the evening, the copy is put back to it and the agent says it is day",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const mate = yield* juno;
      // It reads the day page whole in its copy.
      yield* mate.project.copyFor("c1", ["summit"], false).pipe(Effect.tap(({ said }) => said));
      yield* mate.project.callEnded(
        "c1",
        new Map([
          [
            "summit",
            { named: [], whole: ["home.html"], wholeAny: false, part: [], partAny: false },
          ],
        ]),
      );
      // Its command, after a cd, writes the evening into the design's own folder.
      yield* fs.writeFileString(mate.inDesign, EVENING);
      yield* Effect.sleep("1500 millis");
      yield* mate.project.turnEnded("c1");
      yield* Effect.sleep("1000 millis");
      const evening = yield* mate.read(mate.inDesign);
      // A later turn: a command in its copy brings the day back.
      yield* mate.turn(fs.writeFileString(mate.inCopy, DAY));
      const day = yield* mate.read(mate.inDesign);
      assert.deepStrictEqual(
        [
          colour(evening),
          colour(day),
          day.includes(">Lamp<"),
          colour(yield* mate.read(mate.inCopy)),
        ],
        ["334466", "88aacc", false, "88aacc"],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  30_000,
);

// witness: apps/server/src/zerops/design/designSteps.ts |     since.length === 0 ? look.seen : (fileNow(file, look.seen, since).file ?? look.seen); →     look.seen;
it.live(
  "DG-COLOURBACK: An agent that read Summit by day and set the mountains' colour twice in earlier turns, each by a command in the design's own folder, sets it back to its first value in a third turn by a command in its copy, and that value is the design's; breaks: the colour stays at its second change however often the agent sets it back",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const mate = yield* juno;
      const coloured = (hex: string) => DAY.replace("88aacc", hex);
      yield* mate.project.copyFor("c1", ["summit"], false).pipe(Effect.tap(({ said }) => said));
      yield* mate.project.callEnded(
        "c1",
        new Map([
          [
            "summit",
            { named: [], whole: ["home.html"], wholeAny: false, part: [], partAny: false },
          ],
        ]),
      );
      yield* mate.project.turnEnded("c1");
      const colours: Array<string | undefined> = [];
      for (const hex of ["335577", "aa5533"]) {
        yield* mate.turn(fs.writeFileString(mate.inDesign, coloured(hex)));
        colours.push(colour(yield* mate.read(mate.inDesign)));
      }
      yield* mate.turn(fs.writeFileString(mate.inCopy, DAY));
      colours.push(colour(yield* mate.read(mate.inDesign)));
      assert.deepStrictEqual(colours, ["335577", "aa5533", "88aacc"]);
    }).pipe(Effect.scoped, Effect.provide(layer)),
  40_000,
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |                   step.clock > saw && →                   false &&
it.live(
  "DG-OVERTOLD: An agent that read Summit by day and writes it whole from that reading after another conversation recoloured the mountains keeps its write, and is told once at its next words that it changed what the other changed after its reading; breaks: the other's colour goes back without a word to anybody",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const mate = yield* juno;
      const read = new Map([
        ["summit", { named: [], whole: ["home.html"], wholeAny: false, part: [], partAny: false }],
      ]);
      yield* mate.project.copyFor("c1", ["summit"], false).pipe(Effect.tap(({ said }) => said));
      yield* mate.project.callEnded("c1", read);
      yield* mate.project.copyFor("c2", ["summit"], false).pipe(Effect.tap(({ said }) => said));
      yield* fs.writeFileString(
        mate.inCopy.replace("/c1/", "/c2/"),
        DAY.replace("88aacc", "aa5533"),
      );
      yield* Effect.sleep("1500 millis");
      yield* mate.project.turnEnded("c2");
      yield* Effect.sleep("1000 millis");
      const recoloured = colour(yield* mate.read(mate.inDesign));
      yield* mate.turn(fs.writeFileString(mate.inCopy, DAY.replace(">Peaks<", ">Summit peaks<")));
      const after = yield* mate.read(mate.inDesign);
      const { kept } = yield* mate.project
        .copyFor("c1", ["summit"], false)
        .pipe(Effect.tap(({ said }) => said));
      const { kept: again } = yield* mate.project
        .copyFor("c1", ["summit"], false)
        .pipe(Effect.tap(({ said }) => said));
      assert.deepStrictEqual(
        [recoloured, colour(after), after.includes(">Summit peaks<"), kept, again],
        [
          "aa5533",
          "88aacc",
          true,
          [
            "On home.html your write changed what another conversation of yours changed there, and yours stands. If you meant to keep theirs, put it back.",
          ],
          [],
        ],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  40_000,
);

/**
 * DG-KEPTUNTILSAID's play: c1's words and writes while c2 recolours. `watch`: the watch sees each
 * of c1's writes before its turn ends (as on Linux), else after.
 */
const keptUntilSaid = (watch: boolean) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const mate = yield* juno;
    const other = mate.inCopy.replace("/c1/", "/c2/");
    const read = new Map([
      ["summit", { named: [], whole: ["home.html"], wholeAny: false, part: [], partAny: false }],
    ]);
    /** c2 colours the mountains in a turn of its own. */
    const recolours = (hex: string) =>
      Effect.gen(function* () {
        yield* mate.project.copyFor("c2", ["summit"], false).pipe(Effect.tap(({ said }) => said));
        yield* fs.writeFileString(other, DAY.replace("88aacc", hex));
        yield* Effect.sleep("1500 millis");
        yield* mate.project.turnEnded("c2");
        yield* Effect.sleep("1000 millis");
      });
    yield* mate.project.copyFor("c1", ["summit"], false).pipe(Effect.tap(({ said }) => said));
    yield* mate.project.callEnded("c1", read);
    yield* recolours("aa5533");
    yield* mate.turn(
      fs.writeFileString(mate.inCopy, DAY.replace(">Peaks<", ">Summit peaks<")),
      watch,
    );
    // Words made for a send that is refused: never said.
    const refused = yield* mate.project.copyFor("c1", ["summit"], false);
    const next = yield* mate.project.copyFor("c1", ["summit"], false);
    // While those go, the other colours again and its copy's page is written once more.
    yield* recolours("2266aa");
    yield* fs.writeFileString(mate.inCopy, DAY.replace(">Peaks<", ">Summit peaks, high<"));
    yield* Effect.sleep(watch ? "1500 millis" : "0 millis");
    yield* mate.project.turnEnded("c1");
    yield* Effect.sleep("1000 millis");
    yield* next.said;
    const after = yield* mate.project
      .copyFor("c1", ["summit"], false)
      .pipe(Effect.tap(({ said }) => said));
    const last = yield* mate.project
      .copyFor("c1", ["summit"], false)
      .pipe(Effect.tap(({ said }) => said));
    return [refused.kept, next.kept, after.kept, last.kept];
  }).pipe(Effect.scoped);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |                 ([key, word]) => wasSaid[key] !== word, →                 () => false,
it.live(
  "DG-KEPTUNTILSAID: What an agent is to be told of its write stays kept until words carrying it went: words made for a send that never went are made with it again, and what its write lost while the words carrying the first loss were on their way is told at the words after; breaks: an agent whose words were refused, or whose second write set another's colour back while its words went, is never told; with the watch before its turn ends and after, the other's change since its write told as well",
  () =>
    Effect.gen(function* () {
      const over =
        "On home.html your write changed what another conversation of yours changed there, and yours stands. If you meant to keep theirs, put it back.";
      const since =
        "Another conversation of yours changed home.html since you wrote it. Read it before you write it again.";
      const wanted = [[over], [over], [since, over], []];
      assert.deepStrictEqual(yield* Effect.forEach([true, false], keptUntilSaid), [wanted, wanted]);
    }).pipe(Effect.provide(layer)),
  90_000,
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |                   (madeThere(step) || →                   (false ||
it.live(
  "DG-OVERMADE: An agent that copied Summit's page aside and writes it whole from that copy after another conversation took the page away and made it anew keeps its write, and is told once at its next words that it changed what the other made after its reading; breaks: the other's new page goes under the old one and the writer is never told",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const mate = yield* juno;
      // Its command copies the page aside, which the Mate sees as no read.
      yield* mate.project.copyFor("c1", ["summit"], false).pipe(Effect.tap(({ said }) => said));
      yield* mate.project.turnEnded("c1");
      const other = mate.inCopy.replace("/c1/", "/c2/");
      yield* mate.project.copyFor("c2", ["summit"], false).pipe(Effect.tap(({ said }) => said));
      yield* fs.remove(other);
      yield* Effect.sleep("1500 millis");
      yield* mate.project.turnEnded("c2");
      yield* Effect.sleep("1000 millis");
      yield* mate.project.copyFor("c2", ["summit"], false).pipe(Effect.tap(({ said }) => said));
      // Its new page has the old one's shape: the later write sets its values back.
      yield* fs.writeFileString(other, DAY.replace(">Peaks<", ">Night<"));
      yield* Effect.sleep("1500 millis");
      yield* mate.project.turnEnded("c2");
      yield* Effect.sleep("1000 millis");
      const made = yield* mate.read(mate.inDesign);
      yield* mate.turn(fs.writeFileString(mate.inCopy, DAY.replace(">Peaks<", ">Summit peaks<")));
      const after = yield* mate.read(mate.inDesign);
      const { kept } = yield* mate.project
        .copyFor("c1", ["summit"], false)
        .pipe(Effect.tap(({ said }) => said));
      assert.deepStrictEqual(
        [
          made.includes(">Night<"),
          after.includes(">Summit peaks<"),
          after.includes(">Night<"),
          kept,
        ],
        [
          true,
          true,
          false,
          [
            "On home.html your write changed what another conversation of yours changed there, and yours stands. If you meant to keep theirs, put it back.",
          ],
        ],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  40_000,
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |         if (copy !== undefined && now.text === null && there !== file) { →         if (false) {
it.live(
  "DG-REMOVEDAPART: An agent writes whole a page another conversation renamed to dawn.html, which came into its copy unread, and renames it: its own page, kept apart under a free name, goes to dusk.html, the other's dawn.html stays and is in its copy again, and it is told at its next words that dawn.html was not deleted; breaks: its copy and the design differ on dawn.html and the agent believes the page gone",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const mate = yield* juno;
      const copyOf = (c: string) => mate.inCopy.replace("/c1/", `/${c}/`).replace("/home.html", "");
      const design = mate.inDesign.replace("/home.html", "");
      const turnOf = (c: string, act: Effect.Effect<void, PlatformError.PlatformError>) =>
        Effect.gen(function* () {
          yield* mate.project.copyFor(c, ["summit"], false).pipe(Effect.tap(({ said }) => said));
          yield* act;
          yield* Effect.sleep("1500 millis");
          yield* mate.project.turnEnded(c);
          yield* Effect.sleep("1000 millis");
        });
      yield* turnOf("c2", fs.rename(`${copyOf("c2")}/home.html`, `${copyOf("c2")}/dawn.html`));
      // Its copy is made after the rename: dawn.html comes in, unread.
      yield* turnOf("c1", Effect.void);
      yield* turnOf(
        "c1",
        Effect.gen(function* () {
          yield* fs.writeFileString(`${copyOf("c1")}/dawn.html`, DAY.replace(">Peaks<", ">Mine<"));
          yield* Effect.sleep("1500 millis");
          yield* fs.rename(`${copyOf("c1")}/dawn.html`, `${copyOf("c1")}/dusk.html`);
        }),
      );
      const { kept } = yield* mate.project
        .copyFor("c1", ["summit"], false)
        .pipe(Effect.tap(({ said }) => said));
      assert.deepStrictEqual(
        [
          (yield* fs.readDirectory(design)).toSorted(),
          (yield* fs.readDirectory(copyOf("c1"))).toSorted(),
          (yield* mate.read(`${design}/dusk.html`)).includes(">Mine<"),
          kept,
        ],
        [
          ["dawn.html", "design.json", "dusk.html"],
          ["dawn.html", "design.json", "dusk.html"],
          true,
          [
            "dawn.html was not deleted: another conversation of yours changed it since it last came into your copy.",
          ],
        ],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  40_000,
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |         for (const { conversation, key, word } of made) { →         for (const { conversation, key, word } of []) {
it.live(
  "DG-MAKERTOLD: Another conversation renames a page an agent made and then deletes it before the agent's next words: the agent hears one line, the last of them by the name it knows the page by, once; its own removal of a page of its own is told nothing; breaks: the agent believes its page stands, or hears of each act and again at every message",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const mate = yield* juno;
      const copyOf = (c: string) => mate.inCopy.replace("/c1/", `/${c}/`).replace("/home.html", "");
      const turnOf = (c: string, act: Effect.Effect<void, PlatformError.PlatformError>) =>
        Effect.gen(function* () {
          yield* mate.project.copyFor(c, ["summit"], false).pipe(Effect.tap(({ said }) => said));
          yield* act;
          yield* Effect.sleep("1500 millis");
          yield* mate.project.turnEnded(c);
          yield* Effect.sleep("1000 millis");
        });
      yield* turnOf("c1", fs.writeFileString(`${copyOf("c1")}/dawn.html`, DAY));
      yield* turnOf("c1", fs.writeFileString(`${copyOf("c1")}/dusk.html`, EVENING));
      yield* turnOf("c1", fs.remove(`${copyOf("c1")}/dusk.html`));
      yield* turnOf("c2", fs.rename(`${copyOf("c2")}/dawn.html`, `${copyOf("c2")}/noon.html`));
      yield* turnOf("c2", fs.remove(`${copyOf("c2")}/noon.html`));
      const first = yield* mate.project.copyFor("c1", ["summit"], false);
      yield* first.said;
      const again = yield* mate.project.copyFor("c1", ["summit"], false);
      assert.deepStrictEqual(
        [first.kept, again.kept],
        [["Another conversation of yours deleted dawn.html, which you made."], []],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  40_000,
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |           if (atWork.has(conversation) && expected !== null) { →           if (atWork.has(conversation) && expected !== null && on.id !== null) {
it.live(
  "DG-ASIDENEW: A script an agent left running holds a new page open in its copy and has written half of it when the agent's next words bring another conversation's page of that name into the copy; the script writes the rest: both pages stand, the agent's under a free name it is told, and nothing says its page was left unfinished; breaks: the agent's page is gone without a word, or it is told its write was unfinished",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const mate = yield* juno;
      const copyOf = (c: string) => mate.inCopy.replace("/c1/", `/${c}/`).replace("/home.html", "");
      const design = mate.inDesign.replace("/home.html", "");
      const turnOf = (c: string, act: Effect.Effect<void, PlatformError.PlatformError>) =>
        Effect.gen(function* () {
          yield* mate.project.copyFor(c, ["summit"], false).pipe(Effect.tap(({ said }) => said));
          yield* act;
          yield* Effect.sleep("1500 millis");
          yield* mate.project.turnEnded(c);
          yield* Effect.sleep("1000 millis");
        });
      yield* turnOf("c1", Effect.void);
      yield* turnOf("c2", fs.writeFileString(`${copyOf("c2")}/dawn.html`, EVENING));
      const mine = DAY.replace(">Peaks<", ">Mine<");
      const cut = mine.indexOf('class="absolute') + 5;
      const file = yield* fs.open(`${copyOf("c1")}/dawn.html`, { flag: "w" });
      yield* file.write(new TextEncoder().encode(mine.slice(0, cut)));
      yield* file.sync;
      yield* Effect.sleep("300 millis");
      const words = yield* mate.project.copyFor("c1", ["summit"], false);
      yield* words.said;
      yield* file.write(new TextEncoder().encode(mine.slice(cut)));
      yield* Effect.sleep("2500 millis");
      yield* mate.project.turnEnded("c1");
      yield* Effect.sleep("1500 millis");
      const next = yield* mate.project.copyFor("c1", ["summit"], false);
      assert.deepStrictEqual(
        [
          (yield* fs.readDirectory(design)).toSorted(),
          ...(yield* Effect.forEach(["dawn.html", "dawn-2.html"], (one) =>
            mate.read(`${design}/${one}`).pipe(Effect.orElseSucceed(() => "")),
          )).map((text) =>
            text.includes("Lamp") ? "theirs" : text.includes(">Mine<") ? "mine" : "",
          ),
          words.kept,
          next.renamed,
        ],
        [
          ["dawn-2.html", "dawn.html", "design.json", "home.html"],
          "theirs",
          "mine",
          [],
          [{ design: "summit", from: "dawn.html", to: "dawn-2.html", apart: true }],
        ],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  40_000,
);
