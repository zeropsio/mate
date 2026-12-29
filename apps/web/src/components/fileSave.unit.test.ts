import { fileTextRevision } from "@t3tools/shared/fileTextRevision";
import { expect, it } from "vite-plus/test";

import { FileSaveCoordinator } from "./files/fileSaveCoordinator";
import { projectFileEditorCacheKey } from "./files/fileContentRevision";
import { afterFailedSave, type FileDraft, savedDraft, sentDraft } from "./files/fileDraft";
import { writableDraft } from "./files/useFileSaveCoordinator";

const typed: FileDraft = {
  contents: "typed",
  typedOver: [fileTextRevision("shown")],
  state: "typing",
};

/** What an editor that typed `draft` writes when it closes, on a file the Mate says is `gone` or not. */
function writesOnClose(gone: boolean, draft: FileDraft = typed): number {
  let writes = 0;
  const coordinator = new FileSaveCoordinator({
    debounceMs: 500,
    persist: () => {
      writes += 1;
      return new Promise<never>(() => {});
    },
    onPendingChange: () => {},
    onConfirmed: () => {},
    isDraft: (contents) => writableDraft(draft, gone, contents),
  });
  coordinator.change(draft.contents);
  coordinator.dispose();
  return writes;
}

// witness: apps/web/src/components/files/useFileSaveCoordinator.ts | (!gone && draft.state === "typing") → draft.state === "typing"
it("RPB-DRAFTGONE: A draft never writes over a file the Mate says is gone or now a binary, not even when its editor closes, while a draft on a file still there is written; breaks: closing an editor saves text back over a file the agent deleted or replaced with a binary", () => {
  expect(writesOnClose(true)).toBe(0);
  expect(writesOnClose(false)).toBe(1);
  expect(writableDraft({ ...typed, contents: "newer" }, false, "typed")).toBe(false);
});

// witness: apps/web/src/components/files/useFileSaveCoordinator.ts | draft.state === "typing")) → draft.state !== "keeping"))
it("RPB-TYPEDOVER: A save the Mate refuses because the file holds other text stops the draft's saves, its editor's close included, until the person keeps their text; breaks: typing on after an agent's change overwrites it at the next pause", () => {
  const refused = afterFailedSave(typed, { code: "ProjectWriteFileError:changed_on_disk" });
  expect(refused.state).toBe("changed");
  expect(writesOnClose(false, refused)).toBe(0);
  expect(writesOnClose(false, { ...refused, state: "keeping" })).toBe(1);
  // The kept save ended unsaved: the person chooses again.
  expect(afterFailedSave({ ...refused, state: "keeping" }, null).state).toBe("changed");
});

// witness: apps/web/src/components/files/fileDraft.ts | : { ...draft, typedOver: [...draft.typedOver, revision] }; → : draft;
it("RPB-SENTOVER: A save may replace what an earlier save sent, answered or not, and a confirmed save keeps what was sent after it; breaks: with the link down, the person's own earlier save lands first and their next one is refused as somebody else's change", () => {
  const first = sentDraft(typed, "typed");
  const second = sentDraft({ ...first, contents: "typed more" }, "typed more");
  expect(second.typedOver).toEqual([
    fileTextRevision("shown"),
    fileTextRevision("typed"),
    fileTextRevision("typed more"),
  ]);
  expect(savedDraft({ ...second, contents: "typed more!" }, "typed")?.typedOver).toEqual([
    fileTextRevision("typed"),
    fileTextRevision("typed more"),
  ]);
  expect(savedDraft(second, "typed more")).toBeNull();
});

// witness: apps/web/src/components/files/fileContentRevision.ts | `editor:${environmentId}:${reads}:${projectFileCacheKey(cwd, relativePath, contents)}` → `editor:${environmentId}:${projectFileCacheKey(cwd, relativePath, contents)}`
it("RPB-SHOWNREAD: A file read again with a text its editor held before is shown as that read, never as the document the person edited from it, while text the editor holds keeps its key; breaks: after the agent puts a file back, the editor shows the person's old edit and the next key saves it over the agent's revert", () => {
  const firstRead = projectFileEditorCacheKey("env", "/repo", "a.ts", "one", undefined, 0);
  const readAgain = projectFileEditorCacheKey("env", "/repo", "a.ts", "one", undefined, 1);
  expect(readAgain).not.toBe(firstRead);
  const held = { cacheKey: firstRead, contents: "MINE one" };
  expect(projectFileEditorCacheKey("env", "/repo", "a.ts", "MINE one", held, 1)).toBe(firstRead);
});
