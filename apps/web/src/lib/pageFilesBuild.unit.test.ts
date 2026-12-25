import { describe, expect, it } from "vite-plus/test";

import { CONVERSATION_MODULES } from "../firstScreen.routes.ts";
import { filesOfPage } from "./pageFiles.ts";
import { addressFilesOf, type PageChunk } from "./pageFilesBuild.logic.ts";

const routes = [
  "__root",
  "_chat",
  "_chat.group.$groupId.index",
  "_chat.group.$groupId.settings",
  "_chat.group.$groupId.$projectId",
  "_chat.group.$groupId.flow",
  "_chat.$environmentId.$threadId",
  "_chat.mate.$projectId",
  "_chat.draft.$draftId",
  "org.$orgId.$environmentId.$threadId",
  "settings",
  "settings.general",
  "zerops",
];
const chunk = (
  name: string,
  of: string | null,
  imports: ReadonlyArray<string> = [],
): PageChunk => ({
  fileName: `assets/${name}.js`,
  of,
  isEntry: name === "index",
  imports: imports.map((file) => `assets/${file}.js`),
});
const route = (name: string) => `src/routes/${name}.tsx?tsr-split=component`;
const chunks = [
  chunk("index", null, ["vendor"]),
  chunk("vendor", null),
  chunk("project", route("_chat.group.$groupId.settings"), ["index", "parts"]),
  chunk("parts", null, ["vendor", "deep"]),
  chunk("deep", null),
  chunk("thread", route("_chat.$environmentId.$threadId"), ["index"]),
  chunk("chat", CONVERSATION_MODULES[0]!, ["deep"]),
  chunk("stage", CONVERSATION_MODULES[1]!),
  chunk("settings", route("settings")),
  chunk("general", route("settings.general"), ["parts"]),
];

const opens = (pathname: string) =>
  filesOfPage(
    addressFilesOf(
      routes.map((name) => `src/routes/${name}.tsx`),
      chunks,
    ),
    pathname,
  ).toSorted();

describe("the files a page's address opens with", () => {
  // witness: apps/web/src/lib/pageFilesBuild.logic.ts | const drawn = LEADS_TO[id] ?? id; → const drawn = id;
  it("WL-PAGEFILES: an address names all its code beyond the start-up script's, also one that leads to another page; breaks: a project's page waits for the start-up script to run before it asks for its own files.", () => {
    expect(opens("/group/g1/settings")).toEqual(["deep", "parts", "project"]);
    expect(opens("/group/g1")).toEqual(["deep", "parts", "project"]);
    expect(opens("/group/g1/p1")).toEqual(["deep", "parts", "project"]);
    // A conversation's code comes with it, and two parameters stand behind any plain segment.
    expect(opens("/e1/t1")).toEqual(["chat", "deep", "stage", "thread"]);
    expect(opens("/mate/p1")).toEqual(["chat", "deep", "stage"]);
    // A layout's code comes with the page in it.
    expect(opens("/settings/general")).toEqual(["deep", "general", "parts", "settings"]);
    expect(opens("/zerops")).toEqual([]);
    expect(opens("/nowhere/at/all")).toEqual([]);
  });
});
