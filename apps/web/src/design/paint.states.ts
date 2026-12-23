const painting = "Painting a design";

export default {
  title: "Design paint",
  area: "Panels",
  states: [
    { id: "hero", group: painting, label: "A shader hero selected" },
    { id: "layers", group: painting, label: "Several fills and glass" },
    { id: "picture", group: painting, label: "A picture under a gradient" },
    { id: "photo", group: painting, label: "A picture element: crop it, turn it into shapes" },
    { id: "chart", group: painting, label: "A chart a script draws" },
    { id: "forty", group: painting, label: "Forty screens with shaders" },
  ],
} as const;
