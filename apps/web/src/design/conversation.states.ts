export default {
  title: "Conversation",
  area: "Conversation",
  states: [
    { id: "watcher", label: "Watching a teammate's conversation" },
    { id: "watcher-shared-name", label: "Watching a teammate with a shared name" },
    { id: "change-refused", label: "A draft opened after failed attempts in its work log" },
    { id: "change-unresolved", label: "A draft the Mate couldn't prepare for review" },
    { id: "change-limit", label: "A draft refused by the open limit" },
    { id: "asks-settled", label: "The turn's asks answered, each its card under the answer" },
    { id: "asks-open", label: "An ask still open under the answer beside answered ones" },
    { id: "asks-watched", label: "A watcher reading what became of the turn's asks" },
    { id: "answer-pictures", label: "A Mate's answer with two screenshots, side by side" },
    { id: "reveal-far", label: "Needs you goes to a Draft ending a tall turn far up" },
    { id: "reveal-near", label: "Needs you goes to a Draft ending a tall turn near the end" },
  ],
} as const;
