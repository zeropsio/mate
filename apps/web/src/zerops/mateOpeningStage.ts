import type { WebMateVoice } from "./mateNoticeVoice";

type Spoken = Exclude<WebMateVoice, { readonly surface: "none" }>;

/** Whether the link verdict has a state line for the Mate's conversation composition. */
export function stageSpeaks(voice: Spoken): boolean {
  // A diagnostic-only line does not supply the composition's headline.
  return voice.text !== null && !voice.processes;
}

/**
 * Whether the stage only opens the conversation: nothing to say but that it is on its way. A
 * stage with words of its own (a Mate down or restarting, a conversation gone, a wait past its
 * bound) is no opening: no conversation is coming yet, so it holds none of its frame.
 */
export function stageOpens(voice: Spoken): boolean {
  return (
    voice.opening === true ||
    (voice.text === null &&
      !voice.processes &&
      voice.actions.length === 0 &&
      voice.restarting !== true)
  );
}

/**
 * Whether the Mate behind this voice is away, so its designs are read as the project saved them. An
 * opening is not, unless HQ refused it: the Mate itself answers in a moment, and what HQ was asked
 * meanwhile would be let go unseen.
 */
export function mateAwayBy(voice: WebMateVoice): boolean {
  if (voice.surface === "none") return false;
  if (voice.surface !== "stage") return voice.text !== null;
  return !stageOpens(voice) || voice.refusal !== undefined;
}
