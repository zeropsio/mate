/**
 * Where a working card shows the pages its run draws: with the step that drew them, small, and
 * each page once. A page is the files' own state, never a record of one write, so of the steps
 * that wrote it one alone holds its picture: the newest that stands in the log. The working row
 * holds none: what the Mate does now is its line, and a page shows as its write lands, by the
 * log's own move; a write that folds into the line above it moves nothing.
 */
import { isDrawnFile } from "./drawnFiles.logic";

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
  /**
   * The turn has ended and its log folds away: its sheets keep their room and let their pictures
   * go, which the reply's large pages take over as they stand (`keptFrames`).
   */
  readonly over: boolean;
}

export const NO_STEP_PAGES: StepPages = { holds: new Map(), writing: new Set(), over: false };

export function stepPages(
  /** The steps that stand in the card's log, in its order. */
  landed: ReadonlyArray<DrawingStep>,
  /** Those in its working row: under way, or ended and not landed yet. */
  now: ReadonlyArray<DrawingStep>,
): StepPages {
  // By page: the call that holds it, and the path that call wrote it as.
  const held = new Map<string, { key: string; path: string }>();
  const written = new Set<string>();
  const pagesOf = (step: DrawingStep) =>
    step.entries.flatMap((entry) =>
      (entry.changedFiles ?? []).flatMap((path) => {
        const page = PAGE_IN.exec(path)?.[1];
        return page === undefined ? [] : [{ page, path, key: entry.id }];
      }),
    );
  for (const step of landed)
    for (const { page, path, key } of pagesOf(step)) held.set(page, { key, path });
  for (const step of now)
    if (step.state === "running") for (const { page } of pagesOf(step)) written.add(page);
  if (held.size === 0) return NO_STEP_PAGES;
  const holds = new Map<string, string[]>();
  const writing = new Set<string>();
  for (const [page, { key, path }] of held) {
    holds.set(key, [...(holds.get(key) ?? []), path]);
    if (written.has(page)) writing.add(path);
  }
  return { holds, writing, over: false };
}

/** Whether two readings show the same: a run's steps are built anew on its every event. */
export function sameStepPages(left: StepPages, right: StepPages): boolean {
  if (left.over !== right.over) return false;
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

/** A file the server saw a run draw (`EngineRunCard.drew`), as far as a line of the log goes. */
export interface DrawnLine {
  readonly design: string;
  readonly file: string;
  readonly how?: "added" | "changed" | "removed" | undefined;
}

/** A drawn file's line in a card's log, by its key there. */
export const drawnLineKey = (drawn: DrawnLine): string => `drew:${drawn.design}/${drawn.file}`;

/** The path a drawn file's line shows it by: from its design's folder on, as a call would write it. */
export const drawnLinePath = (drawn: DrawnLine): string => `design/${drawn.design}/${drawn.file}`;

/**
 * The files the server saw drawn that no call of the run names: a shell's write, a subagent's.
 * Each is a line of the card's log, since no step's line says it; a picture or a font brought is
 * nothing drawn (`isDrawnFile`), and no line.
 */
export function drawnUnnamed<Drawn extends DrawnLine>(
  drew: ReadonlyArray<Drawn>,
  steps: ReadonlyArray<DrawingStep>,
): ReadonlyArray<Drawn> {
  if (drew.length === 0) return drew;
  const named = new Set<string>();
  for (const step of steps)
    for (const entry of step.entries)
      for (const path of entry.changedFiles ?? []) {
        const at = path.lastIndexOf("design/");
        if (at === 0 || (at > 0 && path[at - 1] === "/")) named.add(path.slice(at));
      }
  return drew.filter((drawn) => isDrawnFile(drawn.file) && !named.has(drawnLinePath(drawn)));
}

/**
 * Where each drawn file's line stands among a log's lines: after the line that stood last when
 * this window learned of the file (`after`: its key there, null before every line). `owner` says
 * for each of the log's items the line that shows it. The run's record holds no place for a file
 * no call names, so a log opened later has them where it stood then: at its end.
 */
export function placeDrawnLines<Line extends { readonly key: string }>(
  lines: ReadonlyArray<Line>,
  owner: ReadonlyMap<string, string>,
  drawn: ReadonlyArray<{ readonly line: Line; readonly after: string | null }>,
): ReadonlyArray<Line> {
  if (drawn.length === 0) return lines;
  const at = new Map(lines.map((line, index) => [line.key, index] as const));
  // After which of the lines each stands: -1 before all, the last where its line has left the log.
  const slots = drawn.map(({ line, after }) => {
    const index = after === null ? -1 : at.get(owner.get(after) ?? after);
    return { line, index: index ?? lines.length - 1 };
  });
  const placed: Line[] = slots.filter((slot) => slot.index === -1).map((slot) => slot.line);
  lines.forEach((line, index) => {
    placed.push(line);
    for (const slot of slots) if (slot.index === index) placed.push(slot.line);
  });
  return placed;
}
