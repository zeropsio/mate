// Probe of agent D (reading only): rows design-server-3, 5, 6, 8, 9, 10, faults 1 and az3-01, the whole way.
import * as NodeChild from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import { fileNow, fileOps, type IdText, type OpStep } from "@t3tools/shared/design/ops";

import { AssetSigningKey } from "../../assets/AssetSigningKey.ts";
import * as VcsProcess from "../../vcs/VcsProcess.ts";
import { makeDesignDisk } from "./designDisk.ts";
import { revisionOf } from "./designFiles.ts";
import * as Link from "./designLink.ts";
import { idListOf, idMapOf } from "./designRecord.ts";
import * as Designs from "./Designs.ts";
import * as Project from "./ProjectDesigns.ts";
import { designStanding } from "../../../../../packages/client-runtime/src/zerops/designStanding.ts";
import { clashWords } from "../../../../web/src/components/zerops/designs/people/clashLines.ts";
import { newDesignPath } from "../../../../web/src/components/zerops/designs/panel/designStart.ts";

const ANA = { kind: "person", id: "u-ana", name: "Ana" } as const;
const BEN = { kind: "person", id: "u-ben", name: "Ben" } as const;
const page = (body: string) =>
  "<!doctype html>\n<html>\n<head><title>Home</title></head>\n<body>\n" + body + "</body>\n</html>\n";
const CARD = '  <div class="card">one</div>\n';
const HOME = page("  <h1>Book</h1>\n" + CARD + "  <p>end</p>\n");
const manifest = (name: string) =>
  JSON.stringify({ name, pages: [{ name: "Main", screens: ["home.html"] }] }) + "\n";
const env = {
  ...process.env,
  GIT_AUTHOR_NAME: "Hand",
  GIT_AUTHOR_EMAIL: "hand@example.invalid",
  GIT_COMMITTER_NAME: "Hand",
  GIT_COMMITTER_EMAIL: "hand@example.invalid",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
};
const run = (cwd: string, ...args: ReadonlyArray<string>) =>
  NodeChild.execFileSync("git", args, { cwd, env, encoding: "utf8", maxBuffer: 1 << 28, stdio: ["pipe", "pipe", "pipe"] }).trim();

/** Every git call that failed, by its words. */
const failed: Array<string> = [];
/** Armed: what happens at HQ right before the next push of a Mate gets there. */
const armed: { now: (() => void) | null } = { now: null };
const vcs = Layer.effect(
  VcsProcess.VcsProcess,
  Effect.gen(function* () {
    const real = Context.get(yield* Layer.build(VcsProcess.layer), VcsProcess.VcsProcess);
    return VcsProcess.VcsProcess.of({
      ...real,
      run: (input) =>
        Effect.suspend(() => {
          if (input.args[0] === "push" && armed.now !== null) {
            const act = armed.now;
            armed.now = null;
            act();
          }
          return real.run(input).pipe(
            Effect.tapError((error) =>
              Effect.sync(() => {
                failed.push(input.args.join(" ").slice(0, 300) + " :: " + String((error as { stderr?: string }).stderr ?? error.message));
                try {
                  NodeChild.execFileSync("git", input.args as Array<string>, { cwd: input.cwd, env: { ...env, ...input.env }, stdio: "pipe" });
                } catch (again) {
                  failed.push(String((again as { stderr?: Buffer }).stderr));
                }
              }),
            ),
          );
        }),
    });
  }),
);
const layer = Layer.mergeAll(
  vcs.pipe(Layer.provideMerge(NodeServices.layer)),
  Layer.succeed(AssetSigningKey, { get: Effect.succeed(new Uint8Array(32)) }),
);

