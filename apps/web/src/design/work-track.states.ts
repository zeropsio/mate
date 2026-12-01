export default {
  title: "Where my work is",
  area: "Conversation",
  states: [
    { id: "nothing", label: "Nothing made yet" },
    { id: "draft", label: "One Draft" },
    { id: "preview", label: "One on the Preview" },
    { id: "first-preview", label: "First version built on the Preview" },
    { id: "preview-failed", label: "Preview did not pass" },
    { id: "quiet-with-history", label: "Open work after a release" },
    { id: "five", label: "Five changes across the stops" },
    { id: "three-drafts", label: "Three Drafts and nothing else" },
    { id: "many", label: "Five Drafts, three on the Preview, a release waiting" },
    { id: "release", label: "A release waiting" },
    { id: "live", label: "Live, nothing open" },
    { id: "no-stage", label: "No stage environment" },
    { id: "unread", label: "Places not read yet" },
  ],
} as const;
