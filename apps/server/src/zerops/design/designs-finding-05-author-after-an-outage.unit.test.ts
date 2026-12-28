// @effect-diagnostics nodeBuiltinImport:off
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import { AssetSigningKey } from "../../assets/AssetSigningKey.ts";
import { enrichedEvent } from "../../spi/enrich.ts";
import * as VcsProcess from "../../vcs/VcsProcess.ts";
import { DesignCopies, layer as copiesLayer } from "../../spi/designCopies.ts";
import { makeDesignDisk } from "./designDisk.ts";
import * as Link from "./designLink.ts";
import * as Designs from "./Designs.ts";
import * as Project from "./ProjectDesigns.ts";

import { diffOps, fileNow } from "@t3tools/shared/design/ops";
import type { DesignEvent } from "@t3tools/contracts";
void fileNow;
/** A canvas open on the design at a Mate: what it was told, and a person's own act on a page as steps. */
const canvasOn = (mate: { designs: { subscribe: any; write: any }; id: string }, who: { kind: "person"; id: string; name: string }, tab: string) =>
  Effect.gen(function* () {
    const told: Array<any> = [];
    const files = new Map<string, any>();
    let clock = 0;
    const seat = `${mate.id}.${tab}`;
    yield* Effect.forkScoped((mate.designs.subscribe("app-designs/design/shop") as Stream.Stream<DesignEvent>).pipe(Stream.runForEach((e: any) => Effect.sync(() => {
      told.push(e); clock = Math.max(clock, e.clock ?? 0);
      for (const f of e.files ?? []) files.set(f.file, f);
    }))));
    let last: { seat: string; clock: number } | null = null;
    const act = (file: string, change: (text: string) => string) => Effect.gen(function* () {
      const held = files.get(file)!;
      const stamp = { seat, clock: ++clock };
      last = stamp;
      const text = change(held.text);
      const ops = diffOps({ text: held.text, ids: new Map(held.ids.map((id: string, at: number) => [at, id])) }, text, stamp as never);
      const answer: any = yield* mate.designs.write({ path: "app-designs/design/shop", edits: [{ file, base: held.revision, text, steps: [{ ...stamp, ops }] }] } as never, who as never);
      assert.strictEqual(answer._tag, "written");
      for (const f of answer.files ?? []) files.set(f.file, f);
      return stamp;
    });
    const losses = (from = 0) => told.slice(from).flatMap((e) => (e.clashes ?? []).map((c: any) => ({ lost: c.lost.map((l: any) => l.name).join(), who: c.who.map((l: any) => l.name).join(), file: c.file, gone: c.kind ?? c.gone, words: c.words, back: c.back ?? undefined })));
    return { told, files, act, losses, last: () => last };
  });
import * as Fiber from "effect/Fiber";
import * as Scope from "effect/Scope";

const git = (cwd: string, ...args: string[]) =>
  NodeChildProcess.execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" } }).trim();
const tryGit = (cwd: string, ...args: string[]) => { try { return git(cwd, ...args); } catch { return ""; } };
const ANA = { kind: "person", id: "u-ana", name: "Ana" } as const;
const BEA = { kind: "person", id: "u-bea", name: "Bea" } as const;
const page = (body: string) =>
  `<!doctype html>\n<html>\n<head><title>Home</title></head>\n<body class="relative w-[1280px] h-[900px] bg-white">\n${body}</body>\n</html>\n`;