/** HQ's repository: a bare one whose main holds the setup, and a checkout for commits by hand. */
const project = Effect.gen(function* () {
  failed.length = 0;
  const fs = yield* FileSystem.FileSystem;
  const root = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
  const hq = root + "/hq.git";
  const hand = root + "/hand";
  run(root, "init", "--quiet", "--bare", "-b", "main", hq);
  run(root, "init", "--quiet", "-b", "main", hand);
  run(hand, "remote", "add", "hq", hq);
  NodeFS.writeFileSync(hand + "/zerops.yml", "zerops: []\n");
  run(hand, "add", "-A");
  run(hand, "commit", "--quiet", "-m", "Setup");
  run(hand, "push", "--quiet", "hq", "main");
  /** A commit by hand on a branch at HQ. */
  const commitOn = (branch: string, message: string, files: Record<string, string | null>) => {
    run(hand, "fetch", "--quiet", "hq");
    run(hand, "checkout", "--quiet", "-B", "work", "refs/remotes/hq/" + branch);
    for (const [file, text] of Object.entries(files)) {
      const at = hand + "/" + file;
      if (text === null) NodeFS.rmSync(at);
      else {
        NodeFS.mkdirSync(at.slice(0, at.lastIndexOf("/")), { recursive: true });
        NodeFS.writeFileSync(at, text);
      }
    }
    run(hand, "add", "-A");
    run(hand, "commit", "--quiet", "--allow-empty", "-m", message);
    run(hand, "push", "--quiet", "hq", "HEAD:refs/heads/" + branch);
  };
  const filesOn = (branch: string, name: string) =>
    run(hq, "ls-tree", "-r", "--name-only", branch, "--", "design/" + name + "/")
      .split("\n")
      .filter((one) => one !== "")
      .map((one) => one.slice(("design/" + name + "/").length));
  const textOn = (branch: string, name: string, file: string) =>
    run(hq, "show", branch + ":design/" + name + "/" + file);
  return { root, hq, hand, commitOn, filesOn, textOn };
});

