import { readPart } from "@t3tools/shared/design/parts";
import { readScreen } from "@t3tools/shared/design/tree";
import { expect, it } from "vite-plus/test";

import { partsKeyOf, renamedComponent, renamedProp, slotSuggestions } from "./components.logic";
import { instanceChangeWords, instanceChanges, pushedIntoComponent } from "./instance.logic";

const CARD = `<!-- a product > its price -->
<template name="Plant" tone="moss | clay">
  <article class="bg-{tone}" data-tone="{tone}"><h3>{name}</h3><p>{toned}</p></article>
</template>
`;
const HOME = `<body>
  <x-card tone="clay" name="Fern"></x-card>
  <x-card name="Ivy"></x-card>
  <x-cart tone="clay"></x-cart>
  <p>tone="clay"</p>
</body>`;

// witness: apps/web/src/components/zerops/designs/system/components.logic.ts | const instances = (text: string) => text.replace(instanceTag, (tag) => attribute(tag)); → const instances = (text: string) => text;
it("SYS-PROP-RENAME: A component's prop renamed follows into its template, every place the component fills it and every instance that sets it, and nowhere else; breaks: instances keep the old attribute and fall back to the default", () => {
  const part = readPart("parts/card.html", CARD);
  const files = new Map([
    ["parts/card.html", { text: CARD }],
    ["home.html", { text: HOME }],
  ]);
  const changes = renamedProp({ part, from: "tone", to: "Colour", files });
  const written = new Map(
    changes?.map((change) => [change.file, change.apply(files.get(change.file)!.text)]),
  );
  expect(written.get("parts/card.html")).toBe(
    CARD.replace('tone="moss | clay"', 'colour="moss | clay"').replaceAll("{tone}", "{colour}"),
  );
  expect(written.get("home.html")).toBe(
    HOME.replace('<x-card tone="clay"', '<x-card colour="clay"'),
  );
  expect(renamedProp({ part, from: "tone", to: "name", files })).toBeNull();
});

const BUTTON = `<template variant="solid | ghost" label="Buy">
  <button class="rounded-full px-5 bg-brand"><slot>{label}</slot></button>
</template>
`;

// witness: apps/web/src/components/zerops/designs/system/instance.logic.ts | const kept = before.filter((token) => !pushed.some((own) => classReplaces(theme, token, own))); → const kept = before;
it("SYS-INSTANCE: An instance's own changes are its props set off their default and its own looks by what they set, never where it stands; pushed into its component they replace what the component's root set the same way and leave the instance only its place; breaks: the root keeps both corners, the instance keeps its change, or every use takes this one's margin", () => {
  const part = readPart("parts/button.html", BUTTON);
  const screen = readScreen(
    `<body><x-button variant="ghost" label="Buy" class="rounded-md mt-4"></x-button></body>`,
  );
  const instance = screen.nodes.get("n1")!;
  const changes = instanceChanges(instance, part, null);
  expect(changes.map(instanceChangeWords)).toEqual(["Variant: ghost", "Corners"]);
  const pushed = pushedIntoComponent({ node: instance, part, changes, theme: null });
  expect(pushed.file.apply(BUTTON)).toBe(
    BUTTON.replace('variant="solid | ghost"', 'variant="ghost | solid"').replace(
      'class="rounded-full px-5 bg-brand"',
      'class="px-5 bg-brand rounded-md"',
    ),
  );
  expect(pushed.edits).toEqual([
    { kind: "attribute", nodes: ["n1"], name: "variant", value: null },
    {
      kind: "style",
      nodes: ["n1"],
      set: Object.fromEntries(
        [
          "border-radius",
          "border-top-left-radius",
          "border-top-right-radius",
          "border-bottom-right-radius",
          "border-bottom-left-radius",
        ].map((p) => [p, null]),
      ),
    },
  ]);
});

// witness: apps/web/src/components/zerops/designs/system/components.logic.ts | return [...new Set([...used, ...named])].filter((each) => each.name !== part.name).slice(0, 3); → return [...new Set([...named, ...used])].filter((each) => each.name !== part.name).slice(0, 3);
it("SYS-SLOT-FIT: An empty place in an instance suggests what other instances of its component put there, most often first, then components named like the place, never the component itself; breaks: a nav's actions suggest a link before the button every other nav holds", () => {
  const nav = readPart(
    "parts/nav.html",
    `<template><nav><slot name="actions"></slot></nav></template>`,
  );
  const button = readPart("parts/button.html", `<template><button></button></template>`);
  const link = readPart("parts/link-action.html", `<template><a></a></template>`);
  const files = new Map([
    [
      "home.html",
      {
        text: `<body><x-nav><x-button slot="actions"></x-button></x-nav><x-nav><x-button slot="actions"></x-button></x-nav></body>`,
      },
    ],
  ]);
  const parts = [nav, link, button];
  expect(
    slotSuggestions({ part: nav, slot: "actions", parts, files }).map((each) => each.name),
  ).toEqual(["button", "link-action"]);
  expect(slotSuggestions({ part: nav, slot: "nav", parts, files })).toEqual([]);
});

// witness: apps/web/src/components/zerops/designs/system/components.logic.ts | designFileKind(each.file) === "part" ? [each.file, each.text] : [], → designFileKind(each.file) === "part" ? [each.text] : [],
it("SYS-RENAME-REDRAW: A component renamed changes what every page is composed by, though its text stays, so its instances draw under the new name at once; breaks: they say No component until the design is opened again", () => {
  const part = readPart("parts/card.html", CARD);
  const before = new Map([
    ["parts/card.html", { file: "parts/card.html", text: CARD }],
    ["home.html", { file: "home.html", text: HOME }],
  ]);
  const renamed = renamedComponent({ part, to: "Plant card", files: before })!;
  const after = new Map(before);
  for (const change of renamed.files) {
    const next = change.apply(before.get(change.file)?.text ?? null);
    if (next === null) after.delete(change.file);
    else if (next !== undefined) after.set(change.file, { file: change.file, text: next });
  }
  expect(after.get("parts/plant-card.html")?.text).toBe(CARD);
  expect(partsKeyOf(after.values())).not.toEqual(partsKeyOf(before.values()));
});

// witness: apps/web/src/components/zerops/designs/system/components.logic.ts |   if (own.trim().toLowerCase() !== partWords(from).toLowerCase()) return text; →   return text;
it("SYS-RENAME-ONE-NAME: A component renamed as it is made takes the new name on its root too, which making it named alike; a root of another name keeps it; breaks: the list says Product card while its card and its layer say Card", () => {
  const made = `<template>\n  <article data-name="Card" class="p-4"><h3>Vase</h3></article>\n</template>\n`;
  const renamedText = (text: string) => {
    const part = readPart("parts/card.html", text);
    const renamed = renamedComponent({
      part,
      to: "Product card",
      files: new Map([["parts/card.html", { text }]]),
    })!;
    return renamed.files.find((change) => change.file === "parts/product-card.html")!.apply(null);
  };
  expect(renamedText(made)).toContain('data-name="Product card"');
  expect(renamedText(made.replace('data-name="Card"', 'data-name="Tile"'))).toContain(
    'data-name="Tile"',
  );
});
