#!/usr/bin/env node
// @effect-diagnostics nodeBuiltinImport:off globalConsole:off -- a build step over node's own fetch and crypto.
/**
 * Fetches the photo editor's model weights for our own static host: each file from a pinned
 * revision, checked against its SHA-256 before it is kept, and written under a name made from that
 * checksum, so a browser may keep it for good. `photo-models.json` beside them says which name
 * holds which file. Never in git; not yet part of a build.
 *
 *   node scripts/fetch-photo-models.ts <folder>
 */
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

/**
 * Segment Anything 2.1 tiny (Apache-2.0, Meta), in the 16-bit ONNX form converted by
 * onnx-community from facebook/sam2.1-hiera-tiny. The `.onnx` files name their `_data` files
 * inside them; the editor maps those names to the stored ones.
 */
const REVISION = "b9034919d2d898944252ac8984061e0efa48ed21";
const FROM = `https://huggingface.co/onnx-community/sam2.1-hiera-tiny-ONNX/resolve/${REVISION}/onnx`;
const FILES: ReadonlyArray<{
  readonly name: string;
  readonly sha256: string;
  readonly bytes: number;
}> = [
  {
    name: "vision_encoder_fp16.onnx",
    sha256: "7773e79d589dada8e1e630cc7eb18b17b2c5b4faeb1eaab5ebf9df618ecbd50a",
    bytes: 314_925,
  },
  {
    name: "vision_encoder_fp16.onnx_data",
    sha256: "a4dd3759e9b6a476d991fb3493787992e78777e51462695e1bede71ae258103e",
    bytes: 67_005_504,
  },
  {
    name: "prompt_encoder_mask_decoder_fp16.onnx",
    sha256: "00ac7200451f246e8307aa1a1648113f47dc45625738406403a0e6b86c69fc55",
    bytes: 229_799,
  },
  {
    name: "prompt_encoder_mask_decoder_fp16.onnx_data",
    sha256: "027b457a53f5bd76bb401c59555448451d04b4eab6d2f6a6758406b40133ee2c",
    bytes: 10_454_016,
  },
];

/** The stored name: the checksum's first 20 characters, then the file's own name. */
const storedName = (file: { name: string; sha256: string }) =>
  `${file.sha256.slice(0, 20)}-${file.name}`;

async function fetchChecked(file: (typeof FILES)[number], to: string): Promise<void> {
  const target = NodePath.join(to, storedName(file));
  if (NodeFS.existsSync(target) && sha256Of(NodeFS.readFileSync(target)) === file.sha256) return;
  const response = await fetch(`${FROM}/${file.name}`);
  if (!response.ok) throw new Error(`${file.name}: ${response.status} ${response.statusText}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const got = sha256Of(bytes);
  if (bytes.length !== file.bytes || got !== file.sha256)
    throw new Error(`${file.name}: ${bytes.length} bytes, sha256 ${got}; expected ${file.sha256}`);
  NodeFS.writeFileSync(target, bytes);
}

const sha256Of = (bytes: Uint8Array) => NodeCrypto.createHash("sha256").update(bytes).digest("hex");

export async function fetchPhotoModels(to: string): Promise<void> {
  NodeFS.mkdirSync(to, { recursive: true });
  for (const file of FILES) await fetchChecked(file, to);
  NodeFS.writeFileSync(
    NodePath.join(to, "photo-models.json"),
    `${JSON.stringify(Object.fromEntries(FILES.map((f) => [f.name, storedName(f)])), null, 2)}\n`,
  );
}

if (import.meta.main) {
  const to = process.argv[2];
  if (!to) throw new Error("Usage: node scripts/fetch-photo-models.ts <folder>");
  await fetchPhotoModels(NodePath.resolve(to));
  console.log(`photo models in ${to}`);
}
