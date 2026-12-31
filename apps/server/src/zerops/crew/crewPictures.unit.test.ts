import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";

import { ownPicturesIn, readCrewPictures } from "./crewPictures.ts";

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

// witness: apps/server/src/zerops/crew/crewPictures.ts | const mimeType = pictureTypeOf(bytes); → const mimeType = "image/png";
it.effect(
  "CM-PICTUREREAD: A picture named by its file goes along by what its bytes are, whatever its name, and a message with one that is no picture or is gone does not go at all, saying which; breaks: a file with secrets named .png reaches another conversation, or words arrive without the picture they speak of",
  () =>
    Effect.gen(function* () {
      const files = yield* FileSystem.FileSystem;
      const folder = yield* files.makeTempDirectoryScoped();
      yield* files.writeFile(`${folder}/look.jpg`, new Uint8Array(PNG));
      yield* files.writeFileString(`${folder}/env.png`, "TOKEN=1");
      const read = (...names: ReadonlyArray<string>) =>
        readCrewPictures(names, (name) => ({ path: `${folder}/${name}` })).pipe(
          Effect.match({
            onFailure: ({ message }) => message,
            onSuccess: (pictures) => pictures.map(({ name, mimeType }) => [name, mimeType]),
          }),
        );
      expect([
        yield* read("look.jpg", "look.jpg"),
        yield* read("look.jpg", "env.png"),
        yield* read("gone.png"),
      ]).toEqual([
        [["look.jpg", "image/png"]],
        "env.png is no picture: only PNG, JPEG, WebP and GIF go along.",
        "gone.png could not be read.",
      ]);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/crew/crewPictures.ts | !words && new RegExp( → new RegExp(
it("CM-OWNSHOT: A shot is a crewmate's own when a browser call in its record answers with it, in Claude's record as in Codex's, and any picture a message brought is its own by its name, never one its words only mention or its report names; breaks: a reviewer's own screenshot, or a page its Mate gave the lead, can't be shown or handed on, or another chat's goes along as its own", () => {
  const answer = JSON.stringify({ screenshot: { width: 1440, picture: "shot-89" } });
  const call = (shows: unknown) => ({
    text: JSON.stringify({ kind: "call", shows }),
    words: false,
  });
  const records = [
    call({ rawOutput: { content: answer } }),
    call({ result: { content: [{ type: "text", text: answer.replace("shot-89", "shot-91") }] } }),
    call({ input: { report: "done", pictures: ["shot-7"] } }),
    {
      text: JSON.stringify({ kind: "note", text: answer.replace("shot-89", "shot-8") }),
      words: true,
    },
    {
      text: JSON.stringify({
        kind: "person",
        text: "As asked.",
        attachments: [
          { type: "image", id: "a5", name: "shot-5" },
          { type: "image", id: "p1", name: "page.png" },
          { type: "file", id: "n1", name: "notes.txt" },
        ],
      }),
      words: true,
    },
    { text: "The whole answer names shot-6.", words: true, plain: true as const },
  ];
  const named = ["shot-89", "shot-91", "shot-5", "shot-6", "shot-7", "shot-8"];
  const own = ownPicturesIn(records, named, ({ id }) => `/kept/${id}`);
  expect([[...own.shots], [...own.given]]).toEqual([
    ["shot-89", "shot-91"],
    [
      ["shot-5", "/kept/a5"],
      ["page.png", "/kept/p1"],
    ],
  ]);
});
