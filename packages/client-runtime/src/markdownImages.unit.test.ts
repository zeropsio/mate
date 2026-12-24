import { expect, it } from "vite-plus/test";

import { classifyMarkdownImageSource, toldOfPicture } from "./markdownImages.ts";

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

// witness: packages/client-runtime/src/markdownImages.ts | target === name || target === source || target === path → target === source || target === path
it("MI-TOLD: A picture's size is found by the name its answer wrote, a kept shot's id or a path with accents and spaces, absolute or relative to its checkout; breaks: the page asks its Mate for a size the record holds, the conversation out of sight until it comes", () => {
  const told = [
    { target: "shot-3" },
    { target: "/tmp/úvodní strana.png" },
    { target: "./můj plán.png" },
  ];
  const path = "/tmp/%C3%BAvodn%C3%AD%20strana.png";
  const source = classifyMarkdownImageSource(path);
  expect([
    toldOfPicture(told, { source: "shot-3", path: "/var/www/shot-3" }),
    source._tag === "WorkspaceFile" && toldOfPicture(told, { source: path, path: source.path }),
    toldOfPicture(told, {
      source: "./m%C5%AFj%20pl%C3%A1n.png?v=2",
      path: "/var/www/app/./můj plán.png",
    }),
    toldOfPicture(told, { source: "/tmp/other.png", path: "/tmp/other.png" }),
  ]).toEqual([told[0], told[1], told[2], undefined]);
});
