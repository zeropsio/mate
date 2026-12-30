// @effect-diagnostics nodeBuiltinImport:off globalDate:off globalConsole:off
/**
 * One writes what the person allows at a time (`allowed.ts`): the running program, or a line in the terminal
 * once that program has ended. A line puts its mark down and only then looks for the program; the program
 * writes down that it runs and only then looks for the mark. So one of them always sees the other, also
 * where the system starts the program again in between: that one ends at once.
 *
 * The mark stands for a moment, never while a person is asked anything. One left by a line that was cut
 * counts for nothing.
 *
 * @module computer/host/line
 */
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeProcess from "node:process";

/** A line that took longer, as on a computer that slept meanwhile, writes nothing. */
const LINE_MS = 30_000;
/** Longer than a line may write: what it left is nobody's then, whoever has its number. */
const LEFT_MS = 2 * LINE_MS;

const fileOf = (root: string) => NodePath.join(root, "line.pid");
const read = (root: string): string | undefined => {
  try {
    return NodeFS.readFileSync(fileOf(root), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
};
const lives = (words: string): boolean => {
  const [pid = 0, since = 0] = words.split(" ").map(Number);
  if (pid <= 0 || Math.abs(Date.now() - since) > LEFT_MS) return false;
  try {
    NodeProcess.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

/** Whether a line writes here now. */
export const lineWrites = (root: string): boolean => {
  const words = read(root);
  return words !== undefined && lives(words);
};

export interface Line {
  /** Whether it may still write: asked right before it does. */
  readonly mine: () => boolean;
  readonly leave: () => void;
}
/** Nothing where another line writes; throws where the disk takes no mark. */
export const takeLine = (root: string): Line | undefined => {
  if (lineWrites(root)) return undefined;
  const since = Date.now();
  const words = `${NodeProcess.pid} ${since}`;
  NodeFS.rmSync(fileOf(root), { force: true });
  try {
    NodeFS.writeFileSync(fileOf(root), words, { flag: "wx" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return undefined;
    throw error;
  }
  const mine = () => read(root) === words && Math.abs(Date.now() - since) < LINE_MS;
  return {
    mine,
    leave: () => {
      try {
        if (read(root) === words) NodeFS.rmSync(fileOf(root), { force: true });
      } catch (error) {
        console.error(error);
      }
    },
  };
};
