export default {
  title: "Voice in a Mate's composer",
  area: "Conversation",
  states: [
    { id: "no-key", label: "No OpenAI key yet: the mic and the face open Mate settings › Voice" },
    { id: "ready", label: "The person's own key: Dictate and Talk" },
    { id: "not-yours", label: "Another person's key: a press says whose it is" },
    { id: "dictating", label: "Dictating: the clock runs, the press stops it" },
    { id: "transcribing", label: "Writing the words into the draft" },
    { id: "dictated", label: "The words in the draft, waiting for Send" },
    { id: "mic-blocked", label: "The browser blocked the microphone" },
    { id: "connecting", label: "Talk pressed: the call connects" },
    { id: "listening", label: "On a call: the face listens" },
    { id: "hearing", label: "On a call: the person speaks" },
    { id: "thinking", label: "On a call: the Mate works on what it heard" },
    { id: "speaking", label: "On a call: the face reads the answer's first part aloud" },
    { id: "ended", label: "The call reached its 30 minutes" },
  ],
} as const;
