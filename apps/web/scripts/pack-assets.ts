#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off globalDate:off -- a build step over node's own zlib.
/**
 * Packs the built scripts, styles and wasm of `dist/assets` with Brotli into
 * `packed/br/assets`, each under its own name: `infra/web/nginx/files.conf` sends them to a browser
 * that takes Brotli. It runs after every pass that writes into `dist` (`zerops.yml`).
 */
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeUtil from "node:util";
import * as NodeZlib from "node:zlib";

const brotli = NodeUtil.promisify(NodeZlib.brotliCompress);
const PACKED = /\.(?:js|css|wasm)$/;
// The highest quality takes 40 times as long as this one and makes the files 8% smaller. Only the
// files that the page loads itself get it: every opening waits for those.
const LATER_QUALITY = 9;

export async function packAssets(web: string) {
  const from = NodePath.join(web, "dist", "assets");
  const to = NodePath.join(web, "packed", "br", "assets");
  NodeFS.rmSync(NodePath.join(web, "packed"), { recursive: true, force: true });
  NodeFS.mkdirSync(to, { recursive: true });
  const index = NodePath.join(web, "dist", "index.html");
  const page = NodeFS.existsSync(index) ? NodeFS.readFileSync(index, "utf8") : "";
  const first = new Set(
    [...page.matchAll(/ (?:src|href)="\/assets\/([^"]+)"/g)].map((match) => match[1]),
  );
  const names = NodeFS.readdirSync(from).filter((name) => PACKED.test(name));
  const sizes = new Map(
    names.map((name) => [name, NodeFS.statSync(NodePath.join(from, name)).size]),
  );
  // The largest first: the last file packed is then a small one, and no thread waits on it.
  const queue = names.toSorted((a, b) => sizes.get(b)! - sizes.get(a)!).values();
  let raw = 0;
  let packed = 0;
  const lane = async () => {
    for (const name of queue) {
      const bytes = NodeFS.readFileSync(NodePath.join(from, name));
      const small = await brotli(bytes, {
        params: {
          [NodeZlib.constants.BROTLI_PARAM_QUALITY]: first.has(name)
            ? NodeZlib.constants.BROTLI_MAX_QUALITY
            : LATER_QUALITY,
          [NodeZlib.constants.BROTLI_PARAM_SIZE_HINT]: bytes.length,
        },
      });
      raw += bytes.length;
      packed += small.length;
      NodeFS.writeFileSync(NodePath.join(to, name), small);
    }
  };
  await Promise.all(Array.from({ length: NodeOS.availableParallelism() }, lane));
  return { files: names.length, raw, packed };
}

if (import.meta.main) {
  // Brotli runs on libuv's threads, four unless this is set before the first of them starts.
  process.env.UV_THREADPOOL_SIZE = String(NodeOS.availableParallelism());
  const began = Date.now();
  const { files, raw, packed } = await packAssets(NodePath.join(import.meta.dirname, ".."));
  if (files === 0) {
    console.error("pack-assets: dist/assets holds no script, style or wasm: build first");
    process.exit(1);
  }
  console.log(
    `Packed ${files} files, ${raw} B to ${packed} B, in ${((Date.now() - began) / 1000).toFixed(1)} s on ${NodeOS.availableParallelism()} threads`,
  );
}
