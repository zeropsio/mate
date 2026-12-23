/**
 * The Variables page's ⋯: paste variables kept elsewhere (CSS, a Tailwind theme, a tokens file),
 * and copy the design's out in the same three forms.
 */
import { THEME_FILE } from "@t3tools/shared/design/format";
import { readTokens } from "@t3tools/shared/design/tokens";
import { countWords, listWords } from "@t3tools/shared/listWords";
import { EllipsisIcon } from "lucide-react";
import { useMemo, useRef, useState, type RefObject } from "react";

import { Button } from "~/components/ui/button";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "~/components/ui/menu";
import { Popover, PopoverPopup, PopoverTitle } from "~/components/ui/popover";
import { Text } from "~/components/ui/text";
import { Textarea } from "~/components/ui/textarea";
import { writeTextToClipboard } from "~/hooks/useCopyToClipboard";

import { useDesignSession, useDesignSessionStore } from "../designSession";
import {
  importChange,
  readVariables,
  writeVariables,
  type VariablesFormat,
} from "./variablesIO.logic";

const FORMAT_WORDS: Readonly<Record<VariablesFormat, string>> = {
  css: "CSS variables",
  tailwind: "a Tailwind theme",
  tokens: "a design tokens file",
};

export function VariablesInOut({ anchor }: { readonly anchor: RefObject<HTMLElement | null> }) {
  const store = useDesignSessionStore();
  const mayEdit = useDesignSession((s) => s.mayEdit);
  const themeText = useDesignSession((s) => s.files.get(THEME_FILE)?.text ?? "");
  const [pasting, setPasting] = useState(false);
  const copy = (format: VariablesFormat) => {
    const { tokens, themes } = readTokens(themeText);
    void writeTextToClipboard(writeVariables(tokens, themes, format), "variables").then(
      () =>
        store
          .getState()
          .say(`Copied ${countWords(tokens.length, "variable")} as ${FORMAT_WORDS[format]}.`),
      () => store.getState().say("The variables could not be copied."),
    );
  };
  return (
    <>
      <Menu>
        <MenuTrigger
          render={<Button aria-label="Variables: paste or copy" size="icon-xs" variant="ghost" />}
        >
          <EllipsisIcon aria-hidden />
        </MenuTrigger>
        <MenuPopup align="end">
          <MenuItem disabled={!mayEdit} onClick={() => setPasting(true)}>
            Paste variables…
          </MenuItem>
          <MenuSeparator />
          <MenuGroup>
            <MenuGroupLabel>Copy as</MenuGroupLabel>
            <MenuItem onClick={() => copy("css")}>CSS variables</MenuItem>
            <MenuItem onClick={() => copy("tailwind")}>A Tailwind theme</MenuItem>
            <MenuItem onClick={() => copy("tokens")}>Design tokens (JSON)</MenuItem>
          </MenuGroup>
        </MenuPopup>
      </Menu>
      <PasteVariables anchor={anchor} onOpenChange={setPasting} open={pasting} />
    </>
  );
}

/** A paste field that says what it read before anything is written. */
function PasteVariables(props: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly anchor: RefObject<HTMLElement | null>;
}) {
  const store = useDesignSessionStore();
  const [text, setText] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const read = useMemo(() => readVariables(text), [text]);
  const themes = new Set(read?.variables.flatMap((each) => Object.keys(each.themes)) ?? []);
  const put = () => {
    if (read === null) return;
    store.getState().changeDesign({ files: [importChange(read.variables)] });
    setText("");
    props.onOpenChange(false);
  };
  return (
    <Popover onOpenChange={props.onOpenChange} open={props.open}>
      <PopoverPopup align="end" anchor={props.anchor} initialFocus={field} side="bottom" width="sm">
        <div className="flex flex-col gap-3">
          <PopoverTitle>Paste variables</PopoverTitle>
          <Textarea
            aria-label="Variables to paste"
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => event.stopPropagation()}
            placeholder=":root { --brand: #e9644a; }"
            ref={field}
            size="tall"
            value={text}
          />
          <Text variant="note">
            {text.trim() === ""
              ? "CSS variables, a Tailwind theme or a design tokens file (JSON)."
              : read === null
                ? "Nothing here reads as variables."
                : `${countWords(read.variables.length, "variable")} from ${FORMAT_WORDS[read.format]}${
                    themes.size === 0 ? "" : `, with ${listWords([...themes])} values`
                  }. Ones the design has take the new value.`}
          </Text>
          <Button disabled={read === null} onClick={put} variant="primary">
            Put them in
          </Button>
        </div>
      </PopoverPopup>
    </Popover>
  );
}
