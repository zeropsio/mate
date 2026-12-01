import { expect, it } from "vite-plus/test";

import { answersOf } from "./addressAnswers.ts";

// witness: packages/client-runtime/src/zerops/addressAnswers.ts | return "unknown"; → return "empty";
it("ZV424: An address whose service has not been read is unknown.", () => {
  expect(
    answersOf(
      { place: "preview", projectId: "sprig-wren", service: "web", host: "preview.sprig.example" },
      { places: [], mates: [], services: {}, addressTime: () => undefined },
    ),
  ).toBe("unknown");
});
