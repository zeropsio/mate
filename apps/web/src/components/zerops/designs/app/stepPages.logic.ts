/**
 * Where a working card shows the pages its run draws: with the step that drew them, small, and
 * each page once. A page is the files' own state, never a record of one write, so of the steps
 * that wrote it one alone holds its picture: the newest that stands in the log, and until one
 * does, the one writing it now. It changes hands only as a step lands in the log, with the log's
 * own move, and a write that folds into the line above it moves nothing.
 */

/** A step of a run's work, as far as its pages go: whether it runs, and its calls with their files. */
export interface DrawingStep {
  readonly state: string;
  readonly entries: ReadonlyArray<{
    readonly id: string;
    readonly changedFiles?: ReadonlyArray<string> | undefined;
  }>;
}

/** A page of one of the Mate's designs in a path a call wrote, from its design's folder on. */
const PAGE_IN = /(?:^|\/)(design\/[^/]+\/(?!parts\/)[^/]+\.html?)$/u;

export interface StepPages {
  /**
   * The pages a call holds the picture of, by the call's entry: the paths as it wrote them. By
   * call, so a line that folds several calls of a step carries what its newest holds.
   */
  readonly holds: ReadonlyMap<string, ReadonlyArray<string>>;
  /** The pages a step writes this moment, by the path their holder wrote them as. */
  readonly writing: ReadonlySet<string>;
}

export const NO_STEP_PAGES: StepPages = { holds: new Map(), writing: new Set() };

export function stepPages(
  /** The steps that stand in the card's log, in its order. */
  landed: ReadonlyArray<DrawingStep>,
  /** Those in its working row: under way, or ended and not landed yet. */
  now: ReadonlyArray<DrawingStep>,
): StepPages {
  // By page: the call that holds it, and the path that call wrote it as.
  const held = new Map<string, { key: string; path: string }>();
  const written = new Set<string>();
  const read = (steps: ReadonlyArray<DrawingStep>, keeps: boolean) => {
    for (const step of steps) {
      for (const entry of step.entries) {
        for (const path of entry.changedFiles ?? []) {
          const page = PAGE_IN.exec(path)?.[1];
          if (page === undefined) continue;
          if (step.state === "running") written.add(page);
          if (!keeps || !held.has(page)) held.set(page, { key: entry.id, path });
        }
      }
    }
  };
  // The working row's first: a step in the log takes the page from it, and the newest of them.
  read(now.toReversed(), true);
  read(landed, false);
  if (held.size === 0) return NO_STEP_PAGES;
  const holds = new Map<string, string[]>();
  const writing = new Set<string>();
  for (const [page, { key, path }] of held) {
    holds.set(key, [...(holds.get(key) ?? []), path]);
    if (written.has(page)) writing.add(path);
  }
  return { holds, writing };
}

/** Whether two readings show the same: a run's steps are built anew on its every event. */
export function sameStepPages(left: StepPages, right: StepPages): boolean {
  if (left.holds.size !== right.holds.size || left.writing.size !== right.writing.size)
    return false;
  for (const [key, paths] of left.holds) {
    const other = right.holds.get(key);
    if (other === undefined || other.length !== paths.length) return false;
    if (paths.some((path, index) => path !== other[index])) return false;
  }
  for (const path of left.writing) if (!right.writing.has(path)) return false;
  return true;
}
