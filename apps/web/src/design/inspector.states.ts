export default {
  title: "Design inspector",
  area: "Design",
  states: [
    { id: "frame", label: "A flex card, its fill and radius set by variables" },
    { id: "none", label: "Nothing selected" },
    { id: "screen", label: "A screen: its name, device, size and theme" },
    { id: "text", label: "A heading in the design's display font" },
    { id: "image", label: "A picture" },
    { id: "instance", label: "A component instance: its props and slots" },
    { id: "several", label: "Two words elements whose values differ" },
    { id: "free", label: "A freely placed, turned badge" },
    { id: "gradient", label: "A gradient, a dashed stroke on two sides and effects" },
    { id: "look-only", label: "A person who may only look" },
  ],
} as const;
