/** A piece of work's card in its Mate's conversation, from a chat request to an older chapter's row. */
export default {
  title: "Work card",
  area: "Conversation",
  states: [
    { id: "p2-asked", label: "A chat request once its Mate changes code" },
    { id: "p7-taken", label: "A taken task's card in its chapter" },
    { id: "p8-left", label: "Stopped before a Draft: one quiet line" },
    { id: "p46-draft", label: "A crew's work, ready to accept" },
    { id: "p52-draft", label: "A builder's piece, its Draft opened by the Mate (P52)" },
    { id: "p76-folded", label: "Older chapters folded to one row" },
    {
      id: "merged-live",
      label: "Merged and live: one line, Merged #N · Live, above a ready Draft",
    },
    {
      id: "merged-live-again",
      label: "Merged and live again after a roll back: Merged #N · Live again in its version",
    },
    {
      id: "hq-broken-on-main",
      label: "Broken against main: HQ's verdict, its chapter by HQ's link",
    },
    { id: "p79-chat-while-crew", label: "Asked in the chat while a crew builds" },
    { id: "p32-up-next", label: "The Mate builds, a task up next" },
    { id: "not-begun-why", label: "A task its Mate could not begin, with the reason" },
    { id: "not-begun", label: "A task its Mate has and has not begun, no reason known" },
    { id: "waits-for-update", label: "A task that waits for its Mate's update" },
    { id: "own-piece-building", label: "A builder's own piece builds, its check on its part" },
    { id: "own-piece-built", label: "A builder's own piece built: its Mate opens its Draft" },
    { id: "own-piece-failed", label: "A builder's own piece fails its check" },
    { id: "handed-building", label: "A handed piece builds in its builder's conversation" },
    { id: "handed-stopped", label: "A handed piece its crew's run stopped before it was built" },
    {
      id: "handed-waits-mate",
      label: "A handed piece waits for its Mate to give its copy what it lacks",
    },
    { id: "handed-review", label: "A handed piece built, the reader's to accept" },
    { id: "handed-held", label: "A handed piece built, its Accept waits for the Mate's turn" },
    { id: "handed-reviewing", label: "A handed piece built, the crew's reviewer has it" },
    { id: "handed-watcher", label: "A handed piece built, read along: its owner accepts" },
    { id: "handed-added", label: "A handed piece added to the task's work" },
  ],
} as const;
