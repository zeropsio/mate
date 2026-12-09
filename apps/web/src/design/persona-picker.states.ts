export default {
  title: "Composer persona",
  area: "Conversation",
  states: [
    { id: "none", label: "No persona" },
    { id: "in-use", label: "Teacher in use" },
    { id: "list", label: "Choosing a persona" },
    { id: "written-kept", label: "Own text kept beside Teacher" },
    { id: "phone", label: "A phone's open composer: the persona mark without Teacher's name" },
    { id: "settings-unread", label: "Reading the Mate's settings" },
    { id: "switching", label: "Switching persona" },
    { id: "held", label: "Mate unavailable" },
    { id: "templates-loading", label: "Reading organization templates" },
    { id: "templates-failed", label: "Organization templates failed" },
    { id: "long-name", label: "Long persona name" },
    { id: "automated", label: "Automated Mate" },
  ],
} as const;
