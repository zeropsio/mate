// @effect-diagnostics nodeBuiltinImport:off -- the step it tests reads and writes a build's files.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeZlib from "node:zlib";
import { expect, it } from "vite-plus/test";

import { packAssets } from "../../scripts/pack-assets";

// witness: apps/web/scripts/pack-assets.ts | NodeFS.rmSync(NodePath.join(web, "packed"), { recursive: true, force: true }); →
it("WL-PACKED: The build packs its own scripts, styles and wasm under their names, and leaves no packed copy of an earlier build; breaks: a browser gets a script larger than it need be, or one the build no longer has", async () => {
  const web = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "pack-assets-test-"));
  const assets = NodePath.join(web, "dist", "assets");
  const packed = NodePath.join(web, "packed", "br", "assets");
  try {
    NodeFS.mkdirSync(assets, { recursive: true });
    NodeFS.mkdirSync(packed, { recursive: true });
    NodeFS.writeFileSync(NodePath.join(packed, "old-1.js"), NodeZlib.brotliCompressSync("old"));
    const files = { "app-1.js": "let a;".repeat(500), "app-1.css": "a{}", "vt-1.wasm": "\0asm" };
    for (const [name, text] of Object.entries({ ...files, "font-1.woff2": "f" })) {
      NodeFS.writeFileSync(NodePath.join(assets, name), text);
    }
    await packAssets(web);
    const unpacked = NodeFS.readdirSync(packed).map((name) => [
      name,
      NodeZlib.brotliDecompressSync(NodeFS.readFileSync(NodePath.join(packed, name))).toString(),
    ]);
    expect(Object.fromEntries(unpacked)).toEqual(files);
  } finally {
    NodeFS.rmSync(web, { recursive: true, force: true });
  }
});
