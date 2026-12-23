/**
 * What a canvas wrote itself, until the Mate tells it back: the one place that says whether a
 * change to the design's files is the person's own. The Mate tells a write to every canvas, the
 * writer's too, before or after it answers it, and by then the person may have gone on. So a change
 * is theirs because this canvas sent exactly that text, never because of what it shows by now.
 */

interface Sent {
  /** Null: the file deleted. */
  readonly text: string | null;
  /**
   * `sent`: no answer yet; `stands`: written; `unsure`: its answer was lost or said it failed;
   * `told`: the Mate told it back, and may again, late, after a newer one.
   */
  readonly state: "sent" | "stands" | "unsure" | "told";
}

/** `behind`: the person's own, and a later write of theirs stands already. */
export type Whose = "own" | "behind" | "theirs";

/** Texts kept a file: one whose answer was lost is never told back. */
const HELD = 8;

export function ownWrites() {
  const files = new Map<string, ReadonlyArray<Sent>>();
  const keep = (file: string, sent: ReadonlyArray<Sent>) => {
    if (sent.length === 0) files.delete(file);
    else files.set(file, sent.slice(-HELD));
  };
  return {
    /** A write leaves: every file it changes, by the text it gives it. */
    send: (texts: ReadonlyMap<string, string | null>) => {
      for (const [file, text] of texts)
        keep(file, [...(files.get(file) ?? []), { text, state: "sent" }]);
    },
    /** The write under way was answered. */
    answered: (answer: "written" | "conflict" | "failed") => {
      for (const [file, sent] of files)
        keep(
          file,
          answer === "conflict"
            ? sent.filter(({ state }) => state !== "sent")
            : sent.map((one) =>
                one.state === "sent"
                  ? { ...one, state: answer === "written" ? "stands" : "unsure" }
                  : one,
              ),
        );
    },
    /** What was written under `was` stands under `file` now. */
    renamed: (was: string, file: string) => {
      const sent = files.get(was) ?? [];
      files.delete(was);
      keep(file, sent);
    },
    /**
     * The Mate tells a file anew: whose text that is. `by` is who the Mate says wrote it
     * (`DesignFile.by`), where it says: another Mate or the project's history (`project`) is
     * never this canvas's late echo, even of a text the person once wrote.
     */
    told: (file: string, text: string | null, by?: string): Whose => {
      const sent = files.get(file) ?? [];
      const at = by === "project" ? -1 : sent.findLastIndex((one) => one.text === text);
      // Somebody else's stands on what was written before it: only a write under way is still to come.
      if (at === -1) {
        keep(
          file,
          sent.filter(({ state }) => state === "sent"),
        );
        return "theirs";
      }
      const after = sent.slice(at + 1);
      // What is told is kept as told: a source that reads late can tell it again after a newer one.
      keep(file, [
        ...sent.slice(0, at + 1).map((one) => ({ ...one, state: "told" as const })),
        ...after,
      ]);
      return after.some(({ state }) => state === "stands" || state === "told") ? "behind" : "own";
    },
  };
}
