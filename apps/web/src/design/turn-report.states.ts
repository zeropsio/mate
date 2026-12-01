export default {
  title: "Turn result",
  area: "Conversation",
  states: [
    { id: "two-drafts", label: "One turn made two drafts" },
    { id: "draft-address", label: "A Draft has a development address" },
    { id: "broken", label: "A run left a failing build and a service it couldn't create" },
    { id: "standup-stopped", label: "A new Mate's setup stopped before it touched anything" },
    { id: "standup-setup-change", label: "A new Mate's setup waits on the project's setup change" },
  ],
} as const;
