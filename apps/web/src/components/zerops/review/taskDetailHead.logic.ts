import type {
  ProcessPress,
  ProcessStepView,
} from "@t3tools/client-runtime/zerops/work/processSteps";

/**
 * A task's detail head: its way as one column of steps (Draft, Checks, Ready to merge, Merged,
 * Live), where it stands marked by a pill, and the presses the person has now in one row. Read from
 * the sheet's line of stops, its check rows and its steps, which the change's sheet answers.
 */
export type TaskRungState = "done" | "current" | "todo";

export interface TaskRung {
  readonly key: string;
  readonly name: string;
  readonly state: TaskRungState;
}

export type TaskPillTone = "warning" | "info" | "danger" | "success";

export interface TaskPill {
  readonly tone: TaskPillTone;
  readonly words: string;
}

export interface TaskPress {
  readonly press: ProcessPress;
  readonly label: string;
  readonly primary: boolean;
}

export interface TaskDetailHead {
  readonly rungs: ReadonlyArray<TaskRung>;
  readonly pill: TaskPill | undefined;
  /** The presses its row holds, the primary last. */
  readonly presses: ReadonlyArray<TaskPress>;
  /** Accept and merge in one step: the head's ··· holds it, beside the row's Accept. */
  readonly acceptMerge: ProcessPress | undefined;
  /** Opens its site where the sheet opens sites (beside its Mate's conversation). */
  readonly openSite: ProcessPress | undefined;
}

export const TASK_DETAIL_WORDS = {
  rungs: ["Draft", "Checks", "Ready to merge", "Merged", "Live"],
  yours: "Waiting for your review",
  discard: "Discard",
  askForChange: "Ask for change",
  acceptDraft: "Accept Draft",
  mergeTo: "Merge to",
  builtBy: (mate: string) => `Built by ${mate}`,
  open: "Open",
  noPreview: "Preview",
  noPreviewWhy: "Not running right now",
} as const;

type CheckGlyph = "done" | "running" | "failed" | string;

/** Presses the head shows elsewhere: its Preview card opens the site, its Description what changed. */
const ELSEWHERE = new Set<ProcessPress["act"]>(["open-site", "what-changed", "drop"]);

export function taskDetailHead(input: {
  /** The sheet's line of stops: In progress, In review, Merged and Live where it reaches one. */
  readonly line:
    | { readonly stops: ReadonlyArray<string>; readonly at: number; readonly tone: string }
    | undefined;
  readonly checks: ReadonlyArray<{ readonly glyph?: CheckGlyph | undefined }>;
  readonly steps: ReadonlyArray<ProcessStepView>;
  /** It waits on the reader, where no step of its own says so. */
  readonly yours: boolean;
}): TaskDetailHead {
  const { line, checks, steps, yours } = input;
  const reachesLive = line === undefined || line.stops.length > 3;
  const names = TASK_DETAIL_WORDS.rungs.slice(0, reachesLive ? 5 : 4);
  const checked = checks.length > 0 && checks.every((row) => row.glyph === "done");
  // In review stands on Checks until every check passed, then on Ready to merge.
  const at =
    line === undefined || line.at < 0
      ? -1
      : line.at === 0
        ? 0
        : line.at === 1
          ? checked
            ? 2
            : 1
          : line.at + 1;
  const ended = at === names.length - 1 && at >= 3;
  const rungs = names.map((name, index): TaskRung => ({
    key: name,
    name,
    state: index < at || (ended && index === at) ? "done" : index === at ? "current" : "todo",
  }));

  const person = steps.find((step) => step.kind === "person");
  const moving = steps.find(
    (step) =>
      step.kind === "step" &&
      (step.mark === "running" || step.mark === "waiting" || step.mark === "failed"),
  );
  const pill: TaskPill | undefined =
    person?.kind === "person"
      ? person.tone === "failed"
        ? { tone: "danger", words: person.title }
        : { tone: "warning", words: TASK_DETAIL_WORDS.yours }
      : moving?.kind === "step"
        ? {
            tone: moving.mark === "failed" ? "danger" : "info",
            words:
              moving.meter === undefined
                ? moving.act
                : `${moving.act} · ${String(moving.meter.done)} of ${String(moving.meter.total)}`,
          }
        : yours
          ? { tone: line?.tone === "danger" ? "danger" : "warning", words: TASK_DETAIL_WORDS.yours }
          : ended
            ? { tone: "success", words: names[at] ?? "" }
            : undefined;

  const offered = steps.flatMap((step) =>
    step.kind === "link"
      ? [step.press]
      : step.kind === "person"
        ? [...step.presses, ...(step.quiet ?? [])]
        : step.presses,
  );
  const seen = new Set<string>();
  const presses: Array<TaskPress> = [];
  let acceptMerge: ProcessPress | undefined;
  for (const press of offered) {
    if (ELSEWHERE.has(press.act) || seen.has(press.act)) continue;
    seen.add(press.act);
    if (press.act === "accept-merge") {
      acceptMerge = press;
      continue;
    }
    presses.push({
      press,
      label:
        press.act === "accept-draft"
          ? TASK_DETAIL_WORDS.acceptDraft
          : press.act === "ask-to-change"
            ? TASK_DETAIL_WORDS.askForChange
            : press.label,
      primary: press.look === "primary",
    });
  }
  presses.sort((a, b) => Number(a.primary) - Number(b.primary));
  const openSite = offered.find((press) => press.act === "open-site");
  return { rungs, pill, presses, acceptMerge, openSite };
}

/** The first picture its description shows, by address: the Preview card's picture of it. */
export function descriptionPicture(body: string | undefined): string | undefined {
  const match = /!\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/.exec(body ?? "");
  return match?.[1];
}
