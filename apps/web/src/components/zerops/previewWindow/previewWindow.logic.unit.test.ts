import type { AppAddress } from "@t3tools/client-runtime/zerops";
import { expect, it } from "vite-plus/test";

import { environmentIdFromPathname } from "../../../routes/-environmentRoute";
import {
  previewAddressSearch,
  previewWindowLocation,
  previewWindowView,
} from "./previewWindow.logic";

const addresses: ReadonlyArray<AppAddress> = [
  {
    key: "sprig.example",
    host: "sprig.example",
    url: "https://sprig.example",
    place: "production",
    kind: "production",
    answers: "unknown",
    tab: "Production v1.8.0",
    line: ["Production", "v1.8.0"],
    versionKey: "v1.8.0",
  },
  {
    key: "stage.sprig.example",
    host: "stage.sprig.example",
    url: "https://stage.sprig.example",
    place: "stage",
    kind: "stage",
    answers: "unknown",
    tab: "Stage",
    line: ["Stage", "Add a guestbook"],
    versionKey: "0ca11ab",
  },
];

// witness: apps/web/src/components/zerops/previewWindow/previewWindow.logic.ts | return { at: typeof search.at === "string" ? search.at : "" }; → return typeof search.at === "string" ? { at: search.at } : {};
it("PW2: The preview window refuses an explicit hostname outside the application's known addresses.", () => {
  for (const at of [["sprig.example"], true, { host: "sprig.example" }]) {
    expect(previewWindowView(addresses, previewAddressSearch({ at }).at, "ready").kind).toBe(
      "unknown-host",
    );
  }
});

// witness: apps/web/src/components/zerops/previewWindow/previewWindow.logic.ts | { at: host } → { at: groupId }
it("PW3: Switching an address keeps the application on its preview window route and opens the selected target there.", () => {
  const selection = previewWindowLocation("sprig", "stage.sprig.example");
  expect(selection.to).toBe("/view/$groupId");
  expect(selection.params.groupId).toBe("sprig");
  expect(
    environmentIdFromPathname(selection.to.replace("$groupId", selection.params.groupId)),
  ).toBeNull();
  const view = previewWindowView(addresses, selection.search.at, "ready");
  expect(view.kind === "target" ? view.target.url : undefined).toBe("https://stage.sprig.example");
});
