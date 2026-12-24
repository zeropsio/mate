// @effect-diagnostics nodeBuiltinImport:off - a package laid out on disk, no Effect runtime.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { expect, it } from "vite-plus/test";
import { filesBelow, serverArtifactInputs } from "./lib/server-artifact-inputs.ts";

function packageOf(files: Readonly<Record<string, string>>) {
  const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "server-inputs-"));
  for (const [path, text] of Object.entries(files)) {
    NodeFS.mkdirSync(NodePath.dirname(NodePath.join(dir, path)), { recursive: true });
    NodeFS.writeFileSync(NodePath.join(dir, path), text);
  }
  return dir;
}
const program = {
  "dist/program.mjs": "",
  "dist/program.inputs.json": JSON.stringify({
    files: ["program.mjs"],
    sources: ["packages/shared/src/index.ts"],
  }),
};

// witness: scripts/lib/server-artifact-inputs.ts | if (origin !== undefined) inputs.add(origin); → if (origin !== undefined) continue;
it("GA-INPUTS: a release lists every source its packs read and every file packed as it is; breaks: a change to one of them alone is called released and reaches nobody", () => {
  const dir = packageOf({ ...program, "bin/mate": "", "node_modules/node-pty/package.json": "" });
  const inputs = serverArtifactInputs(dir, filesBelow(dir));
  expect(inputs).toEqual(
    expect.arrayContaining([
      "apps/server/bin/mate",
      "packages/shared/package.json",
      "packages/shared/src/index.ts",
      "pnpm-lock.yaml",
    ]),
  );
});

// witness: scripts/lib/server-artifact-inputs.ts | if (unknown.length > 0) { → if (unknown.length > 1) {
it("GA-INPUTS-UNKNOWN: a packed file of no known origin stops the release by name; breaks: a program packed another way goes out once and its next change never", () => {
  const dir = packageOf({ ...program, "dist/other.mjs": "" });
  expect(() => serverArtifactInputs(dir, filesBelow(dir))).toThrow("dist/other.mjs");
});