const H1 = (words: string) => `<h1 class="absolute left-[40px] top-[40px]">${words}</h1>\n`;
const P = (words: string) => `<p class="absolute left-[40px] top-[140px]">${words}</p>\n`;
const MANIFEST = `${JSON.stringify({ name: "Shop", pages: [{ name: "Main", screens: ["home.html"] }] })}\n`;
const project0 = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const root = yield* fs.realPath(yield* fs.makeTempDirectoryScoped());
  git(root, "init", "-q", "--bare", "-b", "main", "hq.git");
  git(root, "init", "-q", "-b", "main", "seed");
  NodeFS.writeFileSync(`${root}/seed/README.md`, "x\n");
  git(`${root}/seed`, "add", "."); git(`${root}/seed`, "commit", "-q", "-m", "first");
  git(`${root}/seed`, "push", "-q", `${root}/hq.git`, "main");
  return root;
});
interface MateOptions { away?: () => boolean; drafts?: () => unknown[]; branchOf?: (c: string) => string | null; askOf?: unknown }
const mateOf = (root: string, name: string, options: MateOptions = {}) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const ws = `${root}/${name}`;
    yield* fs.makeDirectory(ws, { recursive: true });
    const link = Context.get(yield* Layer.build(Link.layer), Link.DesignLink);
    const disk = yield* makeDesignDisk;
    const project = yield* Project.make({
      home: `${ws}/app-designs`,
      state: `${ws}/state`,
      disk,
      link,
      agentDrew: () => Effect.void,
      mate: Effect.succeed({ kind: "mate", id: `id-${name}`, name } as const),
      hq: {
        changes: Effect.sync(() => ({ drafts: options.drafts?.() ?? [], landings: [] })),
        standing: () => Effect.succeed("working"),
        open: ({ branch }: { branch: string }) => Effect.succeed({ _tag: "opened", number: 7, branch, joined: true }),
        close: () => Effect.void,
        handOverAgain: () => Effect.succeed(true),
      },
      branchOf: (c: string) => Effect.succeed(options.branchOf?.(c) ?? null),
      askOf: () => Effect.succeed({ by: "person" as const }),
      remote: () => Effect.sync(() => options.away?.() ? ({ _tag: "none", why: "no-answer" }) : ({ _tag: "remote", remote: { url: `${root}/hq.git`, env: {} } })),
    } as unknown as Parameters<typeof Project.make>[0]);
    const calls = yield* Queue.unbounded<Designs.AgentCall>();
    const spi = Context.get(yield* Layer.build(copiesLayer), DesignCopies);
    const designs = yield* Designs.make({
      root: ws, disk, copies: Effect.succeed([]), settled: Stream.never, guide: Effect.succeed("x"),
      drawing: Stream.fromQueue(calls),
      project: { home: "app-designs", designs: project, link },
    } as unknown as Parameters<typeof Designs.make>[0]).pipe(Effect.provideService(DesignCopies, spi));
    // The provider's events as Claude's adapter shapes them, a thread being its conversation.
    const callOf = Designs.agentCall((thread) => thread);
    const say = (event: Record<string, unknown>) =>
      Effect.suspend(() => {
        const one = { provider: "claudeAgent", createdAt: new Date().toISOString(), payload: {}, ...event };
        return Effect.forEach(callOf(enrichedEvent(one as never).event), (each) => Queue.offer(calls, each), { discard: true });
      });
    let n = 0;
    /** One call of a conversation's agent: told begun, done, told ended with its status. */
    const call = (thread: string, tool: string, itemType: string, input: unknown, work: () => void = () => {}, more: { status?: string; agentId?: string; ms?: number } = {}) =>
      Effect.gen(function* () {
        const itemId = `i${++n}`;
        const agent = more.agentId === undefined ? {} : { agentId: more.agentId };
        yield* say({ type: "item.started", threadId: thread, itemId, payload: { itemType, status: "inProgress", data: { toolName: tool, input }, ...agent } });
        yield* Effect.sleep("60 millis");
        work();
        yield* Effect.sleep(`${more.ms ?? 60} millis`);
        yield* say({ type: "item.completed", threadId: thread, itemId, payload: { itemType, status: more.status ?? "completed", data: { toolName: tool, input }, ...agent } });
        yield* Effect.sleep("60 millis");
      });
    const dir = `${ws}/app-designs/design/shop`;
    const read = (file: string) => { try { return NodeFS.readFileSync(`${dir}/${file}`, "utf8"); } catch { return null; } };
    const put = (file: string, text: string) => { NodeFS.mkdirSync(dir, { recursive: true }); NodeFS.writeFileSync(`${dir}/${file}`, text); };
    /** Words on their way to a conversation's agent, as providerSend sends them: names the design unless told else. */
    const words = (c: string, text = "Work on /var/www/app-designs/design/shop/ please", steer = false) =>
      Effect.gen(function* () { const answer = yield* spi.answer; return yield* answer!.beforeWords(c, text, steer); });
    const at = (c: string) => `${ws}/app-designs/.drawing/${c}/design/shop`;
    const putAt = (c: string, file: string, text: string) => { if (!NodeFS.existsSync(at(c))) throw new Error("no copy of " + c); NodeFS.writeFileSync(`${at(c)}/${file}`, text); };
    const readAt = (c: string, file: string) => { try { return NodeFS.readFileSync(`${at(c)}/${file}`, "utf8"); } catch { return null; } };
    const seed = (body: string) => designs.write({ path: "app-designs/design/shop", edits: seedEdits(body) } as never, ANA as never);
    return { words, at, putAt, readAt, seed, ws, dir, link, project, designs, say, call, read, put, id: `id-${name}` };
  });
