// @effect-diagnostics nodeBuiltinImport:off -- Read a gate's comparison revision through Git.
import * as NodeChildProcess from "node:child_process";

/** Git frames each blob by its byte count. Both a path and its content can include a newline. */
export function baseFiles(root: string, revision: string, files: Iterable<string>) {
  const paths = [...new Set(files)];
  const result = new Map<string, string>();
  if (!paths.length) return result;
  const output = NodeChildProcess.execFileSync("git", ["cat-file", "--batch", "-Z"], {
    cwd: root,
    input: paths.map((file) => `${revision}:${file}\0`).join(""),
    maxBuffer: 1024 * 1024 * 1024,
  });
  let offset = 0;
  for (const file of paths) {
    const end = output.indexOf(0, offset);
    const header = output.toString("utf8", offset, end);
    offset = end + 1;
    if (header === `${revision}:${file} missing`) continue;
    const size = Number(/^[a-f0-9]+ (?:blob|tree|commit) (\d+)$/u.exec(header)?.[1]);
    if (end < 0 || !Number.isSafeInteger(size) || output[offset + size] !== 0)
      throw new Error(`Invalid git cat-file result for ${revision}:${file}`);
    if (header.includes(" blob ")) result.set(file, output.toString("utf8", offset, offset + size));
    offset += size + 1;
  }
  return result;
}
