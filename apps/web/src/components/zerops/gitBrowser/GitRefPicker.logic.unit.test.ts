import { expect, it } from "vite-plus/test";
import type { GitRefItem } from "@t3tools/shared/hqGitBrowse/refs";
import { pickerSections } from "./GitRefPicker.logic";

const tag = (name: string, onGithub?: boolean): GitRefItem => ({
  name,
  ref: `refs/tags/${name}`,
  sha: "7dd06ee1c2b3a4d5e6f708192a3b4c5d6e7f8091",
  kind: "tag",
  outsideMate: false,
  ...(onGithub === undefined ? {} : { onGithub }),
});

// witness: apps/web/src/components/zerops/gitBrowser/GitRefPicker.logic.ts |           onGithub: item.onGithub === true, →           onGithub: false,
it("GR-ON-GITHUB: The tags list marks each tag of Mate's GitHub holds at the same commit, and no other, one row each; breaks: the list says a release tag reached GitHub that never did, or hides one that did", () => {
  const rows = pickerSections({
    items: [tag("v0.1.0", true), tag("v0.2.0", false), tag("v0.3.0")],
    query: "",
    changes: [],
  }).flatMap((section) => section.rows.map((row) => [row.label, row.onGithub]));
  expect(rows).toEqual([
    ["v0.1.0", true],
    ["v0.2.0", false],
    ["v0.3.0", false],
  ]);
});
