import { EnvironmentId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import type { ZeropsMateDirectory, ZeropsMateIdentity } from "../../zerops/mateIdentities";
import { matesWithoutOpenMate } from "./NoOpenMate.logic";

const mate = (projectId: string, name: string): ZeropsMateIdentity => ({
  projectId,
  name,
  tint: "olive",
  shape: "squircle",
  project: "Shop",
  projectUrl: "",
  connected: false,
});

// witness: apps/web/src/components/settings/NoOpenMate.logic.ts | if (input.signIns[mate.projectId] !== true) continue; → if (false) continue;
it("TI-AGENTS-PAGE: With no Mate open, the agents page lists only the person's own Mates that wait for their sign-in, by name; breaks: it lists every Mate in the organization, colleagues' included, none of which leads anywhere to set up", () => {
  const directory: ZeropsMateDirectory = new Map([
    [EnvironmentId.make("a"), mate("lark", "Lark")],
    [EnvironmentId.make("b"), mate("wren", "Wren")],
    [EnvironmentId.make("c"), mate("fen", "Fen")],
    [EnvironmentId.make("d"), null],
  ]);
  const state = matesWithoutOpenMate({
    isReady: true,
    phases: ["connected"],
    directory,
    signIns: { lark: true, fen: true },
  });
  expect(state.kind === "open" ? state.mates.map(({ name }) => name) : state.kind).toEqual([
    "Fen",
    "Lark",
  ]);
});
