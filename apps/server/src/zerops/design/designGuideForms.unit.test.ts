import { DESIGN_GUIDE } from "@t3tools/shared/design/guide";
import { assert, it } from "@effect/vitest";

import { unfinishedWrite } from "./designRecord.ts";

/**
 * Each fenced block of the design guide is a file an agent writes new into its copy, at the place
 * the guide's folder gives its kind: a block with a `<template>` a component, one with a `<body>` a
 * screen, a css block the theme. A block the guide gains is a row by itself.
 */
const guideFiles = (): ReadonlyArray<readonly [string, string]> =>
  [...DESIGN_GUIDE.matchAll(/```(html|css)\n([\s\S]*?)```/gu)].flatMap(
    ([, lang, text]): ReadonlyArray<readonly [string, string]> => {
      const body = text ?? "";
      if (lang === "css") return [["theme.css", body]];
      if (/<template[\s>]/iu.test(body)) return [["parts/plan-card.html", body]];
      return /<body[\s>]/iu.test(body) ? [["plans.html", body]] : [];
    },
  );

// witness: apps/server/src/zerops/design/designRecord.ts |   designFileKind(file) !== "part" →   true
it("DG-GUIDEFORMS: Every file the design guide shows, written new by an agent as the guide writes it (a screen, a component of one template and no body, the theme), is a write as any, never one underway; breaks: what the guide teaches is held back as a write underway, so it never comes into the design and its pages stand with “No component” in place of each part, nobody told", () => {
  const files = guideFiles();
  assert.deepStrictEqual(files.map(([file]) => file).toSorted(), [
    "parts/plan-card.html",
    "plans.html",
    "theme.css",
    "theme.css",
  ]);
  assert.deepStrictEqual(
    files.map(([file, text]) => [file, unfinishedWrite(file, text, undefined)]),
    files.map(([file]) => [file, false]),
  );
});
