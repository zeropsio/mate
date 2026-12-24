/**
 * What a person changed in a design lately, held against what others change after it: where that
 * takes the person's own away, they are told and offered it back, as whoever is overruled in the
 * same moment is. Each file is held as it would stand without the person's work, so two steps of
 * theirs are one, however others drew in between.
 */
import { changeWords } from "@t3tools/shared/design/changed";
import { designFileKind } from "@t3tools/shared/design/format";
import { joinFile } from "@t3tools/shared/design/join";
import { readScreen } from "@t3tools/shared/design/tree";

import type { DesignSource } from "../source";

/** Work of the person's older than this is the design's by now: changing it takes nothing away. */
const LATELY_MS = 10 * 60_000;

/** What both changed, and what happened to the person's: `gone` taken away by the other, else `both`. */
export type WorkMet = Pick<
  NonNullable<DesignSource["clashes"]>["list"][number],
  "file" | "of" | "label" | "tag"
> & {
  readonly kind: "gone" | "both";
};

/** The whole file taken away. */
const GONE = (file: string): WorkMet => ({ file, of: "all", label: "", kind: "gone" });

/** What a later change of somebody else's took of the person's in one file. */
export interface WorkTaken {
  readonly file: string;
  /** The file as it stands ("" where it was taken away), and with the person's own back in it. */
  readonly theirs: string;
  readonly mine: string;
  /** What both changed; empty where theirs only put back what stood before the person's. */
  readonly met: ReadonlyArray<WorkMet>;
  /**
   * Where nothing both changed (`met` empty): the things of the person's the other's change
   * deleted, and those it brought back that the person had deleted, by Layers' names.
   */
  readonly deleted: ReadonlyArray<string>;
  readonly broughtBack: ReadonlyArray<string>;
}

/** A page's things by tag, with Layers' names: what one text holds more of than another. */
const thingsIn = (file: string, text: string): Map<string, ReadonlyArray<string>> => {
  const byTag = new Map<string, Array<string>>();
  if (designFileKind(file) !== "screen" && designFileKind(file) !== "part") return byTag;
  const tree = readScreen(text);
  for (const node of tree.nodes.values()) {
    if (node.id === tree.body) continue;
    byTag.set(node.tag, [...(byTag.get(node.tag) ?? []), node.label]);
  }
  return byTag;
};
/**
 * The names of things `from` holds more of than `to`, by tag: words written otherwise are no
 * thing gone. Of a tag's names, those `to` lacks, else its last.
 */
const fewerIn = (
  from: Map<string, ReadonlyArray<string>>,
  to: Map<string, ReadonlyArray<string>>,
): ReadonlyArray<string> =>
  [...from].flatMap(([tag, names]) => {
    const left = to.get(tag) ?? [];
    const more = names.length - left.length;
    if (more <= 0) return [];
    const missing = names.filter((name) => !left.includes(name));
    return (missing.length >= more ? missing : names).slice(-more);
  });

export function ownWork() {
  const files = new Map<string, { readonly without: string; readonly at: number }>();
  return {
    /** The person changes a file: how it stood and stands; null: not there. */
    changed: (file: string, before: string | null, after: string | null, now: number) => {
      if (after === null) return files.delete(file);
      const held = files.get(file);
      const lately = held !== undefined && now - held.at <= LATELY_MS;
      return files.set(file, { without: lately ? held.without : (before ?? after), at: now });
    },
    /** What was held under `was` is `file` now. */
    renamed: (was: string, file: string) => {
      const held = files.get(was);
      files.delete(was);
      if (held !== undefined) files.set(file, held);
    },
    /** Somebody else changed a file; what that took of the person's, or null. */
    changedBy: (
      file: string,
      before: string | null,
      after: string | null,
      now: number,
    ): WorkTaken | null => {
      const held = files.get(file);
      if (held === undefined) return null;
      // The page itself taken away under the person's recent work: theirs is nothing at all.
      if (after === null && before !== null && now - held.at <= LATELY_MS) {
        files.delete(file);
        return {
          file,
          theirs: "",
          mine: before,
          met: [GONE(file)],
          deleted: [],
          broughtBack: [],
        };
      }
      const without =
        before === null || after === null || now - held.at > LATELY_MS
          ? undefined
          : joinFile(file, before, held.without, after)?.text;
      if (without === undefined) {
        files.delete(file);
        return null;
      }
      files.set(file, { ...held, without });
      // The person's work made again on the file as it now stands, which leads: what only comes
      // back in another order or put together with theirs stands there already, and is no loss.
      const again = joinFile(file, held.without, before!, after!);
      // With the person's own word where both changed one thing: what bringing it back writes.
      const kept = joinFile(file, held.without, after!, before!);
      if (again === null || kept === null) return null;
      // What both changed, each their own way: gone where theirs took it away.
      const met = kept.met.map(({ removal, ...one }): WorkMet => ({
        ...one,
        kind: removal === true ? "gone" : "both",
      }));
      // Put together again a file can differ in its spaces alone: only what a person would name counts.
      const said =
        met.length > 0 || designFileKind(file) === "manifest"
          ? null
          : changeWords(new Map([[file, after!]]), new Map([[file, again.text]]), [file]);
      if (met.length === 0 && said === null) return null;
      // Nothing both changed: what the other's change did to the person's own, where a thing tells it.
      const [mineHas, nowHas] =
        met.length > 0
          ? [new Map(), new Map()]
          : [thingsIn(file, kept.text), thingsIn(file, after!)];
      return {
        file,
        theirs: after!,
        mine: kept.text,
        met,
        deleted: fewerIn(mineHas, nowHas),
        broughtBack: fewerIn(nowHas, mineHas),
      };
    },
  };
}
