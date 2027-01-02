/** One change along a person's whole way: each step on its card, its folded row, its sheet and its page. */
export default {
  title: "A change's whole way",
  area: "Work",
  states: [
    { id: "making", label: "Its Mate makes it, no Draft yet" },
    { id: "ready", label: "Ready to accept" },
    { id: "checking", label: "Accepted, its check runs" },
    { id: "failed", label: "The check failed, the reader's turn" },
    { id: "fixing", label: "Asked, its Mate is fixing it" },
    { id: "ready-again", label: "Fixed, ready to check again" },
    { id: "checking-again", label: "The second check runs" },
    { id: "mergeable", label: "Checked, ready to merge" },
    { id: "merging", label: "Merging" },
    { id: "merged", label: "Merged" },
    { id: "clash", label: "Clashes with merged code, the reader's turn" },
    { id: "clash-fixing", label: "Its Mate is fixing the clash" },
    { id: "waits-base", label: "Waits for the change it builds on" },
    { id: "waits-merger", label: "Waits for somebody who may merge" },
    { id: "asked-merger", label: "Somebody is asked to merge" },
  ],
} as const;
