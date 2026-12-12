export default {
  title: "Crew run dialog",
  area: "Panels",
  states: [
    { id: "start", label: "Start a crew" },
    { id: "own-draft", label: "From a card in its conversation's Draft" },
    { id: "plan-used-up", label: "A crewmate's plan is used up" },
  ],
} as const;
