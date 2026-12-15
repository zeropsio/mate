/**
 * Effort options across agents. A new conversation starts on its model's own
 * default effort, as the model manifest and the driver mark it (`isDefault`):
 * Opus on High, the others on theirs. D10 (2026-10-05, Extra High on every new
 * conversation) is dropped: the owner, 2026-12-15, wants a new conversation on
 * Opus, High and 1M; a forced Extra High on every model was wrong.
 */
import type { ModelSelection, OrchestrationThreadShell } from "@t3tools/contracts";

/**
 * The model option each agent's effort is: Claude's `effort`, Codex's and
 * Grok's `reasoningEffort`, Cursor's `reasoning`, OpenCode's `variant`.
 */
const EFFORT_OPTION_IDS: ReadonlySet<string> = new Set([
  "effort",
  "reasoningEffort",
  "reasoning",
  "variant",
]);

/**
 * A thread that never ran a turn: its conversation is still new. A crewmate's
 * thread never is one — crewmates keep their own rule — and a thread not yet
 * read is not judged.
 */
export function isUnstartedThread(
  thread: Pick<OrchestrationThreadShell, "latestTurn" | "crew"> | null | undefined,
): boolean {
  return thread != null && thread.latestTurn === null && thread.crew === undefined;
}

/**
 * The last-used selection a new draft inherits, without its effort: touching
 * any trait remembers every option's value, the default effort included, so a
 * remembered effort is nobody's pick for the next conversation. The model and
 * the other traits carry over; the effort is the model's own default.
 */
export function selectionWithoutEffort<Selection extends ModelSelection>(
  selection: Selection,
): Selection {
  if (!selection.options?.some((option) => EFFORT_OPTION_IDS.has(option.id))) return selection;
  const { options, ...rest } = selection;
  const kept = options.filter((option) => !EFFORT_OPTION_IDS.has(option.id));
  return (kept.length > 0 ? { ...rest, options: kept } : rest) as Selection;
}
