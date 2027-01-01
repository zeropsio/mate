export default {
  title: "A Mate's Start or Restart",
  area: "Project",
  states: [
    { id: "offered", label: "Restart can be pressed" },
    { id: "busy", label: "Restart is on its way" },
    { id: "held", label: "Start cannot be pressed now, and why" },
  ],
} as const;
