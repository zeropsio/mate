export default {
  title: "Project Access",
  area: "Settings",
  states: [
    { id: "mateweb-access", label: "People, a merge limit and grants as an Owner", shows: "ready" },
    { id: "mateweb-developer-access", label: "The same project as a Developer", shows: "ready" },
    { id: "harbor-requests", label: "Asks to read and a long grant list", shows: "ready" },
    { id: "reading", label: "Access facts are arriving", shows: "reading" },
    { id: "partial", label: "Production grants are withheld", shows: "ready" },
    { id: "unreadable", label: "The member list is withheld", shows: "unreadable" },
    { id: "empty", label: "Nobody reaches this project by grant", shows: "ready" },
    { id: "recovery", label: "HQ is waiting on an access change", shows: "ready" },
  ],
} as const;