interface HqSide {
  landings: Array<{ number: number; branch: string }>;
  opens: Array<string>;
  onOpen: (branch: string) => void;
}
/** One Mate of the project. */
const mateOf = (root: string, hq: string, called: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const ws = root + "/" + called;
    yield* fs.makeDirectory(ws + "/app-designs", { recursive: true });
    const link = Context.get(yield* Layer.build(Link.layer), Link.DesignLink);
    const disk = yield* makeDesignDisk;
    const side: HqSide = { landings: [], opens: [], onOpen: () => {} };
    const id = "id-" + called;
    const own = yield* Project.make({
      home: ws + "/app-designs",
      state: ws + "/state",
      disk,
      link,
      agentDrew: () => Effect.void,
      mate: Effect.succeed({ kind: "mate", id, name: called } as const),
      hq: {
        changes: Effect.sync(() => ({ drafts: [], landings: [...side.landings] })),
        standing: () => Effect.succeed(null),
        open: ({ branch }: { branch: string }) =>
          Effect.sync(() => {
            side.opens.push(branch);
            side.onOpen(branch);
            return { _tag: "opened", number: 40 + side.opens.length, branch, joined: false };
          }),
        close: () => Effect.void,
        handOverAgain: () => Effect.succeed(false),
      },
      branchOf: () => Effect.succeed(null),
      askOf: () => Effect.succeed({ by: "person" as const }),
      remote: () => Effect.succeed({ _tag: "remote", remote: { url: hq, env: {} } } as const),
    } as unknown as Parameters<typeof Project.make>[0]);
    const designs = yield* Designs.make({
      root: ws,
      disk,
      copies: Effect.succeed([]),
      settled: Stream.never,
      guide: Effect.succeed("x"),
      project: { home: "app-designs", designs: own, link },
    } as unknown as Parameters<typeof Designs.make>[0]);
    const clashes: Array<unknown> = [];
    yield* Effect.forkScoped(
      own.clashes.pipe(Stream.runForEach((one) => Effect.sync(() => void clashes.push(one)))),
    );
    yield* own.ready;
    const folder = (name: string) => ws + "/app-designs/design/" + name;
    const at = (name: string) => "app-designs/design/" + name;
    const files = (name: string) =>
      (NodeFS.readdirSync(folder(name), { recursive: true }) as Array<string>)
        .filter((one) => NodeFS.statSync(folder(name) + "/" + one).isFile())
        .toSorted();
    const shown = (name: string, file: string): IdText & { list: ReadonlyArray<string> } => {
      const text = NodeFS.readFileSync(folder(name) + "/" + file, "utf8");
      const [one] = own.shownFiles(name, [{ file, text }]) as ReadonlyArray<{ ids: ReadonlyArray<string> }>;
      return { text, ids: idMapOf(one?.ids ?? []), list: one?.ids ?? [] };
    };
    const begin = (name: string, by: typeof ANA | typeof BEN, more: Record<string, string> = {}) =>
      designs.write(
        {
          path: at(name),
          edits: Object.entries({ "design.json": manifest(name), "home.html": HOME, ...more }).map(
            ([file, text]) => ({ file, base: null, text }),
          ),
        } as never,
        by as never,
      );
    let tick = 0;
    /** A person's edit from this Mate's canvas, as steps. */
    const draw = (name: string, by: typeof ANA | typeof BEN, change: (text: string) => string) =>
      Effect.gen(function* () {
        const was = shown(name, "home.html");
        const after = change(was.text);
        const seat = id + ".tab";
        const clock = Math.max(own.orderOf(name).clock, tick) + 1;
        tick = clock;
        const step: OpStep = {
          seat,
          clock,
          file: "home.html",
          ops: fileOps("home.html", was, after, { seat, clock }),
        };
        return yield* designs.write(
          {
            path: at(name),
            edits: [
              {
                file: "home.html",
                base: revisionOf(new TextEncoder().encode(was.text)),
                text: after,
                steps: [{ seat, clock, ops: step.ops }],
              },
            ],
          } as never,
          by as never,
        );
      });
    /** Ana cuts the card and pastes it back, both acts sent in one write: no byte of the page differs. */
    const cutAndPaste = (name: string) =>
      Effect.gen(function* () {
        const was = shown(name, "home.html");
        const seat = id + ".tab";
        const clock = Math.max(own.orderOf(name).clock, tick) + 1;
        tick = clock + 1;
        const without = was.text.replace(CARD, "");
        const cut: OpStep = { seat, clock, file: "home.html", ops: fileOps("home.html", was, without, { seat, clock }) };
        const between = fileNow("home.html", was, [cut]).file!;
        const paste = fileOps("home.html", between, was.text, { seat, clock: clock + 1 });
        return yield* designs.write(
          { path: at(name), edits: [{ file: "home.html", base: revisionOf(new TextEncoder().encode(was.text)), text: was.text, steps: [{ seat, clock, ops: cut.ops }, { seat, clock: clock + 1, ops: paste }] }] } as never,
          ANA as never,
        );
      });
    const sign = (name: string) => {
      const saved = own.standing(name);
      return designStanding({ saved } as never, called, true, { now: Date.now(), drawing: null });
    };
    return { ws, id, link, own, designs, side, clashes, folder, at, files, shown, begin, draw, cutAndPaste, sign };
  });
type MateHere = Effect.Success<ReturnType<typeof mateOf>>;
/** What one Mate tells of its writes reaches the other, as HQ relays it. */
const relay = (from: MateHere, to: MateHere) =>
  Effect.forkScoped(
    from.link.relay((frame) =>
      frame.type === "design-change"
        ? to.link.heard({ ...frame, mate: from.id, run: from.id + "-run" } as never)
        : Effect.void,
    )({ writes: true, moves: true, hands: false } as never),
  );
const quietly = <A, E>(effect: Effect.Effect<A, E, never>) => effect;
const show = (value: unknown) =>
  JSON.stringify(value, (_, one: unknown) => (one instanceof Map ? [...one] : one));

const png = (n: number) =>
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, n, n, n, n]).toString("base64");

