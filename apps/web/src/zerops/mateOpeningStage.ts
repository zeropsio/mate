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
