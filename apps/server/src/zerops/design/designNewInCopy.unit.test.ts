import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import { diffOps, fileOps } from "@t3tools/shared/design/ops";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";

import { AssetSigningKey } from "../../assets/AssetSigningKey.ts";
import { DesignCopies, layer as copiesLayer } from "../../spi/designCopies.ts";
import { enrichedEvent } from "../../spi/enrich.ts";
import * as VcsProcess from "../../vcs/VcsProcess.ts";
import { makeDesignDisk } from "./designDisk.ts";
import * as Link from "./designLink.ts";
import * as Designs from "./Designs.ts";
import * as Project from "./ProjectDesigns.ts";

const PATH = "app-designs/design/shop";
const ANA = { kind: "person", id: "u-ana", name: "Ana" } as const;
const page = (body: string) =>
  `<!doctype html>\n<html>\n<head><title>Home</title></head>\n<body class="relative w-[1280px] h-[900px] bg-white">\n${body}</body>\n</html>\n`;
const h1 = (words: string) => `<h1 class="absolute left-[40px] top-[40px]">${words}</h1>\n`;
/** Juno, a Mate of a project whose HQ does not answer: its designs, its agent's events, Ana's canvas. */
const juno = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const root = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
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
      standing: () => Effect.succeed(null),
      open: () => Effect.succeed({ _tag: "silent" }),
      close: () => Effect.void,
      handOverAgain: () => Effect.void,
    },
    branchOf: () => Effect.succeed(null),
    askOf: () => Effect.succeed({ by: "person" as const }),
    remote: () =>
      Effect.succeed({ _tag: "remote", remote: { url: `${root}/hq.git`, env: {} } } as const),
  } as unknown as Parameters<typeof Project.make>[0]);
  const calls = yield* Queue.unbounded<Designs.AgentCall>();
  const copies = Context.get(yield* Layer.build(copiesLayer), DesignCopies);
  const designs = yield* Designs.make({
    root: ws,
    disk,
    copies: Effect.succeed([]),
    settled: Stream.never,
    guide: Effect.succeed("x"),
    drawing: Stream.fromQueue(calls),
    project: { home: "app-designs", designs: project, link },
  } as unknown as Parameters<typeof Designs.make>[0]).pipe(
    Effect.provideService(DesignCopies, copies),
  );
  const callOf = Designs.agentCall((thread) => thread);
  /** A provider's event as Claude's adapter shapes it, a thread being its conversation. */
  const say = (event: Record<string, unknown>) =>
    Effect.forEach(
      callOf(
        enrichedEvent({
          provider: "claudeAgent",
          createdAt: "2026-12-28T00:00:00Z",
          ...event,
        } as never).event,
      ),
      (one) => Queue.offer(calls, one),
      { discard: true },
    );
  const call = (
    thread: string,
    id: string,
    tool: string,
    itemType: string,
    input: unknown,
    done: boolean,
  ) =>
    say({
      type: done ? "item.completed" : "item.started",
      threadId: thread,
      itemId: id,
      payload: {
        itemType,
        status: done ? "completed" : "inProgress",
        data: { toolName: tool, input },
      },
    });
  const words = (conversation: string, text: string) =>
    Effect.flatMap(copies.answer, (answer) =>
      answer!
        .beforeWords(conversation, text, false, undefined)
        .pipe(Effect.flatMap(({ text, said }) => Effect.as(said, text))),
    );
  const at = `${ws}/app-designs/design/shop/home.html`;
  // Ana's canvas: what it was told of the page, and her own act on it as a step.
  const told = new Map<string, { text: string; revision: string; ids: ReadonlyArray<string> }>();
  // Who waits for Ana's canvas to be told a home.html that holds what it asks for.
  const waiting: Array<{ readonly holds: (text: string) => boolean; readonly done: () => void }> =
    [];
  let clock = 0;
  yield* Effect.forkScoped(
    designs.subscribe(PATH).pipe(
      Stream.runForEach((event) =>
        Effect.sync(() => {
          const one = event as unknown as {
            clock?: number;
            files?: ReadonlyArray<{
              file: string;
              text: string;
              revision: string;
              ids: ReadonlyArray<string>;
            }>;
          };
          clock = Math.max(clock, one.clock ?? 0);
          for (const file of one.files ?? []) told.set(file.file, file);
          const home = told.get("home.html")?.text;
          for (const one of [...waiting])
            if (home !== undefined && one.holds(home)) {
              waiting.splice(waiting.indexOf(one), 1);
              one.done();
            }
        }),
      ),
    ),
  );
  /** Ana's act on Home; `at`: its stamp, where her step is older than what came before it. */
  const act = (
    change: (text: string) => string,
    at?: (clock: number) => { readonly seat: string; readonly clock: number },
  ) =>
    Effect.gen(function* () {
      const held = told.get("home.html")!;
      const stamp = at === undefined ? { seat: "id-Juno.tab", clock: ++clock } : at(clock);
      const text = change(held.text);
      const ops = diffOps(
        { text: held.text, ids: new Map(held.ids.map((id, n) => [n, id])) },
        text,
        stamp as never,
      );
      yield* designs.write(
        {
          path: PATH,
          edits: [{ file: "home.html", base: held.revision, text, steps: [{ ...stamp, ops }] }],
        } as never,
        ANA as never,
      );
    });
  /** Ana's act on another file than Home: design.json by its entries, a page by likeness. */
  const actOn = (file: string, change: (text: string) => string) =>
    Effect.gen(function* () {
      const held = told.get(file)!;
      const stamp = { seat: "id-Juno.tab", clock: ++clock };
      const text = change(held.text);
      const ops = fileOps(
        file,
        { text: held.text, ids: new Map((held.ids ?? []).map((id, n) => [n, id])) },
        text,
        stamp,
      );
      yield* designs.write(
        {
          path: PATH,
          edits: [{ file, base: held.revision, text, steps: [{ ...stamp, ops }] }],
        } as never,
        ANA as never,
      );
    });
  yield* project.ready;
  yield* designs.write(
    {
      path: PATH,
      edits: [
        {
          file: "design.json",
          base: null,
          text: `${JSON.stringify({ name: "Shop", pages: [{ name: "Main", screens: ["home.html"] }] })}\n`,
        },
        { file: "home.html", base: null, text: page(h1("Old")) },
      ],
    } as never,
    ANA as never,
  );
  yield* Effect.sleep("4 seconds");
  /** Until Ana's canvas is told a home.html that holds what `holds` asks for. */
  const toldHome = (holds: (text: string) => boolean) =>
    Effect.callback<void>((resume) => {
      const home = told.get("home.html")?.text;
      if (home !== undefined && holds(home)) resume(Effect.void);
      else waiting.push({ holds, done: () => resume(Effect.void) });
    });
  /** Until the project's list holds a design at `path`; none in ten seconds is none. */
  const listed = (path: string) =>
    designs.list.pipe(
      Stream.filter(({ designs: all }) => all.some((one) => one.path === path)),
      Stream.runHead,
      Effect.timeoutOption("10 seconds"),
    );
  const clashed: Array<unknown> = [];
  yield* Effect.forkScoped(
    project.clashes.pipe(Stream.runForEach((one) => Effect.sync(() => clashed.push(one)))),
  );
  return { say, call, words, act, actOn, at, ws, toldHome, told, listed, clashed };
});

