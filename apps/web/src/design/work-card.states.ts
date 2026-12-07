/** A piece of work's card in its Mate's conversation, from a chat request to an older chapter's row. */
export default {
  title: "Work card",
  area: "Conversation",
  states: [
    { id: "p2-asked", label: "A chat request once its Mate changes code" },
    { id: "p3-draft", label: "Its Draft, ready to accept or drop" },
    { id: "p3-draft-no-drop", label: "Its Draft, ready to accept, Drop not offered" },
    { id: "held-beside-holder", label: "A Draft another Draft holds, beside its holder" },
    { id: "p7-taken", label: "A taken task's card in its chapter" },
    { id: "p8-left", label: "Stopped before a Draft" },
    { id: "p46-draft", label: "A crew's work, ready to accept" },
    {
      id: "crew-beside-own",
      label: "A crew's run and the Mate's own Draft in one chapter: two cards",
    },
    { id: "p52-draft", label: "A builder's piece, its Draft opened by the Mate (P52)" },
    { id: "p74-crew-asks", label: "A crew's piece asks, two tasks up next" },
    { id: "crew-all-in", label: "A crew's every piece in: its lead finishes, Finish behind ···" },
    { id: "p76-folded", label: "Older chapters folded to one row" },
    {
      id: "hq-broken-on-main",
      label: "Broken against main: HQ's verdict, its chapter by HQ's link",
    },
    {
      id: "hq-github-disconnected",
      label: "Checked, GitHub disconnected: the reader reconnects",
    },
    {
      id: "hq-github-disconnected-member",
      label: "Checked, GitHub disconnected: waits for an Owner or Admin",
    },
    { id: "hq-any-merger", label: "Checked, any merger merges" },
    { id: "p79-chat-while-crew", label: "Asked in the chat while a crew builds" },
    { id: "p32-up-next", label: "A crew builds, a task up next" },
    { id: "crew-in-chat", label: "A crew's cards in the chat name their crew" },
  ],
} as const;
