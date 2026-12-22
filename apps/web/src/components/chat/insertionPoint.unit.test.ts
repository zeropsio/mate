import { expect, it } from "vite-plus/test";
import { insertionPoint } from "./insertionPoint";

const editor = (value: string, expandedCursor: number) => ({
  readSnapshot: () => ({
    value,
    cursor: expandedCursor,
    expandedCursor,
    terminalContextIds: [],
    pictureIds: [],
    fileIds: [],
  }),
});

// witness: apps/web/src/components/chat/insertionPoint.ts | prompt: words, cursor → prompt: shown?.value ?? words, cursor
it("CS-DRAFTWORDS: An attachment goes into the draft's own words, at the caret where the editor shows those words and at their end where it shows an answer or nothing; breaks: a photo shared after a question was answered replaces the unsent message with the editor's empty text", () => {
  expect(insertionPoint("fix the login", editor("fix the login", 3))).toEqual({
    prompt: "fix the login",
    cursor: 3,
  });
  expect(insertionPoint("fix the login", editor("", 0))).toEqual({
    prompt: "fix the login",
    cursor: 13,
  });
  expect(insertionPoint("fix the login", editor("yes, all of them", 4))).toEqual({
    prompt: "fix the login",
    cursor: 13,
  });
  expect(insertionPoint("fix the login", null).cursor).toBe(13);
});
