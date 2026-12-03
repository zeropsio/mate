import { InfoIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import { definePlayground, jsxCode, jsxElement } from "../kitPlayground";

export default definePlayground({
  section: "tooltip",
  name: "Tooltip",
  imports: 'import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";',
  controls: {
    variant: {
      kind: "enum",
      options: ["default", "rich", "popup", "code"],
      note: "rich for a paragraph, code for paths and commands",
    },
    shortcut: { kind: "text", note: "the key that does the same" },
    side: { kind: "enum", options: ["top", "right", "bottom", "left"] },
    text: { kind: "text" },
    open: { kind: "boolean", note: "held open to read it" },
    delayed: { kind: "boolean", note: "wait 400 ms on hover or focus" },
  },
  initial: {
    variant: "default",
    side: "top",
    text: "Deploy main",
    shortcut: "",
    open: true,
    delayed: false,
  },
  render: ({ variant, side, text, shortcut, open, delayed }) => {
    const delay = delayed ? 400 : undefined;
    return (
      <Tooltip open={open ? true : undefined}>
        <TooltipTrigger
          delay={delay}
          render={<Button aria-label="About deploys" size="icon-md" variant="ghost" />}
        >
          <InfoIcon />
        </TooltipTrigger>
        <TooltipPopup
          instantDelay={delay}
          shortcut={shortcut === "" ? undefined : shortcut}
          side={side}
          variant={variant}
        >
          {text}
        </TooltipPopup>
      </Tooltip>
    );
  },
  jsx: ({ variant, side, text, shortcut, delayed }) => {
    const delay = delayed ? 400 : undefined;
    return jsxElement(
      "Tooltip",
      {},
      [
        jsxElement(
          "TooltipTrigger",
          {
            delay,
            render: jsxCode('<Button aria-label="About deploys" size="icon-md" variant="ghost" />'),
          },
          "<InfoIcon />",
        ),
        jsxElement("TooltipPopup", { side, variant, shortcut, instantDelay: delay }, text, {
          side: "top",
          variant: "default",
          shortcut: "",
        }),
      ].join("\n"),
    );
  },
  usage: {
    do: [
      "Name an icon-only press in the same words as its aria-label.",
      "Keep it to a label: verb and object, sentence case, no period.",
      "Put the press's key in `shortcut`, never in the words.",
    ],
    dont: [
      "Hide something the person needs to act in a tooltip.",
      "Write a paragraph in a label; when the paragraph is the point, use `rich`.",
      "Use the browser's title attribute instead.",
    ],
  },
});
