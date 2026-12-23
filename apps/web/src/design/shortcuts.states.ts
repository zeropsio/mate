export default {
  title: "Shortcuts",
  area: "Settings",
  states: [
    { id: "hosted", label: "The hosted app: every shortcut, none changed here" },
    { id: "editable", label: "Shortcuts a person changes, on a Mac" },
    { id: "clash", label: "A key the person chose clashes with another" },
    { id: "refused", label: "A save was refused" },
    { id: "adding", label: "A new shortcut" },
    { id: "script", label: "A project's script under Other" },
    { id: "found", label: "Find narrows them" },
    { id: "nothing-found", label: "Find matches nothing" },
    { id: "desktop", label: "The desktop app, where the browser keeps nothing" },
  ],
} as const;
