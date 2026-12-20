import { expect, it } from "vite-plus/test";

import { pathMatchesQuery } from "./composerSlashCommandSearch";

// witness: apps/web/src/components/chat/composerSlashCommandSearch.ts |     if (at < 0) return false; →     if (at < 0) continue;
it("CS-AT-PATH-MATCH: The @ menu lists a file only where its path holds the typed letters in order, case aside: for @Wil it lists the wiki page and leaves out index.html, style.css and CLAUDE.md; breaks: naming a Mate buries it under every file the finder ranks", () => {
  const listed = ["docs/wiki/Wilder.md", "index.html", "style.css", "CLAUDE.md"].filter((path) =>
    pathMatchesQuery(path, "Wil"),
  );
  expect(listed).toEqual(["docs/wiki/Wilder.md"]);
  expect(pathMatchesQuery("src/MessagesTimeline.logic.ts", "msgtl")).toBe(true);
});
