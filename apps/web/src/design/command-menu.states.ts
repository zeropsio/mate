/** The composer's `/` menu while a folder's own commands and skills are not in, as the Mate states it. */
export default {
  title: "Command menu before a folder's commands",
  area: "Conversation",
  states: [
    { id: "loading-empty", label: "No snapshot of the folder yet, nothing matches" },
    { id: "loading-full", label: "No snapshot of the folder yet, the machine's commands listed" },
    { id: "pending-empty", label: "The folder marked pending, nothing matches" },
    { id: "pending-full", label: "The folder marked pending, the machine's commands listed" },
    { id: "paths", label: "Files of one name in folders that differ only at their end" },
  ],
} as const;
