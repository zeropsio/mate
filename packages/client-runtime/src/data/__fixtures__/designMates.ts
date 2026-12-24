/**
 * Mates of one design that speak steps, for test pages: each keeps the steps it has heard, any
 * seat's, and shows the design as every Mate folds them (`fileNow`) over the project's files. A
 * canvas's write gives its Mate its steps, which it takes once (`took`) and passes to the other
 * Mates late, sometimes twice, in any order (SAVES-OPS.md §6b).
 */
import type { DesignFileEdit } from "@t3tools/contracts";
import { designFileKind } from "@t3tools/shared/design/format";
import type { DesignText } from "@t3tools/shared/design/model";
import { fileNow, idsOf, type IdText, type OpStep } from "@t3tools/shared/design/ops";

import type { MateDesignWriteAnswer } from "../operations/mateDesignWrite.ts";

export interface DesignMate {
  readonly seat: string;
  /** The design as this Mate shows it, the same object for a file that did not change. */
  readonly files: () => ReadonlyMap<string, DesignText>;
  /** The highest counter of a step it heard. */
  readonly clock: () => number;
  /** A canvas's write: its steps taken once each, answered with the files they touch and `took`. */
  readonly write: (edits: ReadonlyArray<DesignFileEdit>) => Promise<MateDesignWriteAnswer>;
  /** Called whenever what it shows changes. */
  readonly listen: (heard: () => void) => () => void;
}

const keyOf = (step: { readonly seat: string; readonly clock: number; readonly file: string }) =>
  `${step.seat}:${String(step.clock)}:${step.file}`;

/** Mates of one design, by their seats, over the project's `files`. */
export function designMates(
  files: Readonly<Record<string, string>>,
  seats: ReadonlyArray<string>,
  options: {
    /** Runs `then` after `ms`, on the caller's clock: a page's timer, a case's next turn. */
    readonly later: (then: () => void, ms: number) => void;
    readonly lateMs: () => number;
    readonly twice: () => boolean;
  },
): ReadonlyMap<string, DesignMate> {
  const project = new Map<string, IdText>(
    Object.entries(files).map(([file, text]) => [
      file,
      {
        text,
        ids:
          designFileKind(file) === "screen" || designFileKind(file) === "part"
            ? idsOf(text, "c0")
            : new Map(),
      },
    ]),
  );
  const heard = new Map<string, { steps: Array<OpStep>; keys: Set<string> }>();
  const ears = new Map<string, Set<() => void>>();
  const shown = new Map<string, Map<string, DesignText>>();
  let revision = 0;

  const tell = (seat: string) => {
    for (const ear of ears.get(seat) ?? []) ear();
  };
  const see = (seat: string): Map<string, DesignText> => {
    const steps = heard.get(seat)!.steps;
    const names = new Set([...project.keys(), ...steps.map(({ file }) => file)]);
    const before = shown.get(seat) ?? new Map<string, DesignText>();
    const theme = before.get("theme.css")?.text ?? files["theme.css"] ?? null;
    const next = new Map<string, DesignText>();
    for (const file of names) {
      const done = fileNow(
        file,
        project.get(file) ?? null,
        steps.filter((step) => step.file === file),
        { theme },
      ).file;
      if (done === null) continue;
      const was = before.get(file);
      next.set(
        file,
        was?.text === done.text
          ? was
          : {
              file,
              revision: `ops${String(++revision)}`,
              text: done.text,
              ids: [...done.ids.values()],
            },
      );
    }
    shown.set(seat, next);
    return next;
  };
  /** A Mate takes a step once, whoever's; true when it is new to it. */
  const hear = (seat: string, step: OpStep) => {
    const one = heard.get(seat)!;
    const key = keyOf(step);
    if (one.keys.has(key)) return false;
    one.keys.add(key);
    one.steps.push(step);
    return true;
  };
  const pass = (from: string, steps: ReadonlyArray<OpStep>) => {
    for (const seat of seats) {
      if (seat === from) continue;
      const times = options.twice() ? 2 : 1;
      for (let one = 0; one < times; one += 1)
        options.later(() => {
          if (!steps.map((step) => hear(seat, step)).some(Boolean)) return;
          see(seat);
          tell(seat);
        }, options.lateMs());
    }
  };
  const mates = new Map<string, DesignMate>();
  for (const seat of new Set(seats)) {
    heard.set(seat, { steps: [], keys: new Set() });
    see(seat);
    mates.set(seat, {
      seat,
      files: () => shown.get(seat)!,
      clock: () => Math.max(0, ...heard.get(seat)!.steps.map(({ clock }) => clock)),
      listen: (ear) => {
        const set = ears.get(seat) ?? new Set();
        set.add(ear);
        ears.set(seat, set);
        return () => set.delete(ear);
      },
      write: async (edits) => {
        // A Mate answers over the network: never in the same task.
        await new Promise<void>((resolve) => options.later(resolve, 40));
        const took: Array<{ seat: string; clock: number }> = [];
        const fresh: Array<OpStep> = [];
        for (const edit of edits)
          for (const step of edit.steps ?? []) {
            if (!step.seat.startsWith(`${seat}.`)) continue;
            const one = { ...step, file: edit.file };
            if (hear(seat, one)) fresh.push(one);
            took.push({ seat: step.seat, clock: step.clock });
          }
        const now = see(seat);
        pass(seat, fresh);
        tell(seat);
        return {
          kind: "written",
          files: edits.flatMap((edit) => now.get(edit.file) ?? []),
          took,
        };
      },
    });
  }
  return mates;
}
