import { expect, it } from "vite-plus/test";

import { addressGroups } from "./addressGroups.ts";
import type { AppAddress } from "./appAddresses.ts";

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

// witness: packages/client-runtime/src/zerops/addressGroups.ts | const place = address.place ?? "tools"; → const place = address.kind === "preview" ? "stage" : (address.place ?? "tools");
it("ZV+1: Address lists group a working copy and its Draft under Draft, and a Mate's Preview apart from Stage.", () => {
  const draft = address("draft", "draft", "draft");
  const workspace = address("appdev", "draft", "workspace");
  const preview = address("appstage", "preview", "preview");
  const stage = address("shared", "stage", "stage");
  const production = address("live", "production", "production");
  const tool = address("mailpit", undefined, "tool");
  expect(
    addressGroups([workspace, tool, preview, draft, stage, production]).map(({ place, rows }) => [
      place,
      rows.map(({ host }) => host),
    ]),
  ).toEqual([
    ["production", [production.host]],
    ["stage", [stage.host]],
    ["preview", [preview.host]],
    ["draft", [workspace.host, draft.host]],
    ["tools", [tool.host]],
  ]);
});

// witness: packages/client-runtime/src/zerops/addressGroups.ts | if (!offered(address)) continue; → if (address.answers === "stopped") continue;
it("ZV+2: The address lists show a read-pending address and leave out every empty or stopped place.", () => {
  const unread = address("preview-unread", "preview", "preview", "unknown");
  const empty = address("preview-empty", "preview", "preview", "empty");
  const stopped = address("stage-stopped", "stage", "stage", "stopped");
  expect(addressGroups([stopped, empty, unread]).map(({ place, rows }) => [place, rows])).toEqual([
    ["preview", [unread]],
  ]);
});
