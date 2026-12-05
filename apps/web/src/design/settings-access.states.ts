export default {
  title: "Project Access",
  area: "Settings",
  states: [
    { id: "reader", label: "People, grants and a read access request", shows: "table" },
    {
      id: "reviewing-requests",
      label: "Read access requests HQ lets the viewer answer",
      shows: "table",
    },
    { id: "changing-grants", label: "Project grant and Git Stage access offers", shows: "table" },
    { id: "reading", label: "Grants are arriving", shows: "reading" },
    { id: "partial", label: "Production grants are withheld", shows: "table" },
    { id: "unreadable", label: "The member list is withheld", shows: "unreadable" },
    { id: "empty", label: "No people have access", shows: "table" },
    { id: "recovery", label: "HQ is saving or waiting on access changes", shows: "table" },
  ],
} as const;
