// @effect-diagnostics nodeBuiltinImport:off globalDate:off
/**
 * The Mate's folder on this computer: copies of its directories, files brought back, and what its
 * work made there. It runs as a process of its own, in the reach the person gave (`allowed.ts`):
 *
 * - `plain`, only files: no link is made, sent or gone through, so nothing outside the folder is
 *   read or changed, whatever system this is. The same hold as below stands behind that where it can.
 * - `held`, connected before anyone was asked: the hold of the runs (`confine`), by the system.
 * - `full`, with the person's programs and files: it also brings a file from elsewhere here.
 *
 * @module computer/host/files
 */
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeHttp2 from "node:http2";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeProcess from "node:process";
import * as NodeStreamPromises from "node:stream/promises";

import {
  type FileHead,
  FilesCut,
  headLine,
  type HostMade,
  readFiles,
  socketOf,
  WINDOW,
} from "../wire.ts";
import { freeName, putWhereFree } from "../whole.ts";

const fs = NodeFS.promises;

/** Where a copy's list of files is kept: what the Mate sent, so only that is ever deleted here. */
const LISTS = ".zerops-copies";
/** Where a copy moves what was changed or made here in its way: nobody's work goes with a copy. */
const CHANGED_HERE = "Changed here";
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

export type Reach = "plain" | "held" | "full";

/** With only files: a name Windows takes for something else than a file of its own is none here. */
const plainName = (path: string): boolean =>
  NodeProcess.platform !== "win32" || !path.includes(":");

/** Whether no link stands on the way from `folder` down to `path`, itself included. */
const straight = async (folder: string, path: string): Promise<boolean> => {
  let at = folder;
  for (const part of NodePath.relative(folder, path).split(NodePath.sep)) {
    at = NodePath.join(at, part);
    const stat = await fs.lstat(at).catch(absent);
    if (stat === undefined) return true;
    if (stat.isSymbolicLink()) return false;
  }
  return true;
};

const THROUGH_LINK =
  "is behind a link on the computer. With only files allowed there, nothing goes through one.";
