import { EllipsisIcon, SearchIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { ColorSwatch } from "~/components/ui/color-picker";
import { FieldBar, FieldBarInput, FieldBarPress } from "~/components/ui/field-bar";

import { definePlayground } from "../kitPlayground";

const HOLDS = ["item", "find"] as const;

export default definePlayground({
  section: "field-bar",
  name: "FieldBar",
  imports: 'import { FieldBar, FieldBarInput, FieldBarPress } from "~/components/ui/field-bar";',
  controls: {
    holds: {
      kind: "enum",
      options: HOLDS,
      note: "an item of a list, or the words a list is found by",
    },
    name: { kind: "text", note: "what the item is called" },
  },
  initial: { holds: "item", name: "3 stops" },
  render: ({ holds, name }) => (
    <div className="w-60">
      {holds === "find" ? (
        <FieldBar holds="find">
          <SearchIcon aria-hidden className="size-3.5 shrink-0 text-icon-muted" />
          <FieldBarInput aria-label="Find a layer" placeholder="Find a layer" type="search" />
        </FieldBar>
      ) : (
        <FieldBar>
          <FieldBarPress>
            <ColorSwatch value="linear-gradient(135deg,#cfe3d4,#efe5cf)" />
            <span className="truncate">{name}</span>
          </FieldBarPress>
          <Button aria-label="More" size="icon-xs" variant="ghost">
            <EllipsisIcon />
          </Button>
        </FieldBar>
      )}
    </div>
  ),
  jsx: ({ holds, name }) =>
    holds === "find"
      ? `<FieldBar holds="find"><SearchIcon /><FieldBarInput placeholder="Find a layer" type="search" /></FieldBar>`
      : `<FieldBar><FieldBarPress><ColorSwatch value={fill} /><span className="truncate">${name}</span></FieldBarPress><Button size="icon-xs" variant="ghost"><EllipsisIcon /></Button></FieldBar>`,
  usage: {
    do: [
      "Use it in a dense property panel for a value of several parts: a colour, a variable, an item of a list.",
      "Put the bar's own press (remove, more, detach) inside it at its end, so every row ends on one line.",
    ],
    dont: [
      "Put a part with a ground of its own in it: a ScrubField inside is bare.",
      "Use it for one number or one choice: that is a ScrubField or a flat Select.",
    ],
  },
});