const layer = Layer.mergeAll(
  VcsProcess.layer.pipe(Layer.provideMerge(NodeServices.layer)),
  Layer.succeed(AssetSigningKey, { get: Effect.succeed(new Uint8Array(32)) }),
);
const live = (name: string, body: Effect.Effect<void, unknown, never>, ms = 60_000) => it.live(name, () => body.pipe(Effect.scoped, Effect.provide(layer)) as never, ms);
const seedEdits = (body: string) => [
  { file: "design.json", base: null, text: MANIFEST },
  { file: "home.html", base: null, text: page(body) },
];
const PATH = "app-designs/design/shop";
void ANA; void BEA; void H1; void P; void seedEdits; void PATH; void tryGit; void page; void live;

const START = H1("Old") + P("Body");
const headline = (text: string | null) => /<h1[^>]*>([^<]*)/.exec(text ?? "")?.[1] ?? null;
const MORE = '<p class="absolute left-[40px] top-[500px]">More</p>\n';
void START; void headline; void MORE; void Fiber; void (0 as unknown as Scope.Scope); void canvasOn;
type Frame = any;
/** HQ's own joining of two writes of one design within a tick (mate-hq internal/rooms/decide.go mergeChange), said again. */
const merged = (a: Frame, b: Frame): Frame => {
  const files = [...a.files];
  for (const file of b.files) {
    const at = files.findIndex((one: Frame) => one.path === file.path);
    if (at < 0) { files.push(file); continue; }
    const { base: _b, ops: later, ...rest } = file; const { base, ops: first } = files[at];
    files[at] = { ...rest, ...(base === undefined ? {} : { base }), ...(first && later ? { ops: [...first, ...later] } : {}) };
  }
  return { ...a, seq: Math.max(a.seq, b.seq), files };
};
/** Two Mates of a project over HQ: frames handed on once a tick, branches told as they move. */
const two = Effect.gen(function* () {
  const root = yield* project0;
  let away = false;
  const juno = yield* mateOf(root, "Juno", { away: () => away });
  const mira = yield* mateOf(root, "Mira");
  const frames: Frame[] = [];
  let tick = 50;
  const relay = (from: any, to: any) => {
    let held: Frame | null = null;
    return Effect.andThen(
      Effect.forkScoped(Effect.forever(Effect.gen(function* () { yield* Effect.sleep(`${tick} millis`); const out = held; held = null; if (out !== null) { frames.push({ from: from.id, files: out.files }); yield* to.link.heard({ ...out, mate: from.id, run: "r1" }); } }))),
      from.link.relay((frame: Frame) => Effect.sync(() => { if (frame.type === "design-change") held = held === null ? frame : merged(held, frame); }))({ writes: true, moves: true, hands: false }),
    );
  };
  const heads = new Map<string, string>();
  yield* Effect.forkScoped(Effect.forever(Effect.gen(function* () {
    yield* Effect.sleep("300 millis");
    for (const line of tryGit(`${root}/hq.git`, "for-each-ref", "--format=%(refname:short) %(objectname)", "refs/heads").split("\n").filter(Boolean)) {
      const [branch, head] = line.split(" ") as [string, string];
      if (heads.get(branch) === head) continue;
      heads.set(branch, head);
      for (const m of [juno, mira]) yield* m.link.heard({ type: "designs-moved", branch, head } as never);
    }
  })));
  yield* juno.project.ready; yield* mira.project.ready;
  let up = yield* Effect.forkScoped(relay(juno, mira) as Effect.Effect<never, never, Scope.Scope>);
  yield* Effect.forkScoped(relay(mira, juno) as Effect.Effect<never, never, Scope.Scope>);
  yield* juno.seed(START);
  yield* Effect.sleep("7 seconds");
  const ana = yield* canvasOn(juno, ANA, "ta");
  const bea = yield* canvasOn(juno, BEA, "tb");
  const CYRIL = { kind: "person", id: "u-cyril", name: "Cyril" } as const;
  const cyril = yield* canvasOn(mira, CYRIL, "tc");
  for (let n = 0; n < 60 && [ana, bea, cyril].some((one) => !one.files.has("home.html")); n += 1) yield* Effect.sleep("250 millis");
  yield* Effect.sleep("1 seconds");
  return { root, juno, mira, ana, bea, cyril, frames, slow: (ms: number) => { tick = ms; },
    cut: Effect.gen(function* () { away = true; yield* Fiber.interrupt(up); yield* Effect.sleep("200 millis"); }),
    back: Effect.gen(function* () { away = false; up = yield* Effect.forkScoped(relay(juno, mira) as Effect.Effect<never, never, Scope.Scope>); }) };
});
const set = (from: string, to: string) => (was: string) => was.replace(`>${from}<`, `>${to}<`);

