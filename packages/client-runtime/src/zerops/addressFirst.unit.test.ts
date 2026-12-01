import { expect, it } from "vite-plus/test";

import { firstAddress } from "./addressFirst.ts";
import type { AddressPlace, Answers, AppAddress } from "./appAddresses.ts";

function address(host: string, place: AddressPlace, answers: Answers): AppAddress {
  return {
    key: host,
    host,
    url: `https://${host}`,
    place,
    kind: place,
    answers,
    tab: host,
    line: [host],
    versionKey: undefined,
  };
}

// witness: packages/client-runtime/src/zerops/addressFirst.ts | return list.find(offered); → return list[0];
it("ZV422: Opening Versions without a hostname opens the first offered address in bar order.", () => {
  const from = { kind: "application" } as const;
  const empty = address("empty.sprig.example", "production", "empty");
  const stopped = address("stopped.sprig.example", "production", "stopped");
  const production = address("sprig.example", "production", "unknown");
  const stage = address("stage.sprig.example", "stage", "serves");
  const preview = address("preview.sprig.example", "preview", "serves");
  expect(firstAddress([empty, stopped, production, stage, preview], from)?.host).toBe(
    "sprig.example",
  );
  expect(firstAddress([stage, preview], from)?.host).toBe("stage.sprig.example");
  expect(firstAddress([preview], from)?.host).toBe("preview.sprig.example");
  expect(firstAddress([empty, stopped], from)).toBeUndefined();
});
