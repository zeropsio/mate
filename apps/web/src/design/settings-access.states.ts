export default {
  title: "Project Access",
  area: "Settings",
  states: [
    { id: "owner", label: "People and grants as an owner", shows: "ready" },
    { id: "developer", label: "People and grants as a developer", shows: "ready" },
    { id: "harbor-requests", label: "Open requests and a long grant list", shows: "ready" },
    { id: "reading", label: "Access facts are arriving", shows: "reading" },
    { id: "partial", label: "Production grants are withheld", shows: "ready" },
    { id: "unreadable", label: "The member list is withheld", shows: "unreadable" },
    { id: "empty", label: "Nobody reaches this project by grant", shows: "ready" },
    { id: "recovery", label: "HQ is waiting on an access change", shows: "ready" },
    { id: "repository-access", label: "Git Stage repository access", shows: "ready" },
  ],
} as const;
