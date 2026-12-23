/**
 * What a person changed in a design lately, held against what others change after it: where that
 * takes the person's own away, they are told and offered it back, as whoever is overruled in the
 * same moment is. Each file is held as it would stand without the person's work, so two steps of
 * theirs are one, however others drew in between.
 */
import { changeWords } from "@t3tools/shared/design/changed";
import { designFileKind } from "@t3tools/shared/design/format";
import { joinFile, type DesignMet } from "@t3tools/shared/design/join";

/** Work of the person's older than this is the design's by now: changing it takes nothing away. */
const LATELY_MS = 10 * 60_000;

/** What a later change of somebody else's took of the person's in one file. */
export interface WorkTaken {
  readonly file: string;
  /** The file as it stands, and with the person's own back in it. */
  readonly theirs: string;
  readonly mine: string;
  /** What both changed; empty where theirs only put back what stood before the person's. */
  readonly met: ReadonlyArray<DesignMet>;
  /** There, what the person's was: "“Mira's plants”", "Look of Card"; else null. */
  readonly was: string | null;
}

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
      const without =
        before === null || after === null || now - held.at > LATELY_MS
          ? undefined
          : joinFile(file, before, held.without, after)?.text;
      if (without === undefined) {
        files.delete(file);
        return null;
      }
      files.set(file, { ...held, without });
      const kept = joinFile(file, held.without, after!, before!);
      if (kept === null) return null;
      const { text: mine, met } = kept;
      // Put together again a file can differ in its spaces alone: only what a person would name counts.
      const was =
        met.length > 0 || designFileKind(file) === "manifest"
          ? null
          : changeWords(new Map([[file, after!]]), new Map([[file, mine]]), [file]);
      return met.length > 0 || was !== null ? { file, theirs: after!, mine, met, was } : null;
    },
  };
}
