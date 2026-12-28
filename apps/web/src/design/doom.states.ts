export default {
  title: "Doom",
  area: "Everywhere",
  states: [
    { id: "loading", label: "A cheat was typed: the game is on its way" },
    { id: "failed", label: "It didn't start" },
  ],
} as const;
