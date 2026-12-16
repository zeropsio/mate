import type { PlaceRowRead } from "@t3tools/client-runtime/data/projections/place";
import { expect, it } from "vite-plus/test";

import { withFrontDoorAsk } from "./frontDoorAsk";

// witness: apps/web/src/zerops/frontDoorAsk.ts | if (mate === undefined) → if (true)
it("CDS-FRONTDOORASK: A place whose parts answer with none named offers Ask ‹Mate› to pick the front door to the reader with a Mate in the project, its composer told the parts, and says a Mate of this project picks it to one without; breaks: Places shows several answering parts and nobody can name the one people open", () => {
  const row: PlaceRowRead = {
    id: "shop-production",
    kind: "production",
    name: "Production",
    state: { word: "Live", tone: "success", moving: false },
    version: "v1.4.0",
    change: undefined,
    when: undefined,
    why: undefined,
    cause: undefined,
    raw: undefined,
    addresses: [],
    addressCount: 2,
    noAddress: undefined,
    unnamedDoor: { parts: ["app", "api"], said: "Several parts answer: app, api" },
    git: undefined,
    page: "shop-production",
    projectId: undefined,
    action: undefined,
  };
  const asked = withFrontDoorAsk(row, { mateProjectId: "nova-mate", name: "Nova" });
  expect(asked.action?.label).toBe("Ask Nova to pick the front door");
  expect(asked.action?.ask?.mateProjectId).toBe("nova-mate");
  expect(asked.action?.ask?.prompt).toContain("app, api");
  const alone = withFrontDoorAsk(row, undefined);
  expect(alone.action).toBeUndefined();
  expect(alone.unnamedDoor?.said).toBe(
    "Several parts answer: app, api. A Mate of this project picks the front door",
  );
  const named = { ...row, unnamedDoor: undefined };
  expect(withFrontDoorAsk(named, { mateProjectId: "nova-mate", name: "Nova" })).toBe(named);
});
