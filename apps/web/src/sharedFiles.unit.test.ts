import { expect, it } from "vite-plus/test";
import { sharedFilesWords } from "./sharedFiles";

// witness: apps/web/src/sharedFiles.ts | file.type.startsWith("image/") → file.type !== ""
it("RP-SHAREDWORDS: Files shared to the app are asked about by what they are, one photo, a count of photos, a lone file's own name or a count of files; breaks: a shared document is asked about as a photo", () => {
  const photo = { name: "IMG_1.jpeg", type: "image/jpeg" };
  const notes = { name: "notes.pdf", type: "application/pdf" };
  expect(sharedFilesWords([photo])).toBe("the photo");
  expect(sharedFilesWords([photo, photo])).toBe("2 photos");
  expect(sharedFilesWords([notes])).toBe("notes.pdf");
  expect(sharedFilesWords([photo, notes])).toBe("2 files");
});
