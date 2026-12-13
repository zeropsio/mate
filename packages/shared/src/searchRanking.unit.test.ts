import { expect, it } from "vite-plus/test";

import { normalizePathSearchQuery } from "./searchRanking.ts";

// witness: packages/shared/src/searchRanking.ts | /^(?:[@/]|\.{1,2}(?=\/|$))+/; → /^[@./]+/;
it("SH-DOTFILE-QUERY: A typed path query drops a leading @, /, ./ or ../ but keeps the dot that starts a dotfile's name; breaks: searching .gitattributes or .github ranks gitattributes-help.md or src/githubClient.ts above the dotfile asked for", () => {
  expect(
    ["@.github", ".gitattributes", "./.env", "../src/App.ts", "@/lib", ".."].map(
      normalizePathSearchQuery,
    ),
  ).toEqual([".github", ".gitattributes", ".env", "src/app.ts", "lib", ""]);
});
