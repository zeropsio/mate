import type { ComponentProps } from "react";

import { Button } from "~/components/ui/button";
import {
  Popover,
  PopoverClose,
  PopoverPopup,
  PopoverTitle,
  PopoverTrigger,
} from "~/components/ui/popover";

import { definePlayground, jsxElement } from "../kitPlayground";
import { variantsOf } from "../specimenLabel";

type PopoverProps = ComponentProps<typeof PopoverPopup>;
type PopoverVariant = NonNullable<PopoverProps["variant"]>;
type PopoverWidth = NonNullable<PopoverProps["width"]>;
type PopoverPadding = NonNullable<PopoverProps["padding"]>;

const VARIANTS = variantsOf<PopoverVariant>({ default: true, tooltip: true, over: true });
const WIDTHS = variantsOf<PopoverWidth>({
  auto: true,
  sm: true,
  md: true,
  lg: true,
  xl: true,
  rows: true,
  anchor: true,
});
const PADDINGS = variantsOf<PopoverPadding>({ default: true, compact: true, none: true });
const SIDES = ["bottom", "top", "right", "left"] as const;
const ALIGNS = ["start", "center", "end"] as const;

const LINE = "Saved to the project's vault.";
const PROSE = "Everyone on the team sees the preview; the public does not.";

export default definePlayground({
  section: "popover",
  name: "Popover",
  imports:
    'import { Popover, PopoverClose, PopoverPopup, PopoverTitle, PopoverTrigger } from "~/components/ui/popover";',
  controls: {
    variant: {
      kind: "enum",
      options: VARIANTS,
      note: "tooltip: one line that answers a press. over: what a capsule opens into, over it. Neither takes a width or padding",
    },
    width: {
      kind: "enum",
      options: WIDTHS,
      note: "fixed for prose and forms, rows for a list of names; capped to the screen",
    },
    padding: {
      kind: "enum",
      options: PADDINGS,
      note: "compact for a list, none for content with its own edge",
    },
    side: { kind: "enum", options: SIDES },
    align: { kind: "enum", options: ALIGNS },
    steady: {
      kind: "boolean",
      note: "what it holds changes height while it is open: the edge on its trigger stays",
    },
  },
  initial: {
    variant: "default",
    width: "md",
    padding: "default",
    side: "bottom",
    align: "center",
    steady: false,
  },
  render: ({ variant, width, padding, side, align, steady }) => (
    <Popover>
      <PopoverTrigger render={<Button variant="secondary" />}>Who can open it</PopoverTrigger>
      {variant === "tooltip" ? (
        <PopoverPopup align={align} side={side} variant="tooltip">
          {LINE}
        </PopoverPopup>
      ) : variant === "over" ? (
        <PopoverPopup variant="over">
          <div className="p-6 text-body">{PROSE}</div>
        </PopoverPopup>
      ) : (
        <PopoverPopup align={align} padding={padding} side={side} steady={steady} width={width}>
          <div className="flex flex-col gap-2">
            <PopoverTitle>Who can open it</PopoverTitle>
            <p className="m-0 text-body">{PROSE}</p>
            <div className="flex justify-end">
              <PopoverClose render={<Button size="sm" variant="secondary" />}>Done</PopoverClose>
            </div>
          </div>
        </PopoverPopup>
      )}
    </Popover>
  ),
  jsx: ({ variant, width, padding, side, align, steady }) =>
    jsxElement(
      "Popover",
      {},
      [
        '<PopoverTrigger render={<Button variant="secondary" />}>Who can open it</PopoverTrigger>',
        jsxElement(
          "PopoverPopup",
          variant === "over"
            ? { variant }
            : variant === "tooltip"
              ? { variant, side, align }
              : { width, padding, side, align, steady: steady ? true : undefined },
          variant === "tooltip"
            ? LINE
            : variant === "over"
              ? PROSE
              : [
                  "<PopoverTitle>Who can open it</PopoverTitle>",
                  `<p>${PROSE}</p>`,
                  '<PopoverClose render={<Button size="sm" variant="secondary" />}>Done</PopoverClose>',
                ].join("\n"),
          {
            width: "auto",
            padding: "default",
            side: "bottom",
            align: "center",
          },
        ),
      ].join("\n"),
    ),
  usage: {
    do: [
      "Tie a little prose or a short form to the press that opened it.",
      "Close it with a press of its own when it holds a form, or by pressing outside.",
      "Give it steady where a press inside changes its height: a menu of steps, a fold.",
      "Press the trigger to open it here.",
    ],
    dont: [
      "List actions in it: that is a Menu.",
      "Name an icon-only press with it: that is a Tooltip.",
      "Hold a flow with several steps or a long form: that is a Dialog or a Sheet.",
    ],
  },
});
