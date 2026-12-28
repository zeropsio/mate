/**
 * Expand only where there is more (pass 35, the owner: "we need to take care
 * of not showing expand where there is nothing to expand"). One rule for every
 * control in the run's card that opens: it is drawn only when what it opens
 * shows something not already on screen. A row whose line says all of it is
 * the whole of it — no chevron, and it does not press.
 *
 * One function, a case per control, so one table-driven test holds the card.
 */
import type { WorkLogEntry } from "../../session-logic";
import { stepWriteCalls } from "./fileWrites.logic";
import { webTarget, type WorkStep } from "~/zerops/runSteps/steps";

/** The runtime's `Name: {json}` detail of a call: its arguments, never output to show. */
const CALL_ARGUMENTS = /^[A-Za-z][\w-]*:\s*[{[]/;

/** A block a step opens onto, under its line. */
export interface StepOutput {
  readonly key: string;
  readonly label: string | null;
  /** The files its line names, where they are: drawn as files, never as text. */
  readonly files?: ReadonlyArray<string>;
  /** Its text; of one its server holds more of (`lines`), the first line. */
  readonly text: string;
  /** The call that printed it. */
  readonly callId?: string | undefined;
  /** How many lines it printed, where its server holds them (`threads.callOutput`). */
  readonly lines?: number | undefined;
}

/**
 * What a step holds besides what its line says: what it printed or returned,
 * where the files its line names are, what a search or a read of the web was
 * asked past what its line names.
 * Nothing for a call whose line is the whole of it — a search for a pattern
 * alone, a Zerops tool, whose answer is the Mate's to read — and never the
 * text of a file a read handed back.
 */
export function stepOutput(step: WorkStep): ReadonlyArray<StepOutput> {
  // A command sent to the background returned only that it went there: what
  // it holds is what the job reported, once it did.
  if (step.background !== undefined) {
    const report = step.background.report;
    return report === null ? [] : [{ key: "job", label: null, text: report }];
  }
  const blocks: StepOutput[] = [];
  // Its line names a file, or two and a count: where each is, and the rest of them. What a write
  // wrote says its own path.
  if (NAMES_FILES.has(step.kind) && !wrote(step)) {
    const files = [...new Set(step.entries.flatMap(namedFiles))];
    if (files.length > 1 || files.some((file) => /[\\/]/u.test(file)))
      blocks.push({ key: "files", label: null, files, text: "" });
  }
  step.entries.forEach((entry, index) => {
    const command = (entry.rawCommand ?? entry.command)?.trim();
    const asked = askedPastTheLine(entry, step.kind);
    if (asked.length > 0) {
      blocks.push({ key: `${index}:asked`, label: "Asked", text: asked.join("\n") });
    }
    if (step.kind === "read" || answersTheMate(entry)) return;
    const detail = entry.detail?.trim() ?? "";
    const text =
      detail === command ||
      CALL_ARGUMENTS.test(detail) ||
      namedByTheCall(entry, detail) ||
      (step.kind === "look" && step.images.includes(detail))
        ? ""
        : detail;
    // Its server keeps what it printed once it returned, never before.
    const lines = step.state === "running" ? undefined : entry.printedLines;
    if (text === "" && lines === undefined) return;
    blocks.push({
      key: outputKey(index),
      label: step.kind === "command" && blocks.length === 0 ? null : "Returned",
      text,
      callId: entry.toolCallId,
      lines,
    });
  });
  return blocks;
}

const outputKey = (index: number) => `${index}:output`;

/** The block a running command prints into, the one its output stands in once it returned. */
export function runningOutput(callId: string): StepOutput {
  return { key: outputKey(0), label: null, text: "", callId };
}

/**
 * A Zerops tool's answer is written for the Mate: guidance, JSON, names of its own. Its line says
 * what it did, and what the person acts on has a card. What a failed check said is anyone's to read.
 */
function answersTheMate({ label }: { readonly label: string }): boolean {
  return label.startsWith("zerops_") && label !== "zerops_check_log";
}

/**
 * A detail that is what the call named — an ACP agent's detail is the file,
 * the pattern or the address its call was given, never what it returned.
 */
function namedByTheCall(entry: WorkLogEntry, detail: string): boolean {
  const named = [...Object.values(entry.callInput ?? {}), ...(entry.changedFiles ?? [])];
  return named.some((value) => value.trim() === detail);
}

/** The steps whose line names the files they were on. */
const NAMES_FILES: ReadonlySet<string> = new Set(["read", "edit", "look"]);

/** Whether it wrote something its row shows. */
const wrote = (step: StepOpener["step"]) => stepWriteCalls(step).length > 0;

function namedFiles(entry: WorkLogEntry): string[] {
  return [
    ...new Set([
      ...(entry.changedFiles ?? []),
      ...(entry.callInput?.filePath ? [entry.callInput.filePath] : []),
    ]),
  ];
}

/**
 * What a search or a read of the web was asked that its line does not say:
 * the line names the pattern, the address or the query — the glob and the
 * folder it searched in are more.
 */
function askedPastTheLine(entry: WorkLogEntry, kind: WorkStep["kind"]): string[] {
  if (kind !== "search" && kind !== "web") return [];
  const input = entry.callInput;
  // The line names a page by its host and path: an address that says more is
  // asked. A trailing slash says nothing more.
  const url = input?.url;
  const bare = (text: string) => text.replace(/^https?:\/\//u, "").replace(/\/$/u, "");
  const address =
    url !== undefined && bare(url) !== bare(webTarget(url)) ? `address  ${url}` : null;
  return [
    address,
    input?.glob && input.glob !== input.pattern ? `glob     ${input.glob}` : null,
    input?.path ? `in       ${input.path}` : null,
  ].filter((line): line is string => line !== null);
}

interface StepOpener {
  readonly control: "step";
  readonly step: WorkStep;
  readonly codeCut: boolean;
  /** It runs, and has printed something. */
  readonly prints: boolean;
}

/** A control that opens, by what it would open and what its line already shows. */
export type Opener =
  /** An operation's row or bar: its card's parts, its services' lines, a reason its line cut short. */
  | { readonly control: "operation"; readonly lines: number; readonly reasonCut: boolean }
  /** The Background bar: a row per task, under a bar that names the one running. */
  | { readonly control: "background-bar"; readonly tasks: number }
  /** The to-do list's row: its steps, under a line naming the one in hand. */
  | {
      readonly control: "plan";
      readonly steps: ReadonlyArray<string>;
      readonly current: string | null;
    }
  /** A row of browser checks: each take, its picture, what it read of the page. */
  | {
      readonly control: "checks";
      readonly checks: number;
      /** Takes with a picture, a read of the page or a reason it failed. */
      readonly shown: number;
    }
  /** A step: its code where its line cuts it, what it printed, where its files are, what a write or an edit wrote. */
  | StepOpener
  /** A thought: past its four lines. */
  | { readonly control: "thought"; readonly pastCap: boolean }
  /** "Show work" on a settled run's line: the scroll of what the run shows. */
  | { readonly control: "work"; readonly lines: number };

/** Whether a control opens onto something not already on screen: else it is not drawn. */
export function opensOnto(opener: Opener): boolean {
  switch (opener.control) {
    case "operation":
      return opener.lines > 0 || opener.reasonCut;
    case "background-bar":
      // One task's row says the bar's own title and time again.
      return opener.tasks > 1;
    case "plan":
      return (
        opener.steps.length > 1 || (opener.steps.length === 1 && opener.steps[0] !== opener.current)
      );
    case "checks":
      return opener.checks > 1 || opener.shown > 0;
    case "step":
      return (
        opener.codeCut || opener.prints || stepOutput(opener.step).length > 0 || wrote(opener.step)
      );
    case "thought":
      return opener.pastCap;
    case "work":
      return opener.lines > 0;
  }
}

/**
 * Whether a control's detail stands open: the person opened it, and the
 * control still opens. A bar whose rows dropped to none closes with its
 * chevron, never left open with no way to close it.
 */
export function standsOpen(opened: boolean, stillOpens: boolean): boolean {
  return opened && stillOpens;
}
