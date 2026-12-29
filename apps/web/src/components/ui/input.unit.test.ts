import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { Input } from "./input";
import { Textarea } from "./textarea";

// witness: apps/web/src/components/ui/field-styles.ts | spellCheck === false || → false ||
it.each([
  ["Input", Input],
  ["Textarea", Textarea],
] as const)(
  "MN-FIELDASTYPED: %s with spelling off asks the phone for no capital and no correction; breaks: a project's name typed on an iPhone never matches the one it confirms.",
  (_name, Field) => {
    const drawn = (props: object) =>
      renderToStaticMarkup(createElement(Field as React.ElementType, props)).toLowerCase();
    expect(drawn({ spellCheck: false })).toContain('autocapitalize="off" autocorrect="off"');
    expect(drawn({})).not.toContain("autocapitalize");
    expect(drawn({ spellCheck: false, autoCapitalize: "words" })).toContain(
      'autocapitalize="words"',
    );
  },
);
