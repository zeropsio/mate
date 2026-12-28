import { expect, it } from "vite-plus/test";
import { giveWaitingFiles, sharedFilesWords, takeGivenFiles, useSharedFiles } from "./sharedFiles";
import { useInFront } from "./zerops/inFront";

// witness: apps/web/src/sharedFiles.ts | file.type.startsWith("image/") → file.type !== ""
it("RP-SHAREDWORDS: Files shared to the app are asked about by what they are, one photo, a count of photos, a lone file's own name or a count of files; breaks: a shared document is asked about as a photo", () => {
  const photo = { name: "IMG_1.jpeg", type: "image/jpeg" };
  const notes = { name: "notes.pdf", type: "application/pdf" };
  expect(sharedFilesWords([photo])).toBe("the photo");
  expect(sharedFilesWords([photo, photo])).toBe("2 photos");
  expect(sharedFilesWords([notes])).toBe("notes.pdf");
  expect(sharedFilesWords([photo, notes])).toBe("2 files");
});

// witness: apps/web/src/sharedFiles.ts | askInFront(); → void askInFront;
it("RP-SHAREDLANDED: A Mate's shared files are handed over once and the landing is told, so what stands open over the message folds; breaks: a shared photo lands unseen beneath an open panel", () => {
  const photo = new File(["p"], "IMG_1.jpeg", { type: "image/jpeg" });
  useSharedFiles.setState({ waiting: [photo] });
  giveWaitingFiles("project-1");
  const before = useInFront.getState().asks;
  expect(takeGivenFiles("project-1")).toEqual([photo]);
  expect(useInFront.getState().asks).toBe(before + 1);
  expect(takeGivenFiles("project-1")).toEqual([]);
});
