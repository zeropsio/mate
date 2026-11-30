export default {
  id: "sidebar-create",
  title: "New project in the sidebar",
  area: "Menu",
  states: [
    { id: "offered", label: "Can create projects" },
    { id: "cannot-create", label: "Cannot create projects" },
    { id: "reader", label: "Reader" },
  ],
} as const;
