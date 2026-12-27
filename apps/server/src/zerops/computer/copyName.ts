// @effect-diagnostics nodeBuiltinImport:off
/**
 * What a directory of the Mate is called on its computers: its own name, and with a short id where
 * another directory has that name already, so two never share a copy.
 *
 * @module computer/copyName
 */
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

/** `dir`, one computer's, keeps a file for each name with the directory that has it: the first to ask. */
export const copyName = (dir: string, cwd: string): string => {
  const own = NodePath.basename(cwd);
  // The root of the Mate has no name, so no copy either.
  if (own === "") return own;
  const id = NodeCrypto.createHash("sha256").update(cwd).digest("hex");
  NodeFS.mkdirSync(dir, { recursive: true });
  for (const name of [own, `${own}-${id.slice(0, 4)}`]) {
    // A Mac takes App for app, and a letter with its accent for the two apart.
    const one = name.normalize().toLowerCase();
    const file = NodePath.join(dir, NodeCrypto.createHash("sha256").update(one).digest("hex"));
    const mine = `${file}.${NodeCrypto.randomBytes(4).toString("hex")}`;
    NodeFS.writeFileSync(mine, cwd);
    try {
      // Whole at once: another command reads it the moment it is there.
      NodeFS.linkSync(mine, file);
      return name;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      if (NodeFS.readFileSync(file, "utf8") === cwd) return name;
    } finally {
      NodeFS.rmSync(mine);
    }
  }
  return `${own}-${id}`;
};
