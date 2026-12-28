/** The small places whose words must stand on the screen, never only in a tooltip. */
export default {
  title: "Words on the screen",
  area: "Conversation",
  states: [
    { id: "run-code", label: "A command in an answer: Run runs it at once" },
    { id: "provider", label: "A coding agent changed: Reset to default, a model's bin" },
    { id: "same-variables", label: "Two variables of one name: why nothing is saved" },
    { id: "picture", label: "Pictures this browser could not keep for a reload" },
    { id: "lines", label: "Terminal lines that expired" },
    { id: "change-link", label: "A change HQ does not show, and one it gave no answer for" },
    { id: "marks", label: "A terminal's × and a comment's bin, under a finger" },
    { id: "signs", label: "HQ away and a Mate's link lost: the sign says it when pressed" },
    { id: "same-keys", label: "Two shortcuts with the same keys: which command, and who wins" },
    { id: "card-line", label: "A project's card: why finishing its setup was refused" },
    { id: "usage-day", label: "Usage by day: a day pressed says its numbers" },
  ],
} as const;
