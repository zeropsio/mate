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

type M = Effect.Success<ReturnType<typeof mateOf>>;
interface Play { who: "A" | "Ana" | "nobody"; bNames: boolean; b: (m: M) => Effect.Effect<void>; after?: (m: M, ana: any) => Effect.Effect<void> }
const scenario = ({ who, bNames, b, after }: Play) =>
  Effect.gen(function* () {
    const root = yield* project0;
    const mate = yield* mateOf(root, "Juno", {
      drafts: () => [{ number: 7, title: "Checkout code", branch: "mate/checkout", head: tryGit(`${root}/hq.git`, "rev-parse", "-q", "--verify", "mate/checkout") || null, updatedAt: "1" }],
      branchOf: (c) => (c === "cB" ? "mate/checkout" : null),
    });
    yield* mate.project.ready;
    yield* Effect.forkScoped(mate.project.looking.pipe(Effect.andThen(Effect.never)));
    yield* mate.seed(START);
    const ana = yield* canvasOn(mate, ANA, "tab");
    yield* Effect.sleep("8 seconds");
    yield* mate.words("cA");
    const toB = yield* mate.words("cB", bNames ? undefined : "Fix the checkout code");
    yield* mate.say({ type: "turn.started", threadId: "cA" });
    yield* mate.say({ type: "turn.started", threadId: "cB" });
    if (who === "A") yield* mate.call("cA", "Write", "file_change", { file_path: `${mate.at("cA")}/home.html`, content: "…" }, () => mate.putAt("cA", "home.html", page(H1("Old") + P("Body") + MORE)));
    if (who === "Ana") { yield* ana.act("home.html", (was: string) => was.replace("Body", "Ana's")); yield* Effect.sleep("150 millis"); }
    yield* b(mate);
    yield* Effect.sleep("9 seconds");
    if (after !== undefined) { yield* after(mate, ana); yield* Effect.sleep("9 seconds"); }
    const saved = mate.project.standing("shop");
    return { toB: toB.includes(".drawing/cB/"), copyB: mate.readAt("cB", "home.html") !== null, more: mate.read("home.html")!.includes("More"), saved: saved?._tag,
      draft: saved?._tag === "saved" ? (saved.place as { draft?: unknown } | undefined)?.draft ?? null : null,
      inDraftBranch: tryGit(`${root}/hq.git`, "ls-tree", "-r", "--name-only", "mate/checkout", "design/").split("\n").filter(Boolean) };
  });
const one = (label: string, p: Play, inDraft: boolean) => live(label, Effect.gen(function* () { const r = yield* scenario(p); console.log("ROW4", label, JSON.stringify(r)); assert.strictEqual(r.draft !== null || r.inDraftBranch.length > 0, inDraft, `GOT ${JSON.stringify(r)}`); }) as never, 90_000);
const read = (m: M) => m.call("cB", "Read", "dynamic_tool_call", { file_path: `${m.at("cB")}/home.html` });
const failed = (m: M) => m.call("cB", "Edit", "file_change", { file_path: `${m.at("cB")}/home.html`, old_string: "zz", new_string: "y" }, undefined, { status: "failed" });
const mcp = (m: M) => m.call("cB", "mcp__zerops__zerops_browser", "mcp_tool_call", { note: `${m.at("cB")}/home.html` });
const later = (f: (m: M) => Effect.Effect<void>) => (m: M) => Effect.andThen(Effect.sleep("8 seconds"), f(m));
const nothing = () => Effect.void;
one("A draws; B's words never name it", { who: "A", bNames: false, b: nothing }, false);
one("A draws; a message to B names it, B does nothing", { who: "A", bNames: true, b: nothing }, false);
one("A draws; B reads its own copy just after", { who: "A", bNames: true, b: read }, false);
one("Ana draws on the canvas; B reads its own copy just after", { who: "Ana", bNames: true, b: read }, false);
one("A draws; B reads its own copy 8 s later", { who: "A", bNames: true, b: later(read) }, false);
one("A draws; B's Edit in its copy fails just after", { who: "A", bNames: true, b: failed }, false);
one("A draws; B's MCP call mentions its copy just after", { who: "A", bNames: true, b: mcp }, false);
one("nobody draws; B's Edit in its copy fails; later Ana draws", { who: "nobody", bNames: true, b: failed, after: (_m, ana) => ana.act("home.html", (was: string) => was.replace("Body", "Ana's")) }, false);
one("B really writes its copy by Write", { who: "nobody", bNames: true, b: (m) => m.call("cB", "Write", "file_change", { file_path: `${m.at("cB")}/home.html`, content: "…" }, () => m.putAt("cB", "home.html", page(START + MORE))) }, true);
one("B really writes its copy by a script that names no path", { who: "nobody", bNames: true, b: (m) => Effect.andThen(m.call("cB", "Bash", "command_execution", { command: "python3 /tmp/gen.py" }, () => m.putAt("cB", "home.html", page(START + MORE)), { ms: 600 }), m.say({ type: "turn.completed", threadId: "cB" })) }, true);
