import { AddCard } from "~/components/ui/add-card";

import { definePlayground, jsxElement } from "../kitPlayground";

export default definePlayground({
  section: "add-card",
  name: "Add card",
  imports: 'import { AddCard } from "~/components/ui/add-card";',
  controls: {
    title: { kind: "enum", options: ["Add a Mate", "Add a Stage"], note: "what it adds" },
    wide: { kind: "boolean", note: "spans the grid when it is the only card" },
  },
  initial: { title: "Add a Mate", wide: false },
  render: ({ title, wide }) => (
    <ul className="grid grid-cols-2 gap-2.5">
      <AddCard
        line="Its own workspace and Previews"
        onSelect={() => undefined}
        title={title}
        wide={wide}
      />
    </ul>
  ),
  jsx: ({ title, wide }) =>
    jsxElement("AddCard", {
      title,
      line: "Its own workspace and Previews",
      wide,
      onSelect: "() => …",
    }),
  usage: {
    do: ["End a list of cards with the add its owner offers."],
    dont: ["Draw an add HQ does not offer.", "Add a second, primary add button beside it."],
  },
});
