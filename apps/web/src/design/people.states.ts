export default {
  id: "people",
  title: "People",
  area: "Project",
  states: [
    { id: "default", label: "Owner’s access table", shows: "table" },
    { id: "many", label: "Many Mates", shows: "table" },
    { id: "focus", label: "Stage focused", shows: "table" },
    { id: "pick", label: "People to add", shows: "table" },
    { id: "admin", label: "Admin’s access table", shows: "table" },
    { id: "read-only", label: "Read-only access table", shows: "table" },
    { id: "reading", label: "Reading access", shows: "reading" },
    { id: "refused", label: "Member list refused", shows: "unreadable" },
    { id: "failed", label: "Member list failed", shows: "unreadable" },
    { id: "unavailable-place", label: "Production access unknown", shows: "table" },
    { id: "empty", label: "Nobody has access", shows: "table" },
    { id: "adding", label: "Adding access", shows: "table" },
  ],
} as const;
