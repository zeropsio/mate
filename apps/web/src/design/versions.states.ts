const versions = "Versions of a screen";
const talking = "Talking on the canvas";
const pictures = "Pictures by the Mate";
const libraries = "Libraries";
const code = "Design and code";

export default {
  title: "Design versions and notes",
  area: "Panels",
  states: [
    { id: "ask", group: versions, label: "Home selected: ask for versions" },
    { id: "drawing", group: versions, label: "Three subagents draw a version each" },
    { id: "drawn", group: versions, label: "Three versions under Home, one selected" },
    { id: "several", group: versions, label: "Two versions selected" },
    { id: "notes", group: talking, label: "Notes: one answered by Juno, one done" },
    { id: "picture", group: pictures, label: "An empty box selected, on Codex" },
    {
      id: "picture-claude",
      group: pictures,
      label: "An empty box selected, on Claude, the Mate's Codex signed in",
    },
    {
      id: "picture-none",
      group: pictures,
      label: "On Claude, no agent of the Mate makes pictures",
    },
    { id: "library", group: libraries, label: "Home uses the brand library's badge" },
    { id: "library-gone", group: libraries, label: "Its library is gone" },
    { id: "code", group: code, label: "Components linked to the app's files" },
  ],
} as const;
