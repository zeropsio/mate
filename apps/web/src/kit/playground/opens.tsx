import { DoorButton } from "~/components/ui/opens";

import { definePlayground, jsxElement } from "../kitPlayground";

export default definePlayground({
  section: "opens",
  name: "Folds and doors",
  imports:
    'import { DoorButton, FoldButton, InlineDoor, InlineFold } from "~/components/ui/opens";',
  controls: {
    to: { kind: "enum", options: ["page", "away", "pop", "back"], note: "where it leads" },
  },
  initial: { to: "page" },
  render: ({ to }) => <DoorButton to={to}>Open repository</DoorButton>,
  jsx: ({ to }) => jsxElement("DoorButton", { to }, "Open repository"),
  usage: {
    do: ["Fold more of the same screen with FoldButton.", "Lead elsewhere with DoorButton."],
    dont: ["Put an act in either: a sign promises that something opens."],
  },
});
