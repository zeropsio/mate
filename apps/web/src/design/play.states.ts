const playing = "Playing the design";

export default {
  title: "Design player",
  area: "Panels",
  states: [
    { id: "home", group: playing, label: "A prototype on its first screen" },
    { id: "open", group: playing, label: "A menu opened over it" },
    { id: "phone", group: playing, label: "A phone screen" },
    { id: "present", group: playing, label: "Presenting the slides" },
    { id: "presenter", group: playing, label: "The presenter's view" },
    { id: "slides", group: playing, label: "The slides put in order" },
  ],
} as const;
