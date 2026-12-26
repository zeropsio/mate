// @effect-diagnostics nodeBuiltinImport:off
/**
 * The Mate's folder on this computer: copies of its directories, files brought back, and what its
 * work made there. It runs as a process of its own under the same hold as the runs (`confine`), so
 * no path and no link in the folder leads it to a file of the person's; the system refuses it, not
 * a check here.
 *
 * @module computer/host/files
 */
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeHttp2 from "node:http2";
import * as NodePath from "node:path";
import * as NodeProcess from "node:process";
import * as NodeStreamPromises from "node:stream/promises";

import {
  type FileHead,
  headLine,
  type HostMade,
  type Missing,
  readFiles,
  socketOf,
  WINDOW,
} from "../wire.ts";

const fs = NodeFS.promises;

/** Where a copy's list of files is kept: what the Mate sent, so only that is ever deleted here. */
const LISTS = ".zerops-copies";
const SKIPPED = new Set(["node_modules", ".git"]);
const MADE_KINDS: Readonly<Record<string, HostMade["kind"]>> = {
  png: "picture",
  jpg: "picture",
  jpeg: "picture",
  webp: "picture",
  gif: "picture",
  mp4: "video",
  webm: "video",
  mov: "video",
  glb: "model",
  gltf: "model",
  blend: "model",
  usdz: "model",
  fbx: "model",
  obj: "model",
  stl: "model",
};
const MADE_SHOWN = 8;
/** A folder of a film's frames is one thing made, not thousands. */
const MADE_PER_FOLDER = 2;
const MADE_WALK = 80_000;

/** `path` inside `folder`, or nothing: what the Mate names is never outside its folder. */
export const inside = (folder: string, path: string): string | undefined => {
  const whole = NodePath.resolve(folder, path);
  return whole === folder || whole.startsWith(folder + NodePath.sep) ? whole : undefined;
};

/** A name that is not there: a run may take a file away between two looks. Anything else is thrown. */
const absent = (error: NodeJS.ErrnoException): undefined => {
  if (error.code === "ENOENT" || error.code === "ENOTDIR") return undefined;
  throw error;
};
/** The same, or one the system keeps from the Mate: a link out of its folder is no part of it. */
const outOfReach = (error: NodeJS.ErrnoException): undefined =>
  error.code === "EPERM" || error.code === "EACCES" || error.code === "ELOOP"
    ? undefined
    : absent(error);

const seconds = (ms: number): number => Math.floor(ms / 1000) * 1000;

/** The files of a copy that are not here as they are there: a size or a time that differs. */
export const wanted = (
  sent: ReadonlyArray<FileHead>,
  here: (
    to: string,
  ) => { readonly size: number; readonly at: number; readonly link?: string } | undefined,
): ReadonlyArray<string> =>
  sent
    .filter((file) => {
      const mine = here(file.to);
      if (mine === undefined) return true;
      return file.link === undefined
        ? mine.link !== undefined ||
            mine.size !== file.size ||
            seconds(mine.at) !== seconds(file.at)
        : mine.link !== file.link;
    })
    .map((file) => file.to);

/** What to show as made: the newest first, a folder's many frames as its newest few. */
export const newestMade = (found: ReadonlyArray<HostMade>): ReadonlyArray<HostMade> => {
  const perFolder = new Map<string, number>();
  const shown: HostMade[] = [];
  for (const made of [...found].sort((a, b) => b.at - a.at)) {
    const folder = made.path.slice(0, Math.max(0, made.path.lastIndexOf("/")));
    const count = perFolder.get(folder) ?? 0;
    if (count >= MADE_PER_FOLDER) continue;
    perFolder.set(folder, count + 1);
    shown.push(made);
    if (shown.length === MADE_SHOWN) break;
  }
  return shown;
};

/** Where a file of a copy grows until it is whole: its own place for each version of it. */
const partOf = (folder: string, name: string, head: FileHead): string =>
  NodePath.join(
    partsOf(folder, name),
    NodeCrypto.createHash("sha256")
      .update(JSON.stringify([head.to, head.size, seconds(head.at)]))
      .digest("hex")
      .slice(0, 32),
  );
const partsOf = (folder: string, name: string) => NodePath.join(folder, LISTS, `${name}.parts`);

const readList = async (file: string): Promise<ReadonlyArray<FileHead>> => {
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as ReadonlyArray<FileHead>;
  } catch {
    return [];
  }
};

