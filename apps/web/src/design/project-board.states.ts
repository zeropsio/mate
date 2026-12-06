const taskSourceStates = [
  { id: "sources-admin", label: "Owner with GitHub issues and a schedule", shows: "read" },
  { id: "sources-reader", label: "Task sources without edit access", shows: "read" },
  { id: "sources-none-admin", label: "Owner choosing the first task source", shows: "read" },
] as const;

export default {
  title: "Project Board",
  area: "Projects",
  states: [
    { id: "O-author", label: "Author's draft and accepted change", shows: "read" },
    { id: "O-colleague", label: "Colleague's accepted change", shows: "read" },
    { id: "O-mateweb", label: "Change author", shows: "read" },
    { id: "O-mateweb-bex", label: "Conflict author", shows: "read" },
    { id: "O-mateweb-other", label: "Colleague of the change author", shows: "read" },
    { id: "O-merger", label: "Requested merger", shows: "read" },
    { id: "O-automated", label: "Automated Mate's change", shows: "read" },
    { id: "O-stuck", label: "Stuck change", shows: "read" },
    { id: "O-empty", label: "No open changes", shows: "read" },
    { id: "O-legend", label: "Open changes and a draft in progress", shows: "read" },
    { id: "O-stage", label: "Merged changes going on Stage, on Stage and failed", shows: "read" },
    { id: "O-preview-builds", label: "Accept and rebuild on the Preview", shows: "read" },
    { id: "tea-asked", label: "Asked to merge", shows: "read" },
    { id: "tea-reading", label: "HQ is reading changes", shows: "reading" },
    { id: "changes-unread", label: "HQ's changes are still unread", shows: "unread" },
    { id: "changes-refused", label: "HQ refused a changes refresh", shows: "read" },
    ...taskSourceStates,
  ],
} as const;