const layer = Layer.mergeAll(
  VcsProcess.layer.pipe(Layer.provideMerge(NodeServices.layer)),
  Layer.succeed(AssetSigningKey, { get: Effect.succeed(new Uint8Array(32)) }),
);

const MANIFEST = (name: string) =>
  `${JSON.stringify({ name, pages: [{ name: "Main", screens: ["home.html"] }] })}\n`;

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |         const known = yield* Effect.filter(named, knownOrSaid); →         const known = named;
it.live(
  "DG-NEWNAMED: Words that name a design by a folder nobody has (bench-dawn, to be made from bench) keep the project's path: no copy of nothing is made, so the agent makes it where the project's designs are; breaks: the words name an empty copy, the agent makes the design there, and it is in nobody's list of designs",
  () =>
    Effect.gen(function* () {
      const mate = yield* juno;
      const words = yield* mate.words(
        "cA",
        "Copy app-designs/design/shop to app-designs/design/bench-dawn and name it Bench dawn",
      );
      assert.deepStrictEqual(
        [
          words.includes("app-designs/design/bench-dawn"),
          words.includes(".drawing/cA/design/shop"),
        ],
        [true, true],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  30_000,
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |       for (const name of names.filter(isDesignName)) yield* takeInNew(conversation, name); →       for (const name of names.filter(isDesignName)) yield* Effect.void;
it.live(
  "DG-NEWINCOPY: A design an agent makes beside its copy of Shop, in its own copies' folder (bench-dawn, a page and its design.json), is a new design of the project at its next call's end, its folder then the copy of it; breaks: the new design stands only in the copies' folder, in nobody's list, until a sweep deletes it",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const mate = yield* juno;
      yield* mate.words("cA", "Work on app-designs/design/shop please");
      const made = `${mate.ws}/app-designs/.drawing/cA/design/bench-dawn`;
      yield* fs.makeDirectory(made, { recursive: true });
      yield* fs.writeFileString(`${made}/design.json`, MANIFEST("Bench dawn"));
      yield* fs.writeFileString(`${made}/home.html`, page("<h1>Dawn</h1>\n"));
      yield* mate.call(
        "cA",
        "w1",
        "Bash",
        "command_execution",
        { command: `cp -r x ${made}` },
        true,
      );
      // Taken at its call's end, whenever that end is handled.
      yield* mate.listed("app-designs/design/bench-dawn");
      const there = `${mate.ws}/app-designs/design/bench-dawn/home.html`;
      const atEnd =
        (yield* fs.exists(there)) && (yield* fs.readFileString(there)).includes(">Dawn<");
      yield* mate.words("cB", "Something else");
      yield* Effect.sleep("1500 millis");
      assert.deepStrictEqual([atEnd, yield* fs.exists(`${made}/home.html`)], [true, true]);
    }).pipe(Effect.scoped, Effect.provide(layer)),
  30_000,
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |         if (yield* takeInNew(conversation, name)) continue; →         if (false) continue;
it.live(
  "DG-NEWSWEPT: A design a conversation's process made in its copies' folder after its last call, which no record holds, is taken into the project by the next words' sweep of such folders, never deleted by it; breaks: another conversation's words delete the new design's only files",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const mate = yield* juno;
      yield* mate.words("cA", "Work on app-designs/design/shop please");
      const made = `${mate.ws}/app-designs/.drawing/cA/design/bench-dawn`;
      yield* fs.makeDirectory(made, { recursive: true });
      yield* fs.writeFileString(`${made}/home.html`, page("<h1>Dawn</h1>\n"));
      yield* mate.words("cB", "Something else");
      yield* Effect.sleep("1500 millis");
      assert.deepStrictEqual(
        [
          yield* fs.exists(`${mate.ws}/app-designs/design/bench-dawn/home.html`),
          yield* fs.exists(`${made}/home.html`),
        ],
        [true, true],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  30_000,
);

// witness: apps/server/src/zerops/design/designSteps.ts |       if (seen(op.id)) return [op]; →       if (!seen(op.id)) return []; else return [op];
it.live(
  "DG-PUTBACKHERS: An agent that puts its first page back whole in its copy, after Ana drew a box on that page, has the rest of its page go in, her box stand, and is told once at its next words that her box stayed; breaks: the put-back goes in silently, or not at all, and the agent believes the page is its old one",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const mate = yield* juno;
      const copy = `${mate.ws}/app-designs/.drawing/cA/design/shop/home.html`;
      const body = (look: string) => page(h1("Old")).replace("bg-white", look);
      const write = (n: string, text: string) =>
        Effect.andThen(fs.writeFileString(copy, text), () =>
          mate.call("cA", n, "Bash", "command_execution", { command: `cat > ${copy}` }, true),
        );
      yield* mate.words("cA", "Work on app-designs/design/shop please");
      yield* write("w1", body("bg-brand"));
      yield* mate.toldHome((text) => text.includes("bg-brand"));
      yield* mate.words("cA", "Another look please");
      yield* write("w2", body("bg-ink"));
      yield* mate.toldHome((text) => text.includes("bg-ink"));
      yield* mate.act((text) =>
        text.replace(
          "</body>",
          '<div data-name="Rectangle" class="absolute left-[320px]">Ana box</div>\n</body>',
        ),
      );
      yield* mate.toldHome((text) => text.includes("Ana box"));
      yield* mate.words("cA", "Put the first one back");
      yield* write("w3", body("bg-brand"));
      yield* mate.toldHome((text) => text.includes("bg-brand") && text.includes("Ana box"));
      const after = yield* mate.words("cA", "Thanks");
      const design = yield* fs.readFileString(mate.at);
      assert.deepStrictEqual(
        [
          design.includes("bg-brand"),
          design.includes("Ana box"),
          after.includes(
            "Part of what you wrote on home.html did not go in: Ana's changes there stand.",
          ),
        ],
        [true, true, true],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  60_000,
);

// witness: apps/server/src/zerops/design/designSteps.ts |       (by?.kind === "person" →       (by?.kind === "person" && false
it.live(
  "DG-RENAMEDONTO: An agent whose copy was put in before Ana typed on home.html renames home.html onto other.html, a page that stood, never having seen her words: her words are no loss, home.html stands with them, the agent's page goes in under the new name, and the agent is told once; breaks: the rename removes home.html with her words in it and nobody tells her",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const mate = yield* juno;
      const dir = `${mate.ws}/app-designs/.drawing/cA/design/shop`;
      const other = page(h1("Other"));
      yield* mate.words("cA", "Work on app-designs/design/shop please");
      yield* fs.writeFileString(`${dir}/other.html`, other);
      yield* mate.call(
        "cA",
        "w1",
        "Bash",
        "command_execution",
        { command: `cat > ${dir}/other.html` },
        true,
      );
      yield* Effect.sleep("2 seconds");
      yield* mate.words("cA", "Rename the home page please");
      yield* mate.act((text) => text.replace(">Old<", ">Ana's words<"));
      yield* mate.toldHome((text) => text.includes("Ana's words"));
      yield* fs.rename(`${dir}/home.html`, `${dir}/other.html`);
      yield* mate.call(
        "cA",
        "w2",
        "Bash",
        "command_execution",
        { command: `mv ${dir}/home.html ${dir}/other.html` },
        true,
      );
      yield* Effect.sleep("2 seconds");
      const after = yield* mate.words("cA", "Thanks");
      const home = `${mate.ws}/app-designs/design/shop/home.html`;
      const homeNow = (yield* fs.exists(home)) ? yield* fs.readFileString(home) : null;
      const otherNow = yield* fs.readFileString(`${mate.ws}/app-designs/design/shop/other.html`);
      assert.deepStrictEqual(
        [
          homeNow?.includes("Ana's words") ?? false,
          otherNow.includes(">Old<"),
          after.includes("home.html"),
        ],
        [true, true, true],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  60_000,
);

// witness: apps/server/src/zerops/design/designSteps.ts |       (by?.kind === "person" →       (by?.kind === "person" && false
it.live(
  "DG-RENAMEROWS: The law's rows a rename and a list in design.json play through a copy: a mv to a free name after Ana typed in the page, unseen, leaves the page standing twice, hers with her words, the agent told and she not; a mv onto Home after she typed in Home, unseen, leaves her words standing on Home; design.json written from an older copy that lacks the list she added keeps her list; breaks: a rename or a list write takes away what a person did that the agent never saw, without a word",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const mate = yield* juno;
      const dir = `${mate.ws}/app-designs/.drawing/cA/design/shop`;
      const design = `${mate.ws}/app-designs/design/shop`;
      const read = (file: string) =>
        Effect.flatMap(fs.exists(`${design}/${file}`), (there) =>
          there ? fs.readFileString(`${design}/${file}`) : Effect.succeed(null),
        );
      const run = (n: string, command: string) =>
        mate.call("cA", n, "Bash", "command_execution", { command }, true);
      // E3: her list in design.json, unseen; the agent writes design.json from its copy, renamed.
      yield* mate.words("cA", "Work on app-designs/design/shop please");
      yield* mate.actOn("design.json", (text) => {
        const json = JSON.parse(text) as { pages: Array<{ name: string; screens: Array<string> }> };
        json.pages.push({ name: "Phone", screens: ["home.html"] });
        return `${JSON.stringify(json)}\n`;
      });
      yield* Effect.sleep("2 seconds");
      const copied = JSON.parse(yield* fs.readFileString(`${dir}/design.json`)) as { name: string };
      yield* fs.writeFileString(
        `${dir}/design.json`,
        `${JSON.stringify({ ...copied, name: "Shop two" })}\n`,
      );
      yield* run("w1", `python3 rename.py ${dir}/design.json`);
      yield* Effect.sleep("2 seconds");
      const list = JSON.parse((yield* read("design.json")) ?? "{}") as {
        name?: string;
        pages?: Array<{ name: string }>;
      };
      // E2: her words on Home, unseen; the agent moves its other page onto Home.
      yield* fs.writeFileString(`${dir}/other.html`, page(h1("Other")));
      yield* run("w2", `cat > ${dir}/other.html`);
      yield* Effect.sleep("2 seconds");
      yield* mate.words("cA", "Put the other page in Home's place");
      yield* mate.act((text) => text.replace(">Old<", ">Ana's words<"));
      yield* mate.toldHome((text) => text.includes("Ana's words"));
      yield* fs.rename(`${dir}/other.html`, `${dir}/home.html`);
      yield* run("w3", `mv ${dir}/other.html ${dir}/home.html`);
      yield* Effect.sleep("2 seconds");
      const home = (yield* read("home.html")) ?? "";
      // E1: her words on Home, unseen; the agent moves Home to a free name.
      yield* mate.words("cA", "Rename Home please");
      yield* mate.act((text) => text.replace("Ana's words", "Ana's later words"));
      yield* mate.toldHome((text) => text.includes("Ana's later words"));
      yield* fs.rename(`${dir}/home.html`, `${dir}/start.html`);
      yield* run("w4", `mv ${dir}/home.html ${dir}/start.html`);
      yield* Effect.sleep("2 seconds");
      const said = yield* mate.words("cA", "Thanks");
      assert.deepStrictEqual(
        [
          list.name,
          (list.pages ?? []).some((one) => one.name === "Phone"),
          home.includes("Ana's words"),
          ((yield* read("home.html")) ?? "").includes("Ana's later words"),
          (yield* read("start.html")) !== null,
          said.includes("home.html was not deleted"),
        ],
        ["Shop two", true, true, true, true, true],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  90_000,
);

// witness: packages/shared/src/design/ops.ts |       lose(one, holderGone(one.op)); →       lose(one, null);
it.live(
  "DG-AGENTLOSTTOLD: What of an agent's write does not stand is told to the agent once at its next words, by whom and before seeing it: its class on a box Ana deleted after its copy was put in; its words put into such a box (one line, not two); its new words taken as the paragraph's own words, the paragraph deleted by Ana before she saw them, her deletion coming after its write; and nothing where Ana deleted its words having seen them; breaks: the agent's words stand nowhere and it is told nothing of its writes",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const mate = yield* juno;
      const copy = `${mate.ws}/app-designs/.drawing/cA/design/shop/home.html`;
      const said: Array<string> = [];
      const write = (n: string, text: string) =>
        Effect.andThen(fs.writeFileString(copy, text), () =>
          mate.call("cA", n, "Bash", "command_execution", { command: `cat > ${copy}` }, true),
        );
      const card = (form: string) =>
        `<div data-name="Card" class="absolute left-[320px]">Card ${form}</div>`;
      for (const form of ["class", "insert", "words", "seen"]) {
        yield* mate.act((text) => text.replace("</body>", `${card(form)}\n</body>`));
        yield* mate.toldHome((text) => text.includes(`Card ${form}`));
        yield* mate.words("cA", `Work on app-designs/design/shop please (${form})`);
        const saw = yield* fs.readFileString(copy);
        const gone = (text: string) =>
          text.replace(/<div data-name="Card"[^>]*>[^<]*<\/div>\n/u, "");
        if (form === "class" || form === "insert") {
          yield* mate.act(gone);
          yield* mate.toldHome((text) => !text.includes(`Card ${form}`));
        }
        const wrote =
          form === "class"
            ? saw.replace(`left-[320px]">Card ${form}`, `left-[320px] rounded">Card ${form}`)
            : form === "insert"
              ? saw.replace(`>Card ${form}</div>`, `>Card ${form}<p>Agent words</p></div>`)
              : saw.replace(`>Card ${form}</div>`, `>Body ${form}</div>`);
        yield* write(`w-${form}`, wrote);
        yield* Effect.sleep("2500 millis");
        // Her deletion stamped before its write, coming after it (she had not seen its words);
        // or after its words came to her canvas (she had).
        if (form === "words") {
          yield* mate.act(gone, (clock) => ({ seat: "id-Juno.tab2", clock: clock - 1 }));
          yield* mate.toldHome((text) => !text.includes(`Body ${form}`));
        }
        if (form === "seen") {
          yield* mate.toldHome((text) => text.includes(`Body ${form}`));
          yield* mate.act(gone);
          yield* mate.toldHome((text) => !text.includes(`Body ${form}`));
        }
        yield* Effect.sleep("1500 millis");
        said.push(
          (yield* mate.words("cA", "Thanks"))
            .split("\n")
            .filter((line) => line.startsWith("On home.html"))
            .join(" | "),
        );
      }
      const read = "Read the page again before you say what it holds.";
      assert.deepStrictEqual(said, [
        `On home.html, Ana deleted the text your change was on, before seeing it. ${read}`,
        `On home.html, Ana deleted the text your “Card insert” stood in, before seeing it. ${read}`,
        `On home.html, Ana deleted the text your “Body words” stood in, before seeing it. ${read}`,
        "",
      ]);
    }).pipe(Effect.scoped, Effect.provide(layer)),
  120_000,
);

// witness: apps/server/src/zerops/design/Designs.ts |     const lanes = makeSendLanes(); →     const all = makeSendLanes(), lanes = (_: string, effect: never) => all("one", effect);
it.live(
  "DG-ONESTREAM: A conversation's look at a page is taken at once while another conversation's turn end tries its put-in for seconds under a writer that never rests: it then writes that page whole, as one that read it; breaks: the look waits behind the other turn's end, its write is taken first, and its page goes to a second name though it read it",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const mate = yield* juno;
      const copyOf = (c: string) => `${mate.ws}/app-designs/.drawing/${c}/design/shop`;
      const design = `${mate.ws}/app-designs/design/shop`;
      const ended = (c: string) => mate.say({ type: "turn.completed", threadId: c, payload: {} });
      yield* mate.words("cA", "Work on app-designs/design/shop please");
      yield* mate.words("cB", "Work on app-designs/design/shop please");
      // cA's new page; a put-in at cB's next words brings it into cB's copy.
      yield* fs.writeFileString(`${copyOf("cA")}/p0.html`, page(h1("Cart one")));
      yield* mate.call(
        "cA",
        "a1",
        "Bash",
        "command_execution",
        { command: `cat > ${copyOf("cA")}/p0.html` },
        true,
      );
      yield* ended("cA");
      yield* Effect.sleep("1500 millis");
      yield* mate.words("cB", "Look at the cart");
      yield* mate.words("cA", "Keep going");
      let going = true;
      let n = 0;
      const writer = yield* Effect.forkChild(
        Effect.gen(function* () {
          while (going) {
            n += 1;
            yield* fs.writeFileString(`${copyOf("cA")}/home.html`, page(h1(`Home v${String(n)}`)));
            yield* Effect.sleep("5 millis");
          }
        }),
      );
      // Ana's change: cA's turn end has something to put in, and its writer never lets it.
      yield* mate.act((text) => text.replace("</body>", "<p>Ana</p>\n</body>"));
      yield* Effect.sleep("200 millis");
      yield* ended("cA");
      yield* Effect.sleep("100 millis");
      yield* mate.call(
        "cB",
        "b1",
        "Bash",
        "command_execution",
        { command: `cat ${copyOf("cB")}/p0.html` },
        true,
      );
      yield* Effect.sleep("300 millis");
      yield* fs.writeFileString(`${copyOf("cB")}/p0.html`, page(h1("Cart two")));
      yield* mate.call(
        "cB",
        "b2",
        "Bash",
        "command_execution",
        { command: `cat > ${copyOf("cB")}/p0.html` },
        true,
      );
      yield* Effect.sleep("6000 millis");
      going = false;
      yield* Fiber.join(writer);
      yield* ended("cB");
      yield* Effect.sleep("1500 millis");
      const pages = (yield* fs.readDirectory(design))
        .filter((file) => file.endsWith(".html"))
        .toSorted();
      assert.deepStrictEqual(
        [pages, (yield* fs.readFileString(`${design}/p0.html`)).includes("Cart two")],
        [["home.html", "p0.html"], true],
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  60_000,
);

/**
 * An agent makes bench-dawn in its copies' folder; another conversation's words come `when` its
 * call's end has made it a design of the project (listed) and before its copy is given it, or later;
 * the agent then writes about.html and edits home.html in its copy of it.
 */
const wordsWhileTakenIn = (when: "listed" | "after") =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const mate = yield* juno;
    yield* mate.words("cA", "Work on app-designs/design/shop please");
    const made = `${mate.ws}/app-designs/.drawing/cA/design/bench-dawn`;
    yield* fs.makeDirectory(made, { recursive: true });
    yield* fs.writeFileString(`${made}/design.json`, MANIFEST("Bench dawn"));
    yield* fs.writeFileString(`${made}/home.html`, page("<h1>Dawn</h1>\n"));
    yield* mate.call("cA", "w1", "Bash", "command_execution", { command: `cp -r x ${made}` }, true);
    yield* mate.listed("app-designs/design/bench-dawn");
    if (when === "after") yield* Effect.sleep("1500 millis");
    yield* mate.words("cB", "Something else");
    yield* fs.makeDirectory(made, { recursive: true });
    yield* fs.writeFileString(`${made}/about.html`, page("<h1>About</h1>\n"));
    const home = (yield* fs.exists(`${made}/home.html`))
      ? yield* fs.readFileString(`${made}/home.html`)
      : page("<h1>Dawn</h1>\n");
    yield* fs.writeFileString(`${made}/home.html`, home.replace(">Dawn<", ">Dawn and dusk<"));
    yield* mate.call(
      "cA",
      "w2",
      "Bash",
      "command_execution",
      { command: `cd ${made} && cat > about.html && sed -i s/Dawn/x/ home.html` },
      true,
    );
    const there = `${mate.ws}/app-designs/design/bench-dawn`;
    yield* mate.listed("app-designs/design/bench-dawn");
    const stands = Effect.gen(function* () {
      return {
        about: yield* fs.exists(`${there}/about.html`),
        home: (yield* fs.readFileString(`${there}/home.html`)).includes("Dawn and dusk"),
      };
    });
    // One take writes both, one after the other: read once both stand.
    let now = yield* stands;
    for (let look = 0; look < 200 && !(now.about && now.home); look += 1) {
      yield* Effect.sleep("50 millis");
      now = yield* stands;
    }
    return {
      designs: (yield* fs.readDirectory(`${mate.ws}/app-designs/design`)).toSorted(),
      ...now,
    };
  }).pipe(Effect.scoped);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |     disk.lockOf(copyFolderOf(conversation, name)).withPermits(1); →     <A, E, R>(one: Effect.Effect<A, E, R>) => one;
it.live(
  "DG-NEWNOTTWICE: Another conversation's words that come while a call's end takes a new design of an agent's copies' folder in (made a design of the project, its copy not given yet) wait for that take-in: the design is one, and what the agent writes there next goes into it; breaks: the words' sweep takes the same folder in again under a free name, bench-dawn-2, and the agent's next pages and edits land in that second design",
  () =>
    Effect.gen(function* () {
      const wanted = { designs: ["bench-dawn", "shop"], about: true, home: true };
      // The words at the moment it is listed, several times: that moment is short and busy.
      const whens = ["listed", "listed", "listed", "listed", "after"] as const;
      assert.deepStrictEqual(
        yield* Effect.forEach(whens, wordsWhileTakenIn),
        whens.map(() => wanted),
      );
    }).pipe(Effect.provide(layer)),
  120_000,
);

/**
 * Ana types on Home after the agent's copy was put in, unseen; its next call moves Home on and
 * edits it (`moved`: the edit a link and a title, or a rewrite of nearly all of it), or takes it
 * away (`rm`). `order`: whether the watch takes it before the call ends, or the call ends first.
 */
const movedWithHerWords = (how: "moved" | "rewritten" | "rm", order: "watch" | "end") =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const mate = yield* juno;
    const dir = `${mate.ws}/app-designs/.drawing/cA/design/shop`;
    const design = `${mate.ws}/app-designs/design/shop`;
    const run = (n: string, command: string) =>
      mate.call("cA", n, "Bash", "command_execution", { command }, true);
    yield* mate.act((text) =>
      text.replace(
        "</h1>",
        "</h1>\n<p>Find the shop on the corner of the old harbour street by the blue door</p>",
      ),
    );
    yield* mate.toldHome((text) => text.includes("blue door"));
    yield* mate.words("cA", "Rename Home to Find us in app-designs/design/shop please");
    yield* run("g1", `D=${dir}; grep -rniE 'home' $D; echo ---; cat $D/design.json`);
    yield* mate.act((text) => text.replace(">Old<", ">Old ana kelp<"));
    yield* mate.toldHome((text) => text.includes("ana kelp"));
    yield* Effect.sleep("500 millis");
    const held = yield* fs.readFileString(`${dir}/home.html`);
    if (how === "rm") yield* fs.remove(`${dir}/home.html`);
    else {
      yield* fs.rename(`${dir}/home.html`, `${dir}/find-us.html`);
      yield* fs.writeFileString(
        `${dir}/find-us.html`,
        how === "moved"
          ? held.replace("<title>Home</title>", "<title>Find us</title>")
          : page(h1("Find us") + "<p>Open daily from nine with fresh bread and coffee</p>\n"),
      );
    }
    if (order === "watch") yield* Effect.sleep("1500 millis");
    yield* run(
      "m1",
      how === "rm"
        ? `cd ${dir} && rm home.html`
        : `cd ${dir} && mv home.html find-us.html && mv home-phone.html find-us-phone.html && sed -i -e 's/data-go="home\\.html"/data-go="find-us.html"/g' -e 's/data-go="home-phone\\.html"/data-go="find-us-phone.html"/g' *.html parts/*.html && sed -i -e 's/<title>Home/<title>Find us/' find-us.html find-us-phone.html`,
    );
    yield* Effect.sleep("2 seconds");
    const said = yield* mate.words("cA", "Thanks");
    const read = (file: string) =>
      Effect.flatMap(fs.exists(`${design}/${file}`), (there) =>
        there ? fs.readFileString(`${design}/${file}`) : Effect.succeed(null),
      );
    const clashes = (
      mate.clashed as ReadonlyArray<{
        readonly clashes: ReadonlyArray<{
          readonly file: string;
          readonly kind: string;
          readonly who: ReadonlyArray<{ readonly name: string }>;
          readonly lost: ReadonlyArray<{ readonly name: string }>;
        }>;
      }>
    ).flatMap((one) => one.clashes);
    return {
      home: (yield* read("home.html"))?.includes("ana kelp") ?? null,
      findUs: (yield* read("find-us.html")) !== null,
      told: said.includes("home.html was not deleted: Ana changed it since"),
      hers: clashes
        .filter(({ kind }) => kind === "gone")
        .map(
          ({ file, who, lost }) =>
            `${who.map(({ name }) => name).join()} deleted ${file}, ${lost.map(({ name }) => name).join()}'s change in it`,
        ),
    };
  }).pipe(Effect.scoped);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |                       ? alike(before, read.text) →                       ? 0
it.live(
  "DG-MOVEDWITHWORDS: Ana types on Home after the agent's copy was put in; its next call moves Home to find-us.html and edits it on the way (a sed over the pages' links and its title): Home stands with her words beside find-us.html, the agent is told and she is told nothing; whether the watch takes the call's writes before its end or not; breaks: her words stand nowhere and nobody is told",
  () =>
    Effect.gen(function* () {
      const kept = { home: true, findUs: true, told: true, hers: [] };
      assert.deepStrictEqual(
        [yield* movedWithHerWords("moved", "watch"), yield* movedWithHerWords("moved", "end")],
        [kept, kept],
      );
    }).pipe(Effect.provide(layer)),
  120_000,
);

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |             ...goneOver, →             ...[],
it.live(
  "DG-GONETELLSHER: Ana types on Home after the agent's copy was put in; its next call moves Home on and rewrites it nearly whole, or takes it away with rm: Home goes, and Ana is told that Juno deleted it with her change in it; whether the watch takes the call's writes before its end or not; breaks: her words stand nowhere and she is told nothing",
  () =>
    Effect.gen(function* () {
      const plays = [];
      for (const how of ["rewritten", "rm"] as const)
        for (const order of ["watch", "end"] as const)
          plays.push(yield* movedWithHerWords(how, order));
      const gone = (findUs: boolean) => ({
        home: null,
        findUs,
        told: false,
        hers: ["Juno deleted home.html, Ana's change in it"],
      });
      assert.deepStrictEqual(plays, [gone(true), gone(true), gone(false), gone(false)]);
    }).pipe(Effect.provide(layer)),
  180_000,
);

/** A page of four parts, as an agent makes one. */
const SITE = page(
  `<header data-name="Header" class="p-4"><p>Our line</p></header>\n<section data-name="Intro" class="p-8"><p>Welcome aboard</p></section>\n<section data-name="Find us" class="p-8"><h2>Find us</h2><p>By the harbour</p></section>\n<footer data-name="Footer" class="p-4"><p>Open daily</p></footer>\n`,
);

/**
 * A conversation makes a page in its first turn; Ana and Ben add lines to it; in its second turn it
 * reads the page and Edits one section in before the footer. `order`: the watch takes the edit
 * before the call's end, or the call ends first. The step it is taken as, by its ops' kinds.
 */
const smallEdit = (order: "watch" | "end") =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const mate = yield* juno;
    const dir = `${mate.ws}/app-designs/.drawing/cA/design/shop`;
    const ended = (c: string) => mate.say({ type: "turn.completed", threadId: c, payload: {} });
    yield* mate.words("cA", "Make the page in app-designs/design/shop please");
    yield* fs.writeFileString(`${dir}/home.html`, SITE);
    yield* mate.call(
      "cA",
      "w1",
      "Bash",
      "command_execution",
      { command: `cat > ${dir}/home.html` },
      true,
    );
    yield* ended("cA");
    yield* mate.toldHome((text) => text.includes("Welcome aboard"));
    for (const line of ["Ana's line", "Ben's line"]) {
      yield* mate.act((text) => text.replace("</body>", `<p class="w-fit">${line}</p>\n</body>`));
      yield* mate.toldHome((text) => text.includes(line));
    }
    yield* Effect.sleep("1500 millis");
    // What people were told of the first turn's page, written over the one Ana began with.
    const toldBefore = mate.clashed.length;
    yield* mate.words("cA", "Add a section Good to know before the footer");
    yield* mate.call("cA", "r1", "Read", "file_read", { file_path: `${dir}/home.html` }, true);
    const held = yield* fs.readFileString(`${dir}/home.html`);
    yield* fs.writeFileString(
      `${dir}/home.html`,
      held.replace(
        "\n<footer",
        '\n<section data-name="Good to know" class="p-8"><p>Dogs welcome</p></section>\n<footer',
      ),
    );
    if (order === "watch") yield* Effect.sleep("1500 millis");
    yield* mate.call(
      "cA",
      "e1",
      "Edit",
      "file_change",
      {
        file_path: `${dir}/home.html`,
        old_string: "\n<footer",
        new_string: "\n<section>\n<footer",
      },
      true,
    );
    yield* Effect.sleep("2000 millis");
    const record = JSON.parse(
      yield* fs.readFileString(`${mate.ws}/state/design-records/shop.json`),
    ) as {
      readonly mine: ReadonlyArray<{
        readonly step: {
          readonly seat: string;
          readonly file: string;
          readonly ops: ReadonlyArray<{ readonly op: string }>;
          readonly saw?: unknown;
        };
      }>;
    };
    const last = record.mine.findLast(({ step }) => step.file === "home.html")!.step;
    return {
      ops: last.ops.map(({ op }) => op),
      anew: last.saw !== undefined,
      told: mate.clashed.length - toldBefore,
    };
  }).pipe(Effect.scoped);

// witness: packages/shared/src/design/ops.ts |   const put = applyOps(file, before.text, before.ids, first.ops, stamp); →   const put = applyOps(file, before.text, before.ids, first.ops, { seat: "", clock: 0 });
it.live(
  "DG-SMALLCHANGE: A conversation makes a page in its first turn; Ana and Ben add lines to it; in its second turn it reads the page and Edits one section in before the footer: the step is that one section put in, nothing of the page said anew, every other part keeping its id, nobody told of anything; whether the watch takes the edit before the call's end or not; breaks: every part of the page is deleted and put in anew under new ids, and people are told their lines were deleted though they stand",
  () =>
    Effect.gen(function* () {
      const small = { ops: ["insert"], anew: false, told: 0 };
      assert.deepStrictEqual([yield* smallEdit("watch"), yield* smallEdit("end")], [small, small]);
    }).pipe(Effect.provide(layer)),
  120_000,
);
