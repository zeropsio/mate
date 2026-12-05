import { expect, it } from "vite-plus/test";
import { migratePersistedRightPanelState } from "./rightPanelStore.ts";

// witness: apps/web/src/rightPanelStore.ts | if (kind === undefined || !KNOWN_SURFACE_KINDS.has(kind)) return []; → if (kind === undefined) return [];
it("RP1: A saved Work tab is discarded and its empty conversation panel stays closed", () => {
  const threadKey = "mate-a:conversation";
  const saved = {
    byThreadKey: {
      [threadKey]: {
        isOpen: true,
        activeSurfaceId: "work",
        surfaces: [{ id: "work", kind: "work" }],
      },
    },
  };

  for (const version of [27, 23]) {
    const { byThreadKey } = migratePersistedRightPanelState(saved, version);
    expect(byThreadKey[threadKey], `storage version ${version}`).toEqual({
      isOpen: false,
      activeSurfaceId: null,
      surfaces: [],
    });
  }
});
