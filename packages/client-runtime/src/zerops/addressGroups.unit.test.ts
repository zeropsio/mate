import { expect, it } from "vite-plus/test";

import { addressGroups, type AppAddress } from "./appAddresses.ts";

function address(
  name: string,
  place: AppAddress["place"],
  kind: AppAddress["kind"],
  answers: AppAddress["answers"] = "serves",
): AppAddress {
  const host = `${name}.example.test`;
  return {
    key: host,
    host,
    url: `https://${host}`,
    place,
    kind,
    answers,
    tab: name,
    line: [],
    versionKey: undefined,
  };
}

// witness: packages/client-runtime/src/zerops/appAddresses.ts | const place = placeOf?.(address) ?? address.place; → const place = address.kind === "preview" ? "stage" : (placeOf?.(address) ?? address.place);
it("ZV430: Address lists group a serving crew copy and its Draft under Draft, and a Mate's Preview apart from Stage.", () => {
  const draft = address("draft", "draft", "draft");
  const crew = address("crew", "draft", "crew");
  const preview = address("appstage", "preview", "preview");
  const stage = address("shared", "stage", "stage");
  const production = address("live", "production", "production");
  expect(
    addressGroups([crew, preview, draft, stage, production]).map(({ place, rows }) => [
      place,
      rows.map(({ host }) => host),
    ]),
  ).toEqual([
    ["draft", [crew.host, draft.host]],
    ["preview", [preview.host]],
    ["stage", [stage.host]],
    ["production", [production.host]],
  ]);
});

// witness: packages/client-runtime/src/zerops/appAddresses.ts | if (!offered(address)) continue; → if (address.answers === "stopped") continue;
it("ZV431: The address lists show a read-pending address and leave out every empty or stopped place.", () => {
  const unread = address("preview-unread", "preview", "preview", "unknown");
  const empty = address("preview-empty", "preview", "preview", "empty");
  const stopped = address("stage-stopped", "stage", "stage", "stopped");
  expect(addressGroups([stopped, empty, unread]).map(({ place, rows }) => [place, rows])).toEqual([
    ["preview", [unread]],
  ]);
});
