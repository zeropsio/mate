import { expect, it } from "@effect/vitest";

import { taskBriefPictures } from "./taskBriefPictures.ts";

const APP = "3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b";
const at = (id: string) => `/api/apps/${APP}/tasks/attachments/${id}`;
const BRIEF = [
  "Wrap it like this:",
  `![Picture 1](${at("9e8d7c6b-5a49-4382-b1a0-f9e8d7c6b5a4")})`,
  `![Picture 2](${at("0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d")})`,
  `![Picture 3](${at("1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e")})`,
  `![Picture 4](${at("2c3d4e5f-6a7b-4c8d-9e0f-1a2b3c4d5e6f")})`,
].join("\n");
const read = (mimeType: string) =>
  ({ kind: "read", bytes: new Uint8Array([1, 2, 3]), mimeType }) as const;

// witness: apps/server/src/zerops/taskBriefPictures.ts | if (fetched.some((each) => each.kind === "unreachable")) return { kind: "not-now" }; → if (fetched.every((each) => each.kind === "unreachable")) return { kind: "not-now" };
it("RH+1: An automated Mate's task turn carries each picture its brief names that HQ answered and a provider reads, numbered where it stood, says a picture HQ no longer has gone and one too large or of another type unread, and is not taken while HQ leaves a picture unanswered; breaks: a task is worked blind while HQ is away, or the agent's picture n is another picture", () => {
  expect(
    taskBriefPictures(BRIEF, [
      read("image/png"),
      { kind: "gone" },
      { kind: "too-large" },
      read("image/jpeg"),
    ]),
  ).toEqual({
    kind: "brief",
    body: [
      "Wrap it like this:",
      "[Picture 1]",
      "[A picture stood here; it is gone]",
      "[A picture stood here; it could not be read]",
      "[Picture 2]",
    ].join("\n"),
    pictures: [
      {
        type: "image",
        name: "picture-1.png",
        mimeType: "image/png",
        sizeBytes: 3,
        dataUrl: "data:image/png;base64,AQID",
      },
      {
        type: "image",
        name: "picture-2.jpg",
        mimeType: "image/jpeg",
        sizeBytes: 3,
        dataUrl: "data:image/jpeg;base64,AQID",
      },
    ],
  });
  expect(
    taskBriefPictures(BRIEF, [read("image/png"), { kind: "unreachable" }, read("image/avif")]),
  ).toEqual({ kind: "not-now" });
});
