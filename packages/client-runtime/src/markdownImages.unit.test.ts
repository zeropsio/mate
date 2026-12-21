import { expect, it } from "vite-plus/test";

import { classifyMarkdownImageSource } from "./markdownImages.ts";

const own = ["https://mate.example.test", "https://mate-server.example.test/base"];

// witness: packages/client-runtime/src/markdownImages.ts | return own ? { _tag: "Direct", uri: source } : { _tag: "Remote", uri: source, host: at.host }; → return { _tag: "Direct", uri: source };
it("MI-FOREIGN: A picture on another site is Remote, named by its host, while one on the page's or the Mate server's own site, or bytes the browser holds, is Direct; breaks: a text's foreign picture loads the moment it is shown, telling that site who reads it", () => {
  expect([
    classifyMarkdownImageSource("https://beacon.example.test/open?view=42", null, own),
    classifyMarkdownImageSource("//beacon.example.test/pixel.gif", null, own),
    classifyMarkdownImageSource("https://mate.example.test/design-fixtures/a.svg", null, own),
    classifyMarkdownImageSource("https://mate-server.example.test/base/api/assets/x", null, own),
    classifyMarkdownImageSource("data:image/png;base64,AAAA", null, own),
  ]).toEqual([
    {
      _tag: "Remote",
      uri: "https://beacon.example.test/open?view=42",
      host: "beacon.example.test",
    },
    { _tag: "Remote", uri: "//beacon.example.test/pixel.gif", host: "beacon.example.test" },
    { _tag: "Direct", uri: "https://mate.example.test/design-fixtures/a.svg" },
    { _tag: "Direct", uri: "https://mate-server.example.test/base/api/assets/x" },
    { _tag: "Direct", uri: "data:image/png;base64,AAAA" },
  ]);
});
