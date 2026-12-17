// @effect-diagnostics nodeBuiltinImport:off -- Vite's build runs outside Effect.
/**
 * The React Compiler's output kept between builds and dev server starts, so a pass compiles only the
 * files that changed (`MATE_REACT_COMPILER_CACHE`, a directory relative to the repository root). The
 * Babel pass costs about 95 s of each hosted build pass and is pure: its output follows from the
 * file's id and code, the command (build or serve), the Babel options the config gives it, and the
 * versions of the code that compiles. The key holds all of them, so a changed input misses and
 * compiles again. The hosted build keeps the directory in Zerops' build cache (`zerops.yml`); its
 * harness pass reuses the app pass's output for every file the two share. The dev pool's dev server
 * keeps it in the lease's `node_modules` (`.zcp/dev-servers.json`), so its start after a pool's wake
 * compiles nothing. An entry unused for two weeks is removed when a pass starts.
 */
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import type babel from "@rolldown/plugin-babel";
import type { Plugin } from "vite-plus";

const KEPT_MS = 14 * 24 * 60 * 60 * 1000;
const web = NodePath.join(import.meta.dirname, "..");

/**
 * Where each package that turns a source file into the compiled one is installed, relative to the
 * repository: pnpm names that directory by the package's version and its peers' (`@babel/core`'s
 * among them), so an upgrade of any of them changes it.
 */
function compilerInstalls() {
  const root = NodePath.join(web, "../..");
  return ["@rolldown/plugin-babel", "@vitejs/plugin-react", "babel-plugin-react-compiler"]
    .map((name) => NodePath.relative(root, NodeFS.realpathSync(new URL(import.meta.resolve(name)))))
    .join("\n");
}

/**
 * Wraps the Babel plugin's transform with the cache in `directory`. `config` is the source the Babel
 * options are written in (`vite.config.ts`), so a change to them misses every entry; `command` keeps
 * a build's entries apart from a dev server's.
 */
export function cacheReactCompiler<Compiler extends ReturnType<typeof babel>>(
  compiler: Compiler,
  directory: string,
  config: string,
  command: "build" | "serve",
): { compiler: Compiler; plugin: Plugin } {
  const salt = NodeCrypto.createHash("sha256")
    .update(compilerInstalls())
    .update("\0")
    .update(NodeFS.readFileSync(config))
    .update(`\0${command}`)
    .digest("hex");
  NodeFS.mkdirSync(directory, { recursive: true });
  let hits = 0;
  let misses = 0;
  const wrapped = compiler.then((plugin) => {
    const transform = plugin.transform;
    if (typeof transform !== "object") throw new Error("Missing Babel transform hook");
    const handler = transform.handler;
    transform.handler = async function (code, id, meta) {
      const key = NodeCrypto.createHash("sha256")
        .update(salt)
        .update(
          `\0${(this as { environment?: { name: string } }).environment?.name ?? ""}\0${meta?.moduleType ?? "js"}\0${id}\0`,
        )
        .update(code)
        .digest("hex");
      const entry = NodePath.join(directory, `${key}.json`);
      // An entry missing or unreadable is compiled again and written anew.
      const kept = await NodeFS.promises
        .readFile(entry, "utf8")
        .then((text) => JSON.parse(text) as unknown)
        .catch(() => undefined);
      if (kept !== undefined) {
        const now = new Date();
        await NodeFS.promises.utimes(entry, now, now).catch(() => {});
        hits++;
        return kept as Awaited<ReturnType<typeof handler>>;
      }
      const result = await handler.call(this, code, id, meta);
      misses++;
      if (result && typeof result === "object") {
        // Written whole under another name, then renamed: a pass reading beside it never sees half.
        const partial = `${entry}.${process.pid}.${NodeCrypto.randomUUID()}`;
        await NodeFS.promises.writeFile(partial, JSON.stringify(result));
        await NodeFS.promises.rename(partial, entry);
      }
      return result;
    };
    return plugin;
  }) as Compiler;
  const plugin: Plugin = {
    name: "mate:react-compiler-cache",
    async buildStart() {
      const cutoff = Date.now() - KEPT_MS;
      for (const name of await NodeFS.promises.readdir(directory)) {
        const path = NodePath.join(directory, name);
        const stat = await NodeFS.promises.stat(path).catch(() => undefined);
        if (stat && stat.mtimeMs < cutoff) await NodeFS.promises.rm(path, { force: true });
      }
    },
    buildEnd(error) {
      if (!error) this.info(`React Compiler cache: ${hits} kept, ${misses} compiled`);
      hits = 0;
      misses = 0;
    },
  };
  return { compiler: wrapped, plugin };
}
