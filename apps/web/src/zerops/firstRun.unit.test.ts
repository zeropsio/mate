import type { MenuMate, MenuTree } from "@t3tools/client-runtime/data";
import { describe, expect, it } from "vite-plus/test";

import { onlyMateMadeBy } from "./firstRun";

const mate = (projectId: string, madeBy: string) =>
  ({
    kind: "mate",
    key: projectId,
    projectId,
    bornAt: undefined,
    birth: null,
    intent: undefined,
    placement: {
      appId: "app",
      appName: "Acme",
      kind: "mate",
      mate: { face: "sky", madeBy, standupRequestedBy: null },
    },
    name: projectId,
    automated: false,
    visibility: "open",
  }) as unknown as MenuMate;

const menu = (
  ...mates: ReadonlyArray<MenuMate>
): Pick<MenuTree, "state" | "groups" | "ungrouped"> => ({
  state: "known",
  groups: [
    { id: "app", name: "Acme", createdAt: undefined, hiddenEnvironments: [], members: mates },
  ],
  ungrouped: [],
});

describe("onlyMateMadeBy", () => {
  // witness: apps/web/src/zerops/firstRun.ts | return made.length === 1 && → return made.length >= 1 &&
  it("CDS-FIRSTMATE: Only the first Mate a person made counts as their first; breaks: someone who already works with a Mate is told how Mate works at every new one", () => {
    expect(onlyMateMadeBy(menu(mate("wren", "ada")), "ada", "wren")).toBe(true);
    expect(onlyMateMadeBy(menu(mate("wren", "ada"), mate("fern", "bob")), "ada", "wren")).toBe(
      true,
    );
    expect(onlyMateMadeBy(menu(mate("wren", "ada"), mate("quinn", "ada")), "ada", "wren")).toBe(
      false,
    );
    expect(
      onlyMateMadeBy(
        { ...menu(mate("wren", "ada")), ungrouped: [mate("solo", "ada")] },
        "ada",
        "wren",
      ),
    ).toBe(false);
    expect(onlyMateMadeBy(menu(mate("wren", "bob")), "ada", "wren")).toBe(false);
    expect(onlyMateMadeBy({ ...menu(), state: "loading" }, "ada", "wren")).toBe(false);
  });
});
