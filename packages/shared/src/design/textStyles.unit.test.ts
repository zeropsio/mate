import { expect, it } from "vite-plus/test";

import { editClasses } from "./edit.ts";
import { departuresOf, readTextStyles, withTextStyle, writeTextStyle } from "./textStyles.ts";
import { tailwindClasses } from "./utilities.ts";

const THEME = `@theme {
  --font-display: "Fraunces", serif;
  --text-title: 2.5rem;
  --text-title--line-height: 1.1;
  --text-title--font-weight: 600;
}

@utility text-title {
  font-family: var(--font-display);
  text-transform: uppercase;
}
`;

// witness: packages/shared/src/design/edit.ts |       if (split.variants === "" && tailwind.textStyles.has(split.utility)) return false; →       if (split.variants === "" && tailwind.textStyles.has(split.utility)) return true;
it("DSG-TEXT-STYLE: A size set on a text in a style departs from it and the style stays, what departs is told, and a style given takes every value the text set itself away; breaks: a size typed drops the style", () => {
  const [title] = readTextStyles(THEME);
  expect(title?.values).toEqual({
    "font-family": "var(--font-display)",
    "font-weight": "600",
    "font-size": "2.5rem",
    "line-height": "1.1",
    "letter-spacing": null,
    "text-transform": "uppercase",
  });
  const departed = editClasses(
    "text-title text-ink",
    { "font-size": "24px" },
    tailwindClasses(THEME),
    1440,
  );
  expect(departed.split(" ")).toContain("text-title");
  expect(departuresOf(departed, "", THEME, title!)).toEqual(["font-size"]);
  expect(withTextStyle("font-bold text-xl md:text-3xl text-ink", THEME, 1440, "title")).toBe(
    "text-title text-ink",
  );
  expect(
    readTextStyles(
      writeTextStyle(THEME, {
        ...title!,
        values: { ...title!.values, "text-transform": null, "font-family": null },
      }),
    ),
  ).toEqual([
    { name: "title", values: { ...title!.values, "text-transform": null, "font-family": null } },
  ]);
});
