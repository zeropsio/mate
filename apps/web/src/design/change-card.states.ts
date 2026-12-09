/**
 * A Mate's change in its conversation through its whole life: the card's finite set of states,
 * each drawn one way (d_d8008640), by its moment's size: whole, one row or a receipt.
 */
export default {
  title: "Change card",
  area: "Conversation",
  states: [
    { id: "talk", label: "1 · Talking and planning: no card" },
    { id: "first-build", label: "2 · First version: the whole card" },
    { id: "how-far", label: "3 · How far: Accept ▾ (open it)" },
    { id: "iterating", label: "4 · Many edits: one quiet row" },
    { id: "working", label: "5 · The Mate makes the next version: Accept waits" },
    { id: "checking", label: "6 · Accepted: it checks on its own" },
    { id: "checked", label: "7 · Checked, waits for you: Merge" },
    { id: "failed", label: "8 · Its check failed" },
    { id: "playing", label: "9 · Going live by itself: the band stays lit" },
    { id: "merged", label: "10 · Merged: Stage and Production offered quietly" },
    { id: "live", label: "11 · Live: one receipt line" },
    { id: "after-live", label: "12 · More work after Live: #3" },
    { id: "in-flight", label: "13 · Several changes in flight" },
  ],
} as const;
