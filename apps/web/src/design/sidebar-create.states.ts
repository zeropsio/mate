export default {
  id: "sidebar-create",
  title: "New project in the sidebar",
  area: "Menu",
  states: [
    { id: "offered", label: "Can create projects" },
    { id: "cannot-create", label: "Cannot create projects" },
    { id: "reader", label: "Reader" },
    { id: "no-mate-offered", label: "No Mate yet, can create projects" },
    { id: "no-mate-cannot-create", label: "No Mate yet, cannot create projects" },
    { id: "no-mate-reader", label: "No Mate yet, reader" },
    { id: "project-doors", label: "Projects with and without Mates" },
  ],
} as const;
