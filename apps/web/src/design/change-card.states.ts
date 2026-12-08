/** A Mate's change under its answer: the change card from Ready to Live, and minimised. */
export default {
  title: "Change card",
  area: "Conversation",
  states: [
    { id: "ready", label: "Ready: Accept, and Merge for who may merge" },
    { id: "ready-no-merge", label: "Ready for who may not merge: Accept only" },
    { id: "ready-long-name", label: "Ready, a long Mate name: Ask to change on its own line" },
    { id: "crew-draft", label: "A crew's Draft: its crew named after the title" },
    { id: "no-site", label: "Its review read, no site to show: no picture" },
    { id: "checking", label: "Accepted: its check runs in the card" },
    { id: "held", label: "Held by another Draft: no press" },
    { id: "checked", label: "Checked: Merge is the one press" },
    { id: "checked-any-merger", label: "Checked for who may not merge: a merger adds it" },
    { id: "github-disconnected", label: "Checked, GitHub disconnected: the reader reconnects" },
    {
      id: "github-disconnected-member",
      label: "Checked, GitHub disconnected: waits for an Owner or Admin",
    },
    { id: "failed", label: "Its check failed: Ask to fix" },
    { id: "merged", label: "Merged: Put it live and a Stage offered on one quiet line" },
    { id: "merged-production", label: "Merged with a Production: Put vX live" },
    {
      id: "merged-releasing",
      label: "Merged, its release under way: the release opens from the card",
    },
    {
      id: "merged-release-failed",
      label: "Merged, its release failed: the line says so, the release opens from the card",
    },
    { id: "live", label: "Live" },
    { id: "minimised", label: "Minimised to one row" },
  ],
} as const;
