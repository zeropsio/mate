import { FoldButton } from "~/components/ui/opens";

import { definePlayground, jsxElement } from "../kitPlayground";

export default definePlayground({
  section: "opens",
  name: "Folds",
  imports: 'import { FoldButton, InlineFold, OpensSign } from "~/components/ui/opens";',
  controls: {
    open: { kind: "boolean", note: "turns the ⌄ over" },
  },
  initial: { open: false },
  render: ({ open }) => <FoldButton open={open}>More settings</FoldButton>,
  jsx: ({ open }) => jsxElement("FoldButton", { open }, "More settings"),
  usage: {
    do: ["Fold more of the same screen with FoldButton.", "End a row that opens in OpensSign."],
    dont: ["Put an act in a fold: its sign promises more of the same screen."],
  },
});