for (const [label, name] of [
  ["short", "photo.png"],
  ["long", "a wide photograph of the harbour in the early morning light with boats.png"],
] as const)
  it.live(
    "D-ROW3 " + label + ": two people put two different pictures of one name in at two Mates at the same time, and the project holds both",
    () =>
      Effect.gen(function* () {
        const hq = yield* project;
        const juno = yield* mateOf(hq.root, hq.hq, "Juno");
        const mira = yield* mateOf(hq.root, hq.hq, "Mira");
        yield* juno.begin("shop", ANA);
        yield* juno.own.saveNow("shop");
        yield* mira.own.saveNow("shop");
        const a = yield* juno.designs.putAsset({ path: juno.at("shop"), name, base64: png(1) } as never, ANA as never);
        const b = yield* mira.designs.putAsset({ path: mira.at("shop"), name, base64: png(2) } as never, BEN as never);
        for (const one of [juno, mira, juno, mira]) yield* one.own.saveNow("shop");
        const held = hq.filesOn("design/shop", "shop").filter((one) => one.startsWith("assets/"));
        yield* Effect.sleep("8 seconds");
        const told = clashWords(((mira.clashes[0] as { clashes?: unknown })?.clashes ?? []) as never, (one) => one, "u-ben", [], { own: mira.id, nameOf: () => null });
        const lastByte = (mate: MateHere, file: string) =>
          NodeFS.readFileSync(mate.folder("shop") + "/" + file).at(-1);
        assert.strictEqual(
          show({ pictures: held.length }),
          show({ pictures: 2 }),
          show({ a, b, held, juno: juno.files("shop"), mira: mira.files("shop"), anaSees: lastByte(juno, a.file), benSees: lastByte(mira, b.file), benReads: told, sign: [juno.sign("shop")?.word, mira.sign("shop")?.word] }),
        );
      }).pipe(Effect.scoped, Effect.provide(layer)),
    60_000,
  );

