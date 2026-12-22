// @effect-diagnostics nodeBuiltinImport:off -- Vitest worker environment.
import * as NodeFS from "node:fs";
import * as NodeModule from "node:module";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";
import * as NodeUtil from "node:util";

/** One thing a unit asked the machine for: a path it read, or a program or thread it started. */
export interface UnitRead {
  /** The unit file whose cases ran, repository-relative. */
  readonly unit: string;
  /** The path's bytes, its directory's names, those of its whole tree, only what it is; or a use whose reads nobody sees. */
  readonly kind: "content" | "names" | "tree" | "stat" | "unseen";
  /** Repository-relative inside the repository, absolute outside it. */
  readonly what: string;
  /** The repository's modules on the call stack: each may hold what was read for the next unit. */
  readonly through: ReadonlyArray<string>;
}

const kinds: Readonly<Record<Exclude<UnitRead["kind"], "tree">, ReadonlyArray<string>>> = {
  content: [
    "copyFile",
    "copyFileSync",
    "createReadStream",
    "open",
    "openAsBlob",
    "openSync",
    "readFile",
    "readFileSync",
  ],
  names: ["opendir", "opendirSync", "readdir", "readdirSync"],
  stat: [
    "access",
    "accessSync",
    "existsSync",
    "lstat",
    "lstatSync",
    "readlink",
    "readlinkSync",
    "realpath",
    "realpathSync",
    "stat",
    "statSync",
  ],
  unseen: ["cp", "cpSync", "glob", "globSync"],
};
const starters = ["exec", "execFile", "execFileSync", "execSync", "fork", "spawn", "spawnSync"];

const pathOf = (value: unknown): string => {
  if (typeof value === "string") return value;
  if (value instanceof NodeURL.URL && value.protocol === "file:")
    return NodeURL.fileURLToPath(value);
  if (value instanceof Uint8Array) return Buffer.from(value).toString();
  return "?";
};

/**
 * Appends to `report` each path this worker asks the file system for and each program or thread it
 * starts, once per unit and caller, through the modules every importer shares. Installed packages
 * and the temporary directory are left out: the first are named by the installed lockfile, the
 * second holds what the case itself wrote.
 */
export function reportReads(root: string, report: string): void {
  const append = NodeFS.appendFileSync;
  const inside = `${root}/`;
  const temporary = [
    process.env.TMPDIR,
    "/tmp/",
    "/private/tmp/",
    "/var/folders/",
    "/private/var/folders/",
  ]
    .filter((directory) => directory !== undefined && directory !== "")
    .map((directory) => `${NodePath.resolve(directory!)}/`);
  const relative = (path: string) => (path.startsWith(inside) ? path.slice(inside.length) : path);
  const told = new Set<string>();
  const tell = (asked: UnitRead["kind"], args: ReadonlyArray<unknown>, started: boolean) => {
    // A descriptor was opened by its path before.
    if (!started && typeof args[0] === "number") return;
    const named = pathOf(args[0]);
    const path = started || named === "?" ? named : NodePath.resolve(named);
    if (
      !started &&
      (/\/node_modules\//iu.test(path) ||
        temporary.some((directory) => `${path}/`.startsWith(directory)))
    )
      return;
    const options = args[1];
    const recursive =
      typeof options === "object" && options !== null && Reflect.get(options, "recursive") === true;
    const kind =
      path === "?" || (recursive && asked !== "names") ? "unseen" : recursive ? "tree" : asked;
    const worker = Reflect.get(globalThis, "__vitest_worker__") as
      | { filepath?: string }
      | undefined;
    const limit = Error.stackTraceLimit;
    Error.stackTraceLimit = 100;
    const stack = new Error().stack ?? "";
    Error.stackTraceLimit = limit;
    const through = new Set<string>();
    for (const [, file] of stack.matchAll(/(?:file:\/\/)?(\/[^\s():]+)/gu))
      if (
        file!.startsWith(inside) &&
        !file!.includes("/node_modules/") &&
        file !== import.meta.filename
      )
        through.add(relative(file!));
    const line = JSON.stringify({
      unit: relative(worker?.filepath ?? "?"),
      kind,
      what: relative(path),
      through: [...through].sort(),
    } satisfies UnitRead);
    if (told.has(line)) return;
    told.add(line);
    append(report, `${line}\n`);
  };
  const wrap = (owner: object, name: string, kind: UnitRead["kind"], started = false) => {
    const original: unknown = Reflect.get(owner, name);
    if (typeof original !== "function") return;
    // promisify() takes this one instead, and a proxy may not answer it with another.
    const promised: unknown = Reflect.get(original, NodeUtil.promisify.custom);
    if (typeof promised === "function") {
      const told = (call: Function) =>
        function (this: unknown, ...args: unknown[]) {
          tell(kind, args, started);
          return Reflect.apply(call, this, args);
        };
      Reflect.set(
        owner,
        name,
        Object.assign(told(original), { [NodeUtil.promisify.custom]: told(promised) }),
      );
      return;
    }
    Reflect.set(
      owner,
      name,
      new Proxy(original, {
        apply(target, self, args) {
          tell(kind, args, started);
          return Reflect.apply(target, self, args);
        },
        construct(target, args, next) {
          tell(kind, args, started);
          return Reflect.construct(target, args, next) as object;
        },
      }),
    );
  };
  const require = NodeModule.createRequire(import.meta.url);
  const fs = require("node:fs") as typeof NodeFS;
  for (const kind of ["content", "names", "stat", "unseen"] as const)
    for (const name of kinds[kind]) {
      wrap(fs, name, kind);
      wrap(fs.promises, name, kind);
    }
  const processes = require("node:child_process") as object;
  for (const name of starters) wrap(processes, name, "unseen", true);
  wrap(require("node:worker_threads") as object, "Worker", "unseen", true);
  NodeModule.syncBuiltinESMExports();
}
