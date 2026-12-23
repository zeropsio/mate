export const DISCONNECTED_COMPOSER_PLACEHOLDER =
  "Ask for changes, send follow-ups, or attach images";

export const DEFAULT_CONNECTED_COMPOSER_PLACEHOLDER =
  "Ask anything, @tag files/folders, $use skills, or / for commands";

const ZEROPS_CONNECTED_COMPOSER_PLACEHOLDER = "Describe what you want to build or change…";

/** A Chief builds nothing: its conversation is for asks across the organization. */
const CHIEF_COMPOSER_PLACEHOLDER = "Ask about anything across your projects…";

/** A task's conversation steers its task: what the person says goes to the task's Mate. */
function taskComposerPlaceholder(mate: string | null): string {
  return `Tell ${mate ?? "this Mate"} something about this task…`;
}

/** Aimed at a Draft (its card's Ask ‹Mate› to change it), the next message says what should change in it. */
function draftComposerPlaceholder(mate: string | null): string {
  return `What should ${mate ?? "this Mate"} change?`;
}

/**
 * What the composer says while it waits, before and after its link is made. A Mate's
 * conversation says one thing — the stand-in's words, before its link is made and after — where it
 * said upstream's "Ask for changes…" until it connected and the plain task words only once the
 * project was read (pass 30). Before the directory says who lives there it says nothing: no
 * upstream words to flip from, nothing guessed.
 */
export function resolveComposerPlaceholders(input: {
  /** Who lives where this conversation runs, as the directory has read it. */
  readonly whoLivesHere: "mate" | "nobody" | "unknown";
  readonly zeropsAvailable: boolean;
  /** The Mate living here is the person's Chief (`chief.ts`). */
  readonly chief?: boolean;
  /** The conversation works a task (`conversationTask`), for the Mate named, when known. */
  readonly task?: { readonly mate: string | null };
  /** The composer is aimed at a Draft (`ComposerAim`), of the Mate named, when known. */
  readonly aimed?: { readonly mate: string | null };
  /** The Mate living here, by name, when known. */
  readonly mate?: string | null;
}): { readonly connected: string; readonly idle: string; readonly draw: string } {
  // A new design waits above the words with nothing drawn yet: the words say what to draw.
  const draw = `Tell ${input.mate ?? "this Mate"} what to draw`;
  const said = resolveWaitingWords(input);
  return { ...said, draw };
}

function resolveWaitingWords(input: {
  readonly whoLivesHere: "mate" | "nobody" | "unknown";
  readonly zeropsAvailable: boolean;
  readonly chief?: boolean;
  readonly task?: { readonly mate: string | null };
  readonly aimed?: { readonly mate: string | null };
}): { readonly connected: string; readonly idle: string } {
  if (input.whoLivesHere === "mate" && input.aimed !== undefined) {
    const said = draftComposerPlaceholder(input.aimed.mate);
    return { connected: said, idle: said };
  }
  if (input.whoLivesHere === "mate" && input.task !== undefined) {
    const said = taskComposerPlaceholder(input.task.mate);
    return { connected: said, idle: said };
  }
  if (input.whoLivesHere === "mate" && input.chief === true)
    return { connected: CHIEF_COMPOSER_PLACEHOLDER, idle: CHIEF_COMPOSER_PLACEHOLDER };
  if (input.whoLivesHere === "mate" || input.zeropsAvailable) {
    return {
      connected: ZEROPS_CONNECTED_COMPOSER_PLACEHOLDER,
      idle: ZEROPS_CONNECTED_COMPOSER_PLACEHOLDER,
    };
  }
  if (input.whoLivesHere === "unknown") return { connected: "", idle: "" };
  return {
    connected: DEFAULT_CONNECTED_COMPOSER_PLACEHOLDER,
    idle: DISCONNECTED_COMPOSER_PLACEHOLDER,
  };
}