const plan = async (folder: string, name: string, sent: ReadonlyArray<FileHead>) => {
  const root = inside(folder, name);
  if (root === undefined || root === folder) throw new Error("Not a folder of the Mate's.");
  await fs.mkdir(root, { recursive: true });
  const listFile = NodePath.join(folder, LISTS, `${name}.json`);
  const names = new Set(sent.map((file) => file.to));
  // Only what an earlier copy brought is deleted: what was built or made here stays.
  for (const old of await readList(listFile)) {
    const path = names.has(old.to) ? undefined : inside(root, old.to);
    if (path !== undefined) await fs.rm(path, { force: true }).catch(() => {});
  }
  await fs.mkdir(NodePath.dirname(listFile), { recursive: true });
  await fs.writeFile(listFile, JSON.stringify(sent));
  const here = new Map<string, { size: number; at: number; link?: string }>();
  await Promise.all(
    sent.map(async ({ to }) => {
      const path = inside(root, to);
      const stat = path === undefined ? undefined : await fs.lstat(path).catch(absent);
      if (path === undefined || stat === undefined || stat.isDirectory()) return;
      here.set(to, {
        size: stat.size,
        at: stat.mtimeMs,
        ...(stat.isSymbolicLink() ? { link: await fs.readlink(path) } : {}),
      });
    }),
  );
  const now = new Set(wanted(sent, (to) => here.get(to)));
  // What a cut left goes on from there; a part of a version nobody sends any more is dropped.
  const parts = new Set((await fs.readdir(partsOf(folder, name)).catch(absent)) ?? []);
  const missing: Missing[] = [];
  for (const head of sent) {
    if (!now.has(head.to)) continue;
    const part = partOf(folder, name, head);
    const size = parts.delete(NodePath.basename(part)) ? (await fs.stat(part)).size : 0;
    missing.push({ to: head.to, from: size <= head.size ? size : 0 });
  }
  for (const old of parts) await fs.rm(NodePath.join(partsOf(folder, name), old), { force: true });
  return missing;
};

const receive = async (folder: string, name: string, source: AsyncIterable<Uint8Array>) => {
  const root = inside(folder, name);
  if (root === undefined || root === folder) throw new Error("Not a folder of the Mate's.");
  let count = 0;
  await readFiles(source, async (head) => {
    const path = inside(root, head.to);
    if (path === undefined || path === root) throw new Error(`Not a path in the copy: ${head.to}`);
    await fs.mkdir(NodePath.dirname(path), { recursive: true });
    count += 1;
    if (head.link !== undefined) {
      await fs.rm(path, { force: true, recursive: true });
      // Windows lets only an administrator make one: the file it names is there by itself.
      await fs.symlink(head.link, path).catch(() => {});
      return { write: async () => {}, end: async () => {} };
    }
    const part = partOf(folder, name, head);
    await fs.mkdir(NodePath.dirname(part), { recursive: true });
    const from = head.from ?? 0;
    const file = await fs.open(part, from > 0 ? "a" : "w", 0o600);
    if (from > 0 && (await file.stat()).size !== from) {
      await file.close();
      throw new Error(`Another copy writes ${head.to} at the same time.`);
    }
    return {
      write: async (bytes) => {
        await file.write(bytes);
      },
      end: async () => {
        await file.close();
        await fs.utimes(part, head.at / 1000, head.at / 1000);
        await fs.chmod(part, head.mode & 0o777).catch(() => {});
        await fs.rename(part, path);
      },
      cut: () => file.close(),
    };
  });
  return count;
};

/** The tree under `path` as heads, in the order it is walked; a file alone is itself. */
async function* walk(path: string, to: string): AsyncGenerator<{ path: string; head: FileHead }> {
  const stat = await fs.lstat(path);
  const at = seconds(stat.mtimeMs);
  if (stat.isSymbolicLink()) {
    yield { path, head: { to, size: 0, at, mode: 0o777, link: await fs.readlink(path) } };
  } else if (stat.isFile()) {
    yield { path, head: { to, size: stat.size, at, mode: stat.mode & 0o777 } };
  } else if (stat.isDirectory()) {
    for (const name of (await fs.readdir(path)).sort()) {
      if (!SKIPPED.has(name)) yield* walk(NodePath.join(path, name), `${to}/${name}`);
    }
  }
}