/** Cyril typed the headline; at Juno Ana then types it anew and Bea the paragraph; who is Cyril told changed his? */
const told = (how: "live" | "outage" | "one tick") => Effect.gen(function* () {
  const w = yield* two;
  yield* w.cyril.act("home.html", set("Old", "Cyril's"));
  yield* Effect.sleep("4 seconds");
  assert.strictEqual(headline(w.juno.read("home.html")), "Cyril's", "Juno heard Cyril");
  if (how === "outage") yield* w.cut;
  if (how === "one tick") w.slow(1500);
  if (how === "one tick") yield* Effect.sleep("100 millis");
  yield* w.ana.act("home.html", set("Cyril's", "Ana's"));
  yield* Effect.sleep(how === "live" ? "1000 millis" : "150 millis");
  yield* w.bea.act("home.html", set("Body", "Bea's"));
  if (how === "outage") { yield* Effect.sleep("300 millis"); yield* w.back; }
  yield* Effect.sleep("8 seconds");
  return { headline: headline(w.mira.read("home.html")), who: w.cyril.losses().map(({ who }: any) => who), frames: w.frames.filter((f) => f.from === "id-Juno").map((f) => f.files.map((x: any) => [x.by?.name ?? "agent", (x.ops ?? []).map((o: any) => `${o.seat}:${o.clock}`)])) };
});
for (const how of ["live", "outage", "one tick"] as const)
  live(`Cyril is told Ana changed his headline (${how})`, Effect.gen(function* () {
    const r = yield* told(how); assert.deepStrictEqual(r.who, ["Ana"], `GOT ${JSON.stringify(r)}`); }) as never, 90_000);


