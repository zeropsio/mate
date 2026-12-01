export default {
  title: "Where my work is",
  area: "Conversation",
  states: [
    { id: "beads-none", label: "Beads: nothing made yet" },
    { id: "beads-draft", label: "Beads: a Draft only" },
    { id: "beads-preview", label: "Beads: on the Preview" },
    { id: "beads-stage", label: "Beads: merged and on stage" },
    { id: "beads-live", label: "Beads: live in production" },
    { id: "beads-no-stage", label: "Beads: no stage environment" },
    { id: "pill-none", label: "Pill: nothing made yet" },
    { id: "pill-draft", label: "Pill: a Draft only" },
    { id: "pill-preview", label: "Pill: on the Preview" },
    { id: "pill-stage", label: "Pill: merged and on stage" },
    { id: "pill-live", label: "Pill: live in production" },
    { id: "pill-no-stage", label: "Pill: no stage environment" },
  ],
} as const;
