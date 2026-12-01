import type { AppAddress, VersionsFrom } from "@t3tools/client-runtime/zerops";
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
const application = { kind: "application" } satisfies VersionsFrom;

// witness: apps/web/src/components/zerops/previewWindow/previewWindow.logic.ts | const address = at === undefined ? {} : { at: typeof at === "string" ? at : "" }; → const address = typeof at === "string" ? { at } : {};
it("PW2: The preview window refuses an explicit hostname outside the application's known addresses.", () => {
  for (const at of [["sprig.example"], true, { host: "sprig.example" }]) {
    expect(
      previewWindowView(addresses, previewAddressSearch({ at }).at, "ready", application).kind,
    ).toBe("unknown-host");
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
  const view = previewWindowView(addresses, selection.search.at, "ready", application);
  expect(view.kind === "target" ? view.target.url : undefined).toBe("https://stage.sprig.example");
});

// witness: apps/web/src/components/zerops/previewWindow/previewWindow.logic.ts | return offered(explicit) → return explicit.answers !== "stopped"
it("PW+1: An explicit link to a known empty Preview does not open a frame or fall back to another address.", () => {
  const preview: AppAddress = {
    key: "preview.sprig.example",
    host: "preview.sprig.example",
    url: "https://preview.sprig.example",
    place: "preview",
    kind: "preview",
    mate: { projectId: "sprig-wren", name: "Wren" },
    answers: "empty",
    tab: "Preview · Wren",
    line: ["Preview", "nothing accepted yet"],
    versionKey: undefined,
  };
  for (const read of ["reading", "ready"] as const) {
    expect(previewWindowView([...addresses, preview], preview.host, read, application).kind).toBe(
      "closed-address",
    );
  }
});

// witness: apps/web/src/components/zerops/previewWindow/previewWindow.logic.ts | search: { ...source, ...(host === undefined ? {} : { at: host }) }, → search: { from: "application", ...(host === undefined ? {} : { at: host }) },
it("PW+2: The Versions link carries the conversation it was opened from to the preview window.", () => {
  const selection = previewWindowLocation("sprig", undefined, {
    from: "conversation",
    mateProjectId: "sprig-wren",
    conversationId: "chat-1",
    worksInWorkspace: true,
  });
  expect(previewAddressSearch(selection.search)).toEqual({
    from: "conversation",
    mateProjectId: "sprig-wren",
    conversationId: "chat-1",
    worksInWorkspace: true,
  });
  expect(previewAddressSearch({ from: "conversation", mateProjectId: ["sprig-wren"] })).toEqual({
    from: "application",
  });
});
