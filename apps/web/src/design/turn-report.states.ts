export default {
  title: "Turn result",
  area: "Conversation",
  states: [
    { id: "two-drafts", label: "One turn made two drafts" },
    { id: "merged-automatically", label: "The result shows how a change merged" },
    { id: "merged-live", label: "The result shows a merged change live in Production" },
    { id: "preview-building", label: "The result shows a Preview being built again" },
    { id: "preview-failed", label: "The result shows why a Preview did not pass" },
    { id: "parts-running", label: "A run with no change left two dev servers running and a stage" },
    { id: "broken", label: "A run left a failing build and a service it couldn't create" },
    { id: "standup-stopped", label: "A new Mate's setup stopped before it touched anything" },
    { id: "standup-setup-change", label: "A new Mate's setup waits on the project's setup change" },
  ],
} as const;