it.live(
  "D-ROW5a: a page beside 400 files the designs ignore is shown in the opened design, as the project holds it",
  () =>
    Effect.gen(function* () {
      const hq = yield* project;
      const juno = yield* mateOf(hq.root, hq.hq, "Juno");
      yield* juno.begin("shop", ANA);
      yield* juno.own.saveNow("shop");
      NodeFS.mkdirSync(juno.folder("shop") + "/data");
      for (let n = 0; n < 400; n++) NodeFS.writeFileSync(juno.folder("shop") + "/data/" + String(n).padStart(3, "0") + ".bin", "x");
      yield* juno.own.saveNow("shop");
      const read = yield* juno.designs.read(juno.at("shop"));
      assert.strictEqual(
        show([...read.state.files.keys()].toSorted()),
        show(["design.json", "home.html"]),
        show({ shown: [...read.state.files.keys()], skipped: read.state.skipped, unread: read.state.unread, project: hq.filesOn("design/shop", "shop") }),
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  60_000,
);

const settled = (hq: Effect.Success<typeof project>, juno: MateHere) =>
  Effect.gen(function* () {
    juno.side.onOpen = (branch) => {
      run(hq.hq, "update-ref", "refs/heads/main", "refs/heads/" + branch);
    };
    yield* juno.begin("shop", ANA);
    yield* juno.own.saveNow("shop");
  });

it.live(
  "D-ROW9: Bring it in answers that it brought main's page in only where the design then holds it",
  () =>
    Effect.gen(function* () {
      const hq = yield* project;
      const juno = yield* mateOf(hq.root, hq.hq, "Juno");
      yield* settled(hq, juno);
      hq.commitOn("main", "Plans by hand", {
        "design/shop/design.json": hq.textOn("design/shop", "shop", "design.json") + "\n",
        "design/shop/home.html": HOME,
        "design/shop/plans.html": page("  <h1>Plans</h1>\n"),
      });
      yield* juno.own.saveNow("shop");
      const before = juno.sign("shop");
      // Another Mate's save of the same design reaches HQ while this press runs.
      armed.now = () => hq.commitOn("design/shop", "Another save", { "design/shop/home.html": HOME.replace("end", "soon") });
      const press = yield* juno.own.bringIn("shop");
      yield* Effect.sleep("4 seconds");
      yield* juno.own.saveNow("shop");
      const after = juno.sign("shop");
      const held = hq.filesOn("design/shop", "shop");
      const disk = juno.files("shop");
      const second = yield* juno.own.bringIn("shop");
      const heldThen = hq.filesOn("design/shop", "shop");
      assert.strictEqual(
        show({ press: press._tag, holdsPlans: held.includes("plans.html") }),
        show({ press: "brought-in", holdsPlans: true }),
        show({ before: [before?.word, before?.step?.label], after: [after?.word, after?.step?.label], held, disk, second, heldThen, disk2: juno.files("shop"), sign2: juno.sign("shop")?.word, clashes: juno.clashes }),
      );
    }).pipe(Effect.scoped, Effect.provide(layer)),
  60_000,
);

for (const [label, branch] of [
  ["its own", "design-merge/shop-0123456789"],
  ["Shop red's", "design-merge/shop-red-0987654321"],
  ["Shop 2's (its duplicate)", "design-merge/shop-2-0987654321"],
] as const)
  it.live(
    "D-ROW10 " + label + ": a design says Merging only while it itself merges",
    () =>
      Effect.gen(function* () {
        const hq = yield* project;
        const juno = yield* mateOf(hq.root, hq.hq, "Juno");
        yield* settled(hq, juno);
        const before = juno.sign("shop");
        juno.side.landings = [{ number: 14, branch }];
        yield* juno.own.saveNow("shop");
        const during = juno.sign("shop");
        juno.side.landings = [];
        yield* juno.own.saveNow("shop");
        const after = juno.sign("shop");
        const said = [before, during, after].map((one) => [one?.word, one?.step?.label ?? null]);
        assert.strictEqual(
          show(said[1]),
          show(label === "its own" ? ["Merging", null] : ["Not merged yet", "Merge"]),
          show(said),
        );
      }).pipe(Effect.scoped, Effect.provide(layer)),
    60_000,
  );

const recordOf = (mate: MateHere, name: string) => {
  const at = mate.ws + "/state/design-records/" + name;
  const read = (file: string) => (NodeFS.existsSync(file) ? JSON.parse(NodeFS.readFileSync(file, "utf8")) : null);
  return { record: read(at + ".json"), log: read(at + "+log.json") };
};

for (const [label, own] of [["alone", false], ["beside a design with a branch, not opened", true], ["beside a third with a branch in its own group", true]] as const)
  it.live(
    "D-NEW " + label + ": a Mate new to the project is given a design that stands on main and has no branch of its own",
    () =>
      Effect.gen(function* () {
        const hq = yield* project;
        hq.commitOn("main", "A design by hand", { "design/shop/design.json": manifest("shop"), "design/shop/home.html": HOME });
        if (own) {
          const juno = yield* mateOf(hq.root, hq.hq, "Juno");
          yield* juno.begin("another", ANA);
          yield* juno.own.saveNow("another");
          if (label.includes("third")) {
            yield* juno.begin("third", ANA);
            yield* juno.own.saveNow("third");
          }
        }
        const mira = yield* mateOf(hq.root, hq.hq, "Mira");
        yield* mira.own.saveNow("another");
        yield* Effect.sleep("5 seconds");
        yield* mira.own.saveNow("another");
        assert.isTrue(NodeFS.existsSync(mira.folder("shop") + "/home.html"), show({ another: mira.own.standing("another") ?? "none", anotherSign: mira.sign("another"), anotherThere: NodeFS.existsSync(mira.folder("another") + "/home.html"), failed: failed.length, why: failed.at(-1), standing: mira.own.standing("shop") ?? "none" }));
      }).pipe(Effect.scoped, Effect.provide(layer)),
    60_000,
  );

void quietly;
void recordOf;
void idListOf;
