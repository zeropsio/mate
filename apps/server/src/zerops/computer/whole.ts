// @effect-diagnostics nodeBuiltinImport:off
/**
 * A file brought from a computer: beside its place until it came whole, so one that is cut leaves
 * what was there.
 *
 * @module computer/whole
 */
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

/** Where a plain write to `path` goes: through links, also one whose file is not there now. */
const written = (path: string): string => {
  const link = NodeFS.lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink() === true;
  if (!link) return path;
  const folder = NodeFS.realpathSync(NodePath.dirname(path));
  return written(NodePath.resolve(folder, NodeFS.readlinkSync(path)));
};

/** Opens a file that takes its place only at `end`; `drop` leaves all as it was. */
export const openWhole = async (path: string, at: number) => {
  const before = NodeFS.statSync(path, { throwIfNoEntry: false });
  const place = written(path);
  // A name of its own: nothing that stands there is ever this one.
  const beside = `${place}.${NodeCrypto.randomBytes(6).toString("hex")}.part`;
  const file = await NodeFS.promises.open(beside, "wx");
  const drop = async () => {
    await file.close().catch(() => {});
    NodeFS.rmSync(beside, { force: true });
  };
  return {
    write: async (bytes: Uint8Array) => {
      await file.write(bytes);
    },
    end: async () => {
      await file.close();
      NodeFS.utimesSync(beside, at / 1000, at / 1000);
      if (before !== undefined) NodeFS.chmodSync(beside, before.mode);
      NodeFS.renameSync(beside, place);
    },
    drop,
  };
};
