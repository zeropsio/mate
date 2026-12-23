const pages = "Pages on the canvas";
const build = "Build this, and compare";

export default {
  title: "Designs beside the app",
  area: "Conversation",
  states: [
    { id: "page", group: pages, label: "Home of Juno's dev copy beside the screens" },
    { id: "asleep", group: pages, label: "Its Draft's copy asleep: Wake it" },
    { id: "not-running", group: pages, label: "A service nothing serves for this conversation" },
    { id: "web", group: pages, label: "A page of another site, by its address" },
    {
      id: "web-picture",
      group: pages,
      label: "Its picture by the Mate's browser, to pick an element on",
    },
    { id: "paired", group: build, label: "The page built from Home, under it" },
    { id: "compare-side", group: build, label: "Home and its page side by side" },
    { id: "compare-slider", group: build, label: "Laid over, a slider between them" },
    { id: "compare-difference", group: build, label: "Their difference" },
  ],
} as const;
