import type { FlowStates } from "./mount";

export default {
  title: "A project moved away",
  area: "Projects",
  states: [
    { id: "project-owner-today", label: "Project page, Owner, today: the Mate's card is gone" },
    { id: "project-owner", label: "Project page, Owner: Production and a Mate moved away" },
    { id: "project-member-today", label: "Project page, member, today: asks for read access" },
    { id: "project-member", label: "Project page, member who reaches no place: Production moved" },
    { id: "address-today", label: "The Mate's address, Owner, today: offers a hand-over" },
    {
      id: "address-mate-owner-today",
      label: "The Mate's address, its owner, today: waits for a key",
    },
    { id: "address-owner", label: "The Mate's address, Owner: moved, Delete Mate" },
    { id: "address-mate-owner", label: "The Mate's address, its owner: moved, no press" },
    { id: "delete-today", label: "Delete Mate, today's words" },
    { id: "delete", label: "Delete Mate: the Mate moved away" },
    { id: "setup-today", label: "Set up Mate in the new organization, today" },
    { id: "setup", label: "Set up Mate in the new organization: what stays in the project" },
  ],
} as const satisfies FlowStates;