/** With only files, refuses a way that leads through a link. */
const onlyStraight = async (reach: Reach, folder: string, path: string): Promise<void> => {
  if (reach === "plain" && !(await straight(folder, path))) {
    throw new FilesCut(`${NodePath.relative(folder, path)} ${THROUGH_LINK}`);
  }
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

/** One time, as a disk gives back the one it was told: a few ten-thousandths of a millisecond away. */
const sameTime = (a: number, b: number): boolean => Math.abs(a - b) < 0.01;

/** What of a file's mode a copy leaves: what only came as a file does not start by a click. */
const bitsOf = (reach: Reach): number => (reach === "plain" ? 0o666 : 0o777);

/** The files of a copy that are not here as they are there: a size, a time or the right to start. */
export const wanted = (
  sent: ReadonlyArray<FileHead>,
  here: (to: string) =>
    | {
        readonly size: number;
        readonly at: number;
        readonly mode?: number;
        readonly link?: string;
      }
    | undefined,
  reach: Reach = "held",
): ReadonlyArray<string> =>
  sent
    .filter((file) => {
      const mine = here(file.to);
      if (mine === undefined) return true;
      if (file.link !== undefined) return mine.link !== file.link;
      // One that came while only files were allowed starts nothing until it comes again.
      const starts = mine.mode === undefined ? 0 : file.mode & bitsOf(reach) & 0o111 & ~mine.mode;
      return (
        mine.link !== undefined ||
        mine.size !== file.size ||
        !sameTime(mine.at, file.at) ||
        starts !== 0
      );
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

/** A file a copy brought. The digest of its bytes is missing in a list from before it was kept. */
interface Brought extends FileHead {
  readonly digest?: string | undefined;
}

const readList = async (file: string): Promise<ReadonlyArray<Brought>> => {
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as ReadonlyArray<Brought>;
  } catch {
    return [];
  }
};

/** The place of one copy, and of the list of what the last one brought there. */
const copyOf = (folder: string, name: string) => {
  const root = inside(folder, name);
  if (root === undefined || root === folder) throw new Error("Not a folder of the Mate's.");
  return { root, list: NodePath.join(folder, LISTS, `${name}.json`) };
};

/** The digest of a file's bytes; nothing for one that cannot be read. */
const digestIn = async (path: string): Promise<string | undefined> => {
  const digest = NodeCrypto.createHash("sha256");
  try {
    for await (const bytes of NodeFS.createReadStream(path)) digest.update(bytes as Buffer);
    return digest.digest("hex");
  } catch {
    return undefined;
  }
};

/** What stands at a path now, as a list would say it. */
const standing = async (path: string) => {
  const stat = await fs.lstat(path).catch(absent);
  return stat === undefined
    ? undefined
    : {
        file: stat.ino,
        folder: stat.isDirectory(),
        size: stat.size,
        at: stat.mtimeMs,
        // Windows keeps no such right with a file.
        ...(NodeProcess.platform === "win32" ? {} : { mode: stat.mode }),
        ...(stat.isSymbolicLink() ? { link: await fs.readlink(path) } : {}),
      };
};

/** Which files of a copy the Mate still has to send; nothing changes here. */
export const plan = async (
  folder: string,
  name: string,
  every: ReadonlyArray<FileHead>,
  reach: Reach = "held",
) => {
  const { root, list } = copyOf(folder, name);
  const sent = reach === "plain" ? every.filter((file) => file.link === undefined) : every;
  const now = new Set(sent.map((file) => file.to));
  const look = async (to: string) => {
    const path = inside(root, to);
    if (path === undefined) return undefined;
    return reach === "plain" && !(await straight(folder, NodePath.dirname(path)))
      ? undefined
      : standing(path);
  };
  const goes = new Set<number>();
  /** Paths the last copy brought and this one does not: what is seen through a link of these goes too. */
  const old = new Set<string>();
  for (const { to } of await readList(list)) {
    if (now.has(to)) continue;
    old.add(to.toLowerCase());
    const mine = await look(to);
    if (mine !== undefined) goes.add(mine.file);
  }
  const underOld = (to: string): boolean => {
    for (let at = to.lastIndexOf("/"); at > 0; at = to.lastIndexOf("/", at - 1))
      if (old.has(to.slice(0, at).toLowerCase())) return true;
    return false;
  };
  const here = new Map<string, NonNullable<Awaited<ReturnType<typeof standing>>>>();
  await Promise.all(
    sent.map(async ({ to }) => {
      const mine = underOld(to) ? undefined : await look(to);
      // A Mac takes a.txt for A.txt: renamed so, the one here is the one that goes.
      if (mine !== undefined && !mine.folder && !goes.has(mine.file)) here.set(to, mine);
    }),
  );
  return wanted(sent, (to) => here.get(to), reach);
};

/** What came of a copy: the files changed or made here that stood in its way, and where they are now. */
export interface Received {
  readonly kept: ReadonlyArray<string>;
  readonly in: string;
  /** Links the copy has and the computer does not take, with only files allowed there. */
  readonly links?: number;
  /** Links this computer's system refused to make: Windows lets only an administrator or a developer. */
  readonly unmade?: ReadonlyArray<string>;
}

/**
 * Puts a copy that came whole in its place. What stands in the way is taken out of it first and looked
 * at there, so a save at that very moment is kept too, and nothing is ever put over a file. Once the sender is `gone`, no
 * further file is touched, and the list says what stands here of this copy and of the last one.
 */
const lay = async (
  folder: string,
  name: string,
  staging: string,
  came: ReadonlyMap<string, { path: string; staged: string; head: Brought }>,
  all: ReadonlyArray<FileHead>,
  gone: () => boolean,
  reach: Reach,
): Promise<Received> => {
  const { root, list } = copyOf(folder, name);
  const brought = new Map((await readList(list)).map((file) => [file.to, file]));
  const sent = new Map(
    all.map((file): [string, Brought] => [
      file.to,
      came.get(file.to)?.head ?? { ...file, digest: brought.get(file.to)?.digest },
    ]),
  );
  if ((await plan(folder, name, [...sent.values()], reach)).some((to) => !came.has(to))) {
    throw new FilesCut(
      "The copy on the computer changed while this one was on its way, so nothing was replaced. Copy again.",
    );
  }
  const when = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000);
  const stamp = `${name} ${when.toISOString().slice(0, 19).replace("T", " ").replaceAll(":", "-")}`;
  let aside = `${CHANGED_HERE}/${stamp}`;
  // A clock can show one second twice.
  for (let n = 2; NodeFS.existsSync(NodePath.join(folder, aside)); n += 1) {
    aside = `${CHANGED_HERE}/${stamp} ${n}`;
  }
  const kept: string[] = [];
  const unmade = new Set<string>();
  const stands = new Map(brought);
  const old: Array<{ readonly to: string; readonly at: string }> = [];
  /** By its bytes and its time: one that came without its right to start is no change of the person's. */
  const asBrought = async (
    to: string,
    path: string,
    mine: NonNullable<Awaited<ReturnType<typeof standing>>>,
  ): Promise<boolean> => {
    const was = brought.get(to);
    if (was === undefined || mine.folder) return false;
    if (wanted([was], () => mine, "plain").length > 0) return false;
    // An editor can leave both the length and the time as they were.
    return was.digest === undefined || (await digestIn(path)) === was.digest;
  };
  const asideOf = async (to: string) => {
    const away = NodePath.join(folder, aside, to);
    await onlyStraight(reach, folder, NodePath.dirname(away));
    await fs.mkdir(NodePath.dirname(away), { recursive: true });
    return away;
  };
  const keep = async (path: string, to: string, ready?: string) => {
    const free = freeName(ready ?? (await asideOf(to)));
    await fs.rename(path, free);
    const as = NodePath.join(NodePath.dirname(to), NodePath.basename(free));
    kept.push(as);
  };
  /**
   * Looks at `path` and gives what clears it: what the last copy brought waits to be deleted, anything
   * else is kept. Nothing there changes before that is called.
   */
  const cleared = async (path: string, to: string): Promise<() => Promise<void>> => {
    const mine = await standing(path);
    if (mine === undefined) return async () => {};
    if (await asBrought(to, path, mine)) {
      const at = NodePath.join(staging, `old${old.length}`);
      return async () => {
        await fs.rename(path, at);
        old.push({ to, at });
      };
    }
    if (mine.folder && (await fs.readdir(path).catch(() => [""])).length === 0) {
      return () => fs.rmdir(path).catch(() => keep(path, to));
    }
    const away = await asideOf(to);
    return () => keep(path, to, away);
  };
  try {
    await fs.mkdir(root, { recursive: true });
    // Only what an earlier copy brought goes: what was built or made here stays.
    let cut = false;
    for (const to of brought.keys()) {
      const path = sent.has(to) ? undefined : inside(root, to);
      if (path === undefined) continue;
      if (reach === "plain" && !(await straight(folder, NodePath.dirname(path)))) continue;
      const clear = await cleared(path, to);
      // Asked right before the first change to a file, and that file is then finished.
      cut = gone();
      if (cut) break;
      await clear().then(
        () => stands.delete(to),
        (error: NodeJS.ErrnoException) => {
          // Windows moves no file a program has open: it stays for the next copy to take.
          if (!["EBUSY", "EPERM", "EACCES"].includes(error.code ?? "")) throw error;
        },
      );
    }
    for (const [to, { path, staged, head }] of came) {
      if (cut) break;
      let changing = false;
      const put = async (): Promise<boolean> => {
        if (head.link === undefined) return putWhereFree(staged, path);
        return fs.symlink(head.link, path).then(
          () => true,
          (error: NodeJS.ErrnoException) => {
            if (error.code === "EPERM") unmade.add(to);
            else if (error.code !== "EEXIST") throw error;
            return unmade.has(to);
          },
        );
      };
      // Somebody may save there again and again: each of theirs is kept.
      do {
        await onlyStraight(reach, folder, NodePath.dirname(path));
        await fs.mkdir(NodePath.dirname(path), { recursive: true });
        const clear = await cleared(path, to);
        cut = !changing && gone();
        if (cut) break;
        changing = true;
        await clear();
      } while (!(await put()));
      if (!cut) stands.set(to, head);
    }
    if (!cut) for (const [to, head] of sent) stands.set(to, head);
    for (const to of unmade) stands.delete(to);
    await fs.writeFile(`${list}.new`, JSON.stringify([...stands.values()]));
    await fs.rename(`${list}.new`, list);
    if (cut) throw new FilesCut("The copy was stopped, so only a part of it is there. Copy again.");
  } finally {
    // A save between the look and the move is in the old one.
    for (const { to, at } of old) {
      const mine = await standing(at);
      if (mine !== undefined && !(await asBrought(to, at, mine))) await keep(at, to);
    }
  }
  return { kept, in: aside, ...(unmade.size === 0 ? {} : { unmade: [...unmade] }) };
};

/** Copies take their places one after another. */
let laying: Promise<unknown> = Promise.resolve();

/**
 * Takes a copy whole: until its last line came, all of it waits beside, and one that is cut changes
 * nothing. Nor does one whose sender is `gone` when its turn comes: the person stopped it, say.
 */
export const receive = async (
  folder: string,
  name: string,
  source: AsyncIterable<Uint8Array>,
  gone: () => boolean = () => false,
  reach: Reach = "held",
): Promise<Received> => {
  const { root } = copyOf(folder, name);
  const staging = NodePath.join(
    folder,
    LISTS,
    `${name}.${NodeCrypto.randomBytes(4).toString("hex")}`,
  );
  const came = new Map<string, { path: string; staged: string; head: Brought }>();
  await onlyStraight(reach, folder, root);
  await onlyStraight(reach, folder, staging);
  await fs.mkdir(staging, { recursive: true });
  let links = 0;
  const plain = reach === "plain";
  try {
    const { all: every } = await readFiles(source, async (head) => {
      const path = inside(root, head.to);
      if (path === undefined || path === root)
        throw new Error(`Not a path in the copy: ${head.to}`);
      if (plain && !plainName(head.to)) throw new Error(`Not a file's name here: ${head.to}`);
      const nowhere = { write: async () => {}, end: async () => {} };
      if (plain && head.link !== undefined) return nowhere;
      const staged = NodePath.join(staging, String(came.size));
      came.set(head.to, { path, staged, head });
      if (head.link !== undefined) return nowhere;
      const mode = head.mode & bitsOf(reach);
      const file = await fs.open(staged, "w", mode);
      const digest = NodeCrypto.createHash("sha256");
      return {
        // The whole piece: a plain write may take only a part of it and say so in its answer.
        write: (bytes) => {
          digest.update(bytes);
          return file.writeFile(bytes);
        },
        end: async () => {
          await file.close();
          came.set(head.to, { path, staged, head: { ...head, digest: digest.digest("hex") } });
          await fs.utimes(staged, head.at / 1000, head.at / 1000);
          await fs.chmod(staged, mode).catch(() => {});
        },
      };
    });
    if (every === undefined)
      throw new FilesCut("The Mate did not say what the copy has. Copy again.");
    const all = plain ? every.filter((file) => file.link === undefined) : every;
    links = every.length - all.length;
    const next = () => {
      if (gone()) throw new FilesCut("The copy was cut off, so nothing was replaced. Copy again.");
      return lay(folder, name, staging, came, all, gone, reach);
    };
    const laid = laying.then(next, next);
    laying = laid;
    return { ...(await laid), ...(links === 0 ? {} : { links }) };
  } finally {
    await fs.rm(staging, { recursive: true, force: true });
  }
};
/** The tree under `path` as heads, in the order it is walked; a file alone is itself. */
async function* walk(
  path: string,
  to: string,
  reach: Reach,
): AsyncGenerator<{ path: string; head: FileHead }> {
  const stat = await fs.lstat(path);
  const at = stat.mtimeMs;
  if (stat.isSymbolicLink()) {
    if (reach === "plain") return;
    yield { path, head: { to, size: 0, at, mode: 0o777, link: await fs.readlink(path) } };
  } else if (stat.isFile()) {
    yield { path, head: { to, size: stat.size, at, mode: stat.mode & 0o777 } };
  } else if (stat.isDirectory()) {
    for (const name of (await fs.readdir(path)).sort()) {
      if (!SKIPPED.has(name)) yield* walk(NodePath.join(path, name), `${to}/${name}`, reach);
    }
  }
}

const readAt = async (file: NodeFS.promises.FileHandle, at: number, size: number) => {
  const buffer = Buffer.alloc(Math.min(256 * 1024, size - at));
  const { bytesRead } = await file.read(buffer, 0, buffer.length, at);
  return buffer.subarray(0, bytesRead);
};

/** Whether what was read of a file is one state of it: one saved meanwhile may only have grown at its end. */
const stillSo = async (file: NodeFS.promises.FileHandle, head: FileHead, went: string) => {
  const now = await file.stat();
  if (now.size === head.size && now.mtimeMs === head.at) return true;
  const there = NodeCrypto.createHash("sha256");
  for (let at = 0; at < head.size;) {
    const bytes = await readAt(file, at, head.size);
    if (bytes.length === 0) return false;
    there.update(bytes);
    at += bytes.length;
  }
  return there.digest("hex") === went;
};

/** The files under `from` as they go over the link. */
export async function* filesOf(from: string, reach: Reach = "held"): AsyncGenerator<Buffer> {
  let within = false;
  try {
    for await (const { path: file, head: seen } of walk(from, NodePath.basename(from), reach)) {
      // Opened before it is announced: one that cannot be read ends the files, with the reason.
      const handle = seen.link === undefined ? await fs.open(file, "r") : undefined;
      try {
        // Another file may have taken its place since it was seen.
        const stat = await handle?.stat();
        const head =
          stat === undefined
            ? seen
            : { ...seen, size: stat.size, at: stat.mtimeMs, mode: stat.mode & 0o777 };
        yield headLine(head);
        if (handle === undefined) continue;
        within = true;
        const went = NodeCrypto.createHash("sha256");
        for (let at = 0; at < head.size;) {
          const bytes = await readAt(handle, at, head.size);
          went.update(bytes);
          at += bytes.length;
          // Ended here, short of its last bytes, the other end takes no torn file for whole.
          if (bytes.length === 0) return;
          if (at === head.size && !(await stillSo(handle, head, went.digest("hex")))) return;
          yield bytes;
        }
        within = false;
      } finally {
        await handle?.close();
      }
    }
    yield headLine({ last: true });
  } catch (error) {
    // Inside a file the reason would be read as its bytes.
    if (within) return;
    yield headLine({ last: true, error: error instanceof Error ? error.message : String(error) });
  }
}

/** `path` as the Mate names it with full reach: in its folder, from the person's home (`~`), or whole. */
export const anywhere = (folder: string, path: string): string =>
  /^~([/\\]|$)/.test(path)
    ? NodePath.join(NodeOS.homedir(), path.slice(1))
    : NodePath.resolve(folder, path);

/** Where a file the Mate asks for is; nothing for one it does not reach. */
export const reached = async (
  folder: string,
  path: string,
  reach: Reach,
): Promise<string | undefined> => {
  const from = reach === "full" ? anywhere(folder, path) : inside(folder, path);
  if (from === undefined || !NodeFS.existsSync(from)) return undefined;
  if (reach !== "plain") return from;
  return plainName(NodePath.relative(folder, from)) && (await straight(folder, from))
    ? from
    : undefined;
};

const send = async (
  folder: string,
  path: string,
  reach: Reach,
  to: NodeHttp2.ServerHttp2Stream,
) => {
  const from = await reached(folder, path, reach);
  if (from === undefined) {
    to.respond({ ":status": 404 });
    to.end(
      reach === "full" ? `There is no ${path} there.` : `There is no ${path} in the Mate's folder.`,
    );
    return;
  }
  to.respond({ ":status": 200 });
  await NodeStreamPromises.pipeline(filesOf(from, reach), to);
};

/** What lies in one folder of the Mate's, for it to choose from: names, sizes and times. */
export interface Listed {
  readonly name: string;
  readonly folder?: true;
  readonly size: number;
  readonly at: number;
}
/** A folder's entries, a thousand at a time. */
export interface ListedIn {
  /** The folder's whole path there: a name alone could be a file of the copy too. */
  readonly folder: string;
  readonly found: ReadonlyArray<Listed>;
  /** The name to read on after, where there is more. */
  readonly next?: string;
}
const LISTED = 1_000;
export const listOf = async (
  folder: string,
  path: string,
  reach: Reach,
  after = "",
): Promise<ListedIn | undefined> => {
  const from = await reached(folder, path, reach);
  if (from === undefined || !(await fs.stat(from)).isDirectory()) return undefined;
  const found: Listed[] = [];
  for (const name of (await fs.readdir(from)).sort()) {
    if (name.startsWith(".") || (after !== "" && name <= after)) continue;
    const last = found.at(-1);
    if (last !== undefined && found.length === LISTED) {
      return { folder: from, found, next: last.name };
    }
    const stat = await fs.lstat(NodePath.join(from, name)).catch(outOfReach);
    if (stat === undefined || (!stat.isFile() && !stat.isDirectory())) continue;
    const about = { name, size: stat.isFile() ? stat.size : 0, at: stat.mtimeMs };
    found.push(stat.isDirectory() ? { ...about, folder: true } : about);
  }
  return { folder: from, found };
};

const made = async (folder: string): Promise<ReadonlyArray<HostMade>> => {
  const copied = new Map<string, FileHead>();
  for (const list of (await fs.readdir(NodePath.join(folder, LISTS)).catch(absent)) ?? []) {
    if (!list.endsWith(".json")) continue;
    const name = list.slice(0, -".json".length);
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
        if (!entry.name.endsWith(".app") && name !== CHANGED_HERE) await look(path, name);
        continue;
      }
      const kind = MADE_KINDS[NodePath.extname(entry.name).slice(1).toLowerCase()];
      if (kind === undefined || !entry.isFile()) continue;
      const stat = await fs.stat(path).catch(outOfReach);
      if (stat === undefined || stat.size === 0) continue;
      const sent = copied.get(name);
      if (sent?.size === stat.size && sameTime(sent.at, stat.mtimeMs)) continue;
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
export const serveFiles = async (folder: string, reach: Reach): Promise<void> => {
  // What a copy left that ended with the program.
  const lists = NodePath.join(folder, LISTS);
  for (const name of (await fs.readdir(lists).catch(absent)) ?? []) {
    if (!name.endsWith(".json")) await fs.rm(NodePath.join(lists, name), { recursive: true });
  }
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
            await plan(folder, path, (await readJson(stream)) as ReadonlyArray<FileHead>, reach),
          );
        case "PUT /copy/files":
          return answer(stream, await receive(folder, path, stream, () => stream.destroyed, reach));
        case "GET /get":
          // What the page draws is only what was made in the folder.
          return send(
            folder,
            path,
            reach === "full" && url.searchParams.has("shown") ? "held" : reach,
            stream,
          );
        case "GET /list": {
          const found = await listOf(folder, path, reach, url.searchParams.get("after") ?? "");
          if (found !== undefined) return answer(stream, found);
          stream.respond({ ":status": 404 });
          return stream.end(`There is no folder ${path} there.`);
        }
        case "GET /made":
          return answer(stream, await made(folder));
        default:
          return stream.respond({ ":status": 404 }, { endStream: true });
      }
    };
    work().catch((error: unknown) => {
      if (stream.closed) return;
      if (stream.headersSent) return stream.close(NodeHttp2.constants.NGHTTP2_INTERNAL_ERROR);
      stream.respond({ ":status": 500 });
      stream.end(error instanceof Error ? error.message : String(error));
    });
  });
  server.emit("connection", await socketOf(NodeProcess.stdin, NodeProcess.stdout));
  NodeProcess.stdin.on("close", () => NodeProcess.exit(0));
};
