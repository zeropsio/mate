export default {
  title: "Conversation",
  area: "Conversation",
  states: [
    { id: "watcher", label: "Watching a teammate's conversation" },
    { id: "watcher-shared-name", label: "Watching a teammate with a shared name" },
    { id: "change-refused", label: "A draft opened after a refusal" },
    { id: "change-unresolved", label: "A draft the Mate couldn't prepare for review" },
    { id: "change-limit", label: "A draft refused by the open limit" },
    { id: "asks-settled", label: "What became of the turn's asks, in its answer's card" },
    { id: "asks-open", label: "An ask still open under the answer, the settled ones in its card" },
    { id: "asks-watched", label: "A watcher reading what became of the turn's asks" },
  ],
} as const;
