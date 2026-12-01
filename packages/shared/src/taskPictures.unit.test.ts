import { expect, it } from "vite-plus/test";

import { briefForAgent, briefParts, briefPictures, briefWithPictures } from "./taskPictures.ts";

const APP = "3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b";
const FIRST = "9e8d7c6b-5a49-4382-b1a0-f9e8d7c6b5a4";
const SECOND = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const path = (id: string) => `/api/apps/${APP}/tasks/attachments/${id}`;

// witness: packages/shared/src/taskPictures.ts | const UUID = "[0-9a-f-]{36}"; → const UUID = "[0-9a-fA-F-]{36}";
it("SH+1: A brief's pictures are exactly its markdown images whose target is a task picture's path, in the order it names them, and a person reads each where it stood, never its markdown; breaks: a change's picture or a look-alike link is read as the task's, or a person reads the raw markdown", () => {
  const brief = [
    "The header is off:",
    `![Picture 1](${path(FIRST)})`,
    `See also ![Picture 2](${path(SECOND)}) next to it.`,
    `![shot](/api/apps/${APP}/changes/code/4/attachments/${FIRST})`,
    `![Upper](/api/apps/${APP.toUpperCase()}/tasks/attachments/${FIRST.toUpperCase()})`,
    `[Picture 1](${path(FIRST)})`,
  ].join("\n");
  expect(briefPictures(brief)).toEqual([
    { appId: APP, id: FIRST, path: path(FIRST) },
    { appId: APP, id: SECOND, path: path(SECOND) },
  ]);
  const first = { n: 1, picture: { appId: APP, id: FIRST, path: path(FIRST) } };
  const second = { n: 2, picture: { appId: APP, id: SECOND, path: path(SECOND) } };
  expect(briefParts(brief)).toEqual([
    { kind: "words", text: "The header is off:" },
    { kind: "pictures", pictures: [first] },
    { kind: "words", text: "See also" },
    { kind: "pictures", pictures: [second] },
    {
      kind: "words",
      text: [
        " next to it.",
        `![shot](/api/apps/${APP}/changes/code/4/attachments/${FIRST})`,
        `![Upper](/api/apps/${APP.toUpperCase()}/tasks/attachments/${FIRST.toUpperCase()})`,
        `[Picture 1](${path(FIRST)})`,
      ].join("\n"),
    },
  ]);
  expect(briefParts(`![a](${path(FIRST)})\n\n![b](${path(SECOND)})`)).toEqual([
    { kind: "pictures", pictures: [first, second] },
  ]);
});

// witness: packages/shared/src/taskPictures.ts | return pictureLabel(given); → return pictureLabel(index + 1);
it("SH+2: The agent reads each picture of a brief where it stood as its label on a line of its own, numbered by the pictures it is given, and one it is not given as a line saying so; breaks: the agent's words point at the wrong picture, or a missing picture shifts the pictures after it", () => {
  const third = "1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e";
  const brief = [
    "Make it like this:",
    `![Picture 1](${path(FIRST)})`,
    `not this ![Picture 2](${path(SECOND)}) and this one:`,
    `![Picture 3](${path(third)})`,
  ].join("\n");
  const reads = ["given", "gone", "given"] as const;
  expect(briefForAgent(brief, (index) => reads[index]!)).toBe(
    [
      "Make it like this:",
      "[Picture 1]",
      "not this ",
      "[A picture stood here; it is gone]",
      " and this one:",
      "[Picture 2]",
    ].join("\n"),
  );
  expect(briefForAgent("No pictures.", () => "given")).toBe("No pictures.");
});

// witness: packages/shared/src/taskPictures.ts | const path = paths[next - 1]; → const path = paths[paths.length - next];
it("SH+3: A put's brief writes each picture of the composer's text as its markdown where its label stood, the n-th label with the n-th picture's path; breaks: a picture lands at another's place or under another's path", () => {
  const text = [
    "The header:",
    "[Picture 1]",
    "Notes on picture 1:",
    "1. The logo is too small.",
    "And the footer:",
    "[Picture 2]",
    "[Picture 3]",
  ].join("\n");
  expect(briefWithPictures(text, [path(FIRST), path(SECOND)])).toBe(
    [
      "The header:",
      `![Picture 1](${path(FIRST)})`,
      "Notes on picture 1:",
      "1. The logo is too small.",
      "And the footer:",
      `![Picture 2](${path(SECOND)})`,
      "[Picture 3]",
    ].join("\n"),
  );
});