const framesOf = (w: any) => w.frames.filter((f: any) => f.from === "id-Juno").map((f: any) => f.files.map((x: any) => [x.by?.name ?? "agent", (x.ops ?? []).map((o: any) => `${o.seat}:${o.clock}`)]));
/** Juno's agent, in its copy, and Ana each change one thing, sent in one frame after an outage; Cyril wrote the thing the first of them changed. */
const mixed = (how: "live" | "outage", first: "agent" | "Ana") => Effect.gen(function* () {
  const w = yield* two;
  yield* w.cyril.act("home.html", set("Old", "Cyril's"));
  yield* Effect.sleep("4 seconds");
  yield* w.juno.words("c1");
  yield* w.juno.say({ type: "turn.started", threadId: "c1" });
  yield* w.juno.call("c1", "Read", "dynamic_tool_call", { file_path: `${w.juno.at("c1")}/home.html` });
  assert.strictEqual(headline(w.juno.readAt("c1", "home.html")), "Cyril's");
  if (how === "outage") yield* w.cut;
  const agent = (from: string, to: string) => Effect.gen(function* () { yield* w.juno.call("c1", "Edit", "file_change", { file_path: `${w.juno.at("c1")}/home.html`, old_string: from, new_string: to }, () => w.juno.putAt("c1", "home.html", w.juno.readAt("c1", "home.html")!.replace(from, to))); yield* Effect.sleep("300 millis"); });
  const gap = Effect.sleep(how === "live" ? "1000 millis" : "150 millis");
  if (first === "agent") { yield* agent("Cyril's", "Agent's"); yield* gap; yield* w.ana.act("home.html", set("Body", "Ana's")); }
  else { yield* w.ana.act("home.html", set("Cyril's", "Ana's")); yield* gap; yield* agent("Body", "Agent's"); }
  if (how === "outage") { yield* Effect.sleep("300 millis"); yield* w.back; }
  yield* Effect.sleep("8 seconds");
  return { headline: headline(w.mira.read("home.html")), body: w.mira.read("home.html")!.includes(first === "agent" ? "Ana's" : "Agent's"), who: w.cyril.losses().map(({ who }: any) => who), frames: framesOf(w) };
});
for (const first of ["agent", "Ana"] as const) for (const how of ["live", "outage"] as const)
  live(`Cyril's headline changed by ${first === "agent" ? "Juno's conversation, then Ana the paragraph" : "Ana, then Juno's conversation the paragraph"} (${how})`, Effect.gen(function* () {
    const r = yield* mixed(how, first); console.log("ROW7", first, how, JSON.stringify(r)); assert.deepStrictEqual(r.who, [first === "agent" ? "Juno" : "Ana"], `GOT ${JSON.stringify(r)}`); }) as never, 90_000);

/** Ana's words at Juno, then Juno's conversation's step on another thing, reach Mira; Mira's conversation, whose copy never showed hers, writes its page whole. */
const guarded = (how: "live" | "outage") => Effect.gen(function* () {
  const w = yield* two;
  yield* w.juno.words("c1"); yield* w.mira.words("m1");
  yield* w.juno.say({ type: "turn.started", threadId: "c1" });
  yield* w.mira.say({ type: "turn.started", threadId: "m1" });
  yield* w.mira.call("m1", "Read", "dynamic_tool_call", { file_path: `${w.mira.at("m1")}/home.html` });
  if (how === "outage") yield* w.cut;
  yield* w.ana.act("home.html", set("Old", "Ana's"));
  yield* Effect.sleep(how === "live" ? "600 millis" : "200 millis");
  yield* w.juno.call("c1", "Edit", "file_change", { file_path: `${w.juno.at("c1")}/home.html`, old_string: "Body", new_string: "Agent's" }, () => w.juno.putAt("c1", "home.html", w.juno.readAt("c1", "home.html")!.replace("Body", "Agent's")));
  if (how === "outage") { yield* Effect.sleep("300 millis"); yield* w.back; }
  for (let n = 0; n < 60 && headline(w.mira.read("home.html")) !== "Ana's"; n += 1) yield* Effect.sleep("200 millis");
  const heard = headline(w.mira.read("home.html"));
  assert.deepStrictEqual([heard, headline(w.mira.readAt("m1", "home.html"))], ["Ana's", "Old"], "Mira's design has hers, its conversation's copy does not");
  yield* w.mira.call("m1", "Bash", "command_execution", { command: "python3 /tmp/gen.py" }, () => w.mira.putAt("m1", "home.html", page(H1("Mira's agent") + P("Body") + MORE)));
  yield* Effect.sleep("8 seconds");
  const next = yield* w.mira.words("m1", "go on");
  return { heard, mira: headline(w.mira.read("home.html")), juno: headline(w.juno.read("home.html")), anaTold: w.ana.losses(), toMirasAgent: next, frames: framesOf(w) };
});
for (const how of ["live", "outage"] as const)
  live(`Ana's words stand at Mira against its conversation's page (${how})`, Effect.gen(function* () {
    const r = yield* guarded(how); console.log("ROW7", how, JSON.stringify(r)); assert.strictEqual(r.mira, "Ana's", `GOT ${JSON.stringify(r)}`); }) as never, 90_000);