const send = async (
  folder: string,
  path: string,
  to: NodeHttp2.ServerHttp2Stream,
  had: ReadonlyArray<FileHead> = [],
) => {
  const has = new Map(had.map((head) => [head.to, head]));
  const from = inside(folder, path);
  if (from === undefined || !NodeFS.existsSync(from)) {
    to.respond({ ":status": 404 });
    to.end(`There is no ${path} in the Mate's folder.`);
    return;
  }
  to.respond({ ":status": 200 });
  const source = async function* () {
    try {
      for await (const { path: file, head } of walk(from, NodePath.basename(from))) {
        // Opened before it is announced: one that cannot be read ends the files, with the reason.
        const handle = head.link === undefined ? await fs.open(file, "r") : undefined;
        try {
          const mine = has.get(head.to);
          const from =
            mine?.size === head.size && mine.at === head.at
              ? Math.min(mine.from ?? 0, head.size)
              : 0;
          yield headLine({ ...head, from });
          if (handle === undefined) continue;
          for (let at = from; at < head.size;) {
            const buffer = Buffer.alloc(Math.min(256 * 1024, head.size - at));
            const { bytesRead } = await handle.read(buffer, 0, buffer.length, at);
            // The bytes sent are the bytes announced, whatever a run writes to the file meanwhile.
            if (bytesRead === 0) buffer.fill(0);
            const bytes = bytesRead === 0 ? buffer : buffer.subarray(0, bytesRead);
            at += bytes.length;
            yield bytes;
          }
        } finally {
          await handle?.close();
        }
      }
      yield headLine({ last: true });
    } catch (error) {
      yield headLine({ last: true, error: error instanceof Error ? error.message : String(error) });
    }
  };
  await NodeStreamPromises.pipeline(source, to);
};

const made = async (folder: string): Promise<ReadonlyArray<HostMade>> => {
  const copied = new Map<string, FileHead>();
  for (const list of (await fs.readdir(NodePath.join(folder, LISTS)).catch(absent)) ?? []) {
    const name = list.replace(/\.json$/, "");
    for (const file of await readList(NodePath.join(folder, LISTS, list))) {
      copied.set(`${name}/${file.to}`, file);
    }
  }
  const found: HostMade[] = [];
  let left = MADE_WALK;
  const look = async (dir: string, to: string): Promise<void> => {
    for (const entry of (await fs.readdir(dir, { withFileTypes: true }).catch(outOfReach)) ?? []) {
      if (entry.name.startsWith(".") || SKIPPED.has(entry.name) || (left -= 1) <= 0) continue;
      const path = NodePath.join(dir, entry.name);
      const name = to === "" ? entry.name : `${to}/${entry.name}`;
      if (entry.isDirectory()) {
        if (!entry.name.endsWith(".app")) await look(path, name);
        continue;
      }
      const kind = MADE_KINDS[NodePath.extname(entry.name).slice(1).toLowerCase()];
      if (kind === undefined || !entry.isFile()) continue;
      const stat = await fs.stat(path).catch(outOfReach);
      if (stat === undefined || stat.size === 0) continue;
      const sent = copied.get(name);
      if (sent?.size === stat.size && seconds(sent.at) === seconds(stat.mtimeMs)) continue;
      found.push({ path: name, name: entry.name, kind, at: stat.mtimeMs, size: stat.size });
    }
  };
  await look(folder, "");
  return newestMade(found);
};

const readJson = async (source: AsyncIterable<Uint8Array>): Promise<unknown> => {
  const chunks: Uint8Array[] = [];
  for await (const chunk of source) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
};

/** Serves the folder on its own stdin and stdout, until the program that started it is gone. */
export const serveFiles = async (folder: string): Promise<void> => {
  const server = NodeHttp2.createServer({ settings: { initialWindowSize: WINDOW } });
  const answer = (to: NodeHttp2.ServerHttp2Stream, value: unknown) => {
    to.respond({ ":status": 200 });
    to.end(JSON.stringify(value));
  };
  server.on("stream", (stream, headers) => {
    const url = new URL(headers[":path"] ?? "/", "http://computer");
    const path = url.searchParams.get("path") ?? "";
    stream.on("error", () => {});
    const work = async () => {
      switch (`${headers[":method"]} ${url.pathname}`) {
        case "POST /copy/plan":
          return answer(
            stream,
            await plan(folder, path, (await readJson(stream)) as ReadonlyArray<FileHead>),
          );
        case "PUT /copy/files":
          return answer(stream, await receive(folder, path, stream));
        case "GET /get":
          return send(folder, path, stream);
        // The same after a cut: the body says what came before it.
        case "POST /get":
          return send(folder, path, stream, (await readJson(stream)) as ReadonlyArray<FileHead>);
        case "GET /made":
          return answer(stream, await made(folder));
        default:
          return stream.respond({ ":status": 404 }, { endStream: true });
      }
    };
    work().catch((error: unknown) => {
      if (stream.destroyed) return;
      if (stream.headersSent) return stream.close(NodeHttp2.constants.NGHTTP2_INTERNAL_ERROR);
      stream.respond({ ":status": 500 });
      stream.end(error instanceof Error ? error.message : String(error));
    });
  });
  server.emit("connection", await socketOf(NodeProcess.stdin, NodeProcess.stdout));
  NodeProcess.stdin.on("close", () => NodeProcess.exit(0));
};
