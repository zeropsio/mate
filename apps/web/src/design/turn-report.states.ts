export default {
  title: "Turn result",
  area: "Conversation",
  states: [
    { id: "two-drafts", label: "One turn made two drafts" },
    { id: "ask-to-merge", label: "The result offers to ask the recorded merger" },
    { id: "accepted-by-setting", label: "The result shows your own setting" },
    { id: "merged-automatically", label: "The result shows how a change merged" },
    { id: "merged-live", label: "The result shows a merged change live in Production" },
    { id: "reading-work", label: "The result is reading a change's Work status" },
    { id: "work-without-verdict", label: "The result has no Work state word" },
    { id: "merged-stage", label: "A colleague's merge on Stage names who merged it" },
    {
      id: "merged-live-history",
      label: "A live change names its release, its history unfolded",
    },
    { id: "preview-building", label: "The result shows a Preview being built again" },
    { id: "preview-failed", label: "The result shows why a Preview did not pass" },
    { id: "draft-address", label: "A Draft has a development address" },
    { id: "broken", label: "A run left a failing build and a service it couldn't create" },
    { id: "standup-stopped", label: "A new Mate's setup stopped before it touched anything" },
    { id: "standup-setup-change", label: "A new Mate's setup waits on the project's setup change" },
  ],
} as const;
