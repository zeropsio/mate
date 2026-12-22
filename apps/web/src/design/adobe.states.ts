const design = "A design for the app";
const generate = "A picture from words";
const edit = "Pictures to edit";
const panel = "The Express tab";
const link = "A design the agent made";

export default {
  title: "Adobe Express",
  area: "Conversation",
  states: [
    { id: "design-waiting", group: design, label: "Juno asks for the link preview" },
    { id: "design-working", group: design, label: "Its design open in Express" },
    { id: "design-sent", group: design, label: "The design sent, and what Juno did with it" },
    { id: "design-passed", group: design, label: "Passed: the person wrote about something else" },
    { id: "design-no-express", group: design, label: "Adobe Express off: an upload instead" },
    { id: "generate-waiting", group: generate, label: "Juno asks for a hero picture" },
    { id: "generate-sent", group: generate, label: "The picture sent" },
    { id: "edit-waiting", group: edit, label: "Three product photos to cut out" },
    { id: "edit-partway", group: edit, label: "One of three sent" },
    { id: "edit-sent", group: edit, label: "All three sent" },
    { id: "panel-start", group: panel, label: "Nothing made yet" },
    { id: "panel-history", group: panel, label: "What this conversation made" },
    { id: "design-link", group: link, label: "A design linked in Juno's answer" },
  ],
} as const;
