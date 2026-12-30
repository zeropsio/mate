// @effect-diagnostics nodeBuiltinImport:off
/**
 * A file that came over the link takes its place whole and never over a version nobody has seen:
 * what somebody saved there meanwhile stays, and both are kept.
 *
 * @module computer/whole
 */
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

/** Where a plain write to `path` goes: through links, also one whose file is not there now. */
const written = (path: string): string => {
  // The system's own way through: `..` after a linked folder leaves the folder it names, not the link.
  const place = NodePath.join(
    NodeFS.realpathSync.native(NodePath.dirname(path)),
    NodePath.basename(path),
  );
  if (NodeFS.lstatSync(place, { throwIfNoEntry: false })?.isSymbolicLink() !== true) return place;
  const link = NodeFS.readlinkSync(place);
  return written(NodePath.isAbsolute(link) ? link : `${NodePath.dirname(place)}/${link}`);
};

/** Puts the file `from` at `to` too; false, with nothing changed, where something stands. */
export const putWhereFree = (from: string, to: string): boolean => {
  const free = (put: () => void): boolean => {
    try {
      put();
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
      throw error;
    }
  };
  try {
    return free(() => NodeFS.linkSync(from, to));
  } catch {
    // A disk that has no second name for a file.
    return free(() => {
      NodeFS.copyFileSync(from, to, NodeFS.constants.COPYFILE_EXCL);
      const { atime, mtime } = NodeFS.statSync(from);
      NodeFS.utimesSync(to, atime, mtime);
    });
  }
};

export const savePicture = (bytes: Uint8Array, out: string): string | { exists: string } => {
  const path = NodePath.resolve(out.replace(/\.(png|jpe?g)$/i, "") + ".jpg");
  NodeFS.mkdirSync(NodePath.dirname(path), { recursive: true });
  try {
    NodeFS.writeFileSync(path, bytes, { flag: "wx" });
    return path;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return { exists: path };
    throw error;
  }
};

/** `path`, or the first numbered name like it that nothing has. */
export const freeName = (path: string): string => {
  const { dir, name, ext } = NodePath.parse(path);
  let free = path;
  for (let n = 2; NodeFS.lstatSync(free, { throwIfNoEntry: false }) !== undefined; n += 1) {
    free = NodePath.join(dir, `${name} ${n}${ext}`);
  }
  return free;
};

/**
 * Opens a file that takes its place only at `end`; `drop` leaves all as it was. What was saved there
 * after `since`, when it was asked for, is not replaced: a folder's other files may have come first.
 */
export const openWhole = async (path: string, at: number, since: number) => {
  const place = written(path);
  const before = NodeFS.lstatSync(place, { throwIfNoEntry: false });
  /** Still the file this one is to replace, as it was when it was asked for. */
  const isBefore = (file: string): boolean => {
    const now = NodeFS.lstatSync(file, { throwIfNoEntry: false });
    return (
      before?.isFile() === true &&
      before.ctimeMs < since &&
      now?.ino === before.ino &&
      now.size === before.size &&
      now.mtimeMs === before.mtimeMs
    );
  };
  // A name of its own: nothing that stands there is ever this one.
  const beside = `${place}.${NodeCrypto.randomBytes(6).toString("hex")}.part`;
  const old = `${beside}.old`;
  const file = await NodeFS.promises.open(beside, "wx");
  const { name, ext, dir } = NodePath.parse(place);
  const giveBack = () => {
    if (putWhereFree(old, place)) NodeFS.rmSync(old);
    else NodeFS.renameSync(old, freeName(place));
  };
  return {
    // The whole piece: a plain write may take only a part of it and say so in its answer.
    write: (bytes: Uint8Array) => file.writeFile(bytes),
    /** Where it is now: its place, or a name beside when somebody saved there meanwhile. */
    end: async (): Promise<string> => {
      await file.close();
      NodeFS.utimesSync(beside, at / 1000, at / 1000);
      if (before !== undefined) NodeFS.chmodSync(beside, before.mode);
      let mine = false;
      // A rename changes the ctime, so it is compared only before one.
      if (
        isBefore(place) &&
        NodeFS.lstatSync(place, { throwIfNoEntry: false })?.ctimeMs === before?.ctimeMs
      ) {
        // Out of the way first and looked at there: a save between a look and a rename would be lost.
        NodeFS.renameSync(place, old);
        mine = isBefore(old);
        if (!mine) giveBack();
      }
      try {
        let to = path;
        while (!putWhereFree(beside, to === path ? place : to)) {
          to = freeName(NodePath.join(dir, `${name} (from the computer)${ext}`));
        }
        if (mine) NodeFS.rmSync(old);
        return to;
      } catch (error) {
        if (mine) giveBack();
        throw error;
      } finally {
        NodeFS.rmSync(beside, { force: true });
      }
    },
    drop: async () => {
      NodeFS.rmSync(beside, { force: true });
      await file.close().catch(() => {});
    },
  };
};
