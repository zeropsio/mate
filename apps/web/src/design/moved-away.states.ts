import type { FlowStates } from "./mount";

export default {
  title: "A project moved away",
  area: "Projects",
  states: [
    {
      id: "places-remover",
      label: "Project page: Production and a Stage moved, reader may remove",
    },
    { id: "places-reader", label: "Project page: Production moved, reader may not remove it" },
    { id: "address-remover", label: "The Mate's address, Owner: moved, Delete Mate" },
    { id: "address-reader", label: "The Mate's address, its owner: moved, no press" },
    { id: "delete", label: "Delete Mate: the Mate moved away" },
    { id: "delete-last", label: "Delete Mate: the application's last project" },
    { id: "setup", label: "Set up Mate in the new organization: what stays in the project" },
  ],
} as const satisfies FlowStates;
