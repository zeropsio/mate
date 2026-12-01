import { expect, it } from "vite-plus/test";

import { workspaceAddresses } from "./addressWorkspace.ts";

// witness: packages/client-runtime/src/zerops/addressWorkspace.ts | return []; → return _input.mates.flatMap(({ sites }) => sites.flatMap(({ url }) => url === undefined ? [] : [{ url, host: new URL(url).hostname, key: new URL(url).hostname, place: "draft", kind: "workspace", answers: "unknown", tab: "Draft", line: ["Draft"], versionKey: undefined }]));
it("ZV425: A Mate's Preview route does not create a workspace address.", () => {
  expect(
    workspaceAddresses({
      places: [],
      mates: [
        {
          projectId: "sprig-wren",
          name: "Wren",
          sites: [
            {
              kind: "preview",
              service: "web",
              url: "https://preview.sprig.example",
              observation: undefined,
              standing: { kind: "birth" },
            },
          ],
          deployments: new Map(),
        },
      ],
      services: {},
      addressTime: () => undefined,
    }),
  ).toEqual([]);
});
