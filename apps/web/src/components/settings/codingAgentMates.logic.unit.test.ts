import { EnvironmentId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import type { ZeropsMateDirectory, ZeropsMateIdentity } from "../../zerops/mateIdentities";
import { codingAgentMates } from "./codingAgentMates.logic";

const mate = (projectId: string, name: string, project: string): ZeropsMateIdentity => ({
  projectId,
  name,
  tint: "olive",
  shape: "squircle",
  project,
  projectUrl: "",
  connected: false,
});

const own = { mine: true, up: true, automated: false } as const;

// witness: apps/web/src/components/settings/codingAgentMates.logic.ts | if (!waits && row?.mine !== true && !linked.has(environmentId)) continue; → if (false) continue;
it("TI-AGENTS-PAGE: Coding agents lists first the person's own Mates that wait for their sign-in, then their other Mates and any this app is connected to, by project; breaks: it lists every Mate in the organization, colleagues' included, none of which leads anywhere to set up", () => {
  const directory: ZeropsMateDirectory = new Map([
    [EnvironmentId.make("a"), mate("lark", "Lark", "Plant shop")],
    [EnvironmentId.make("b"), mate("wren", "Wren", "Tea room")],
    [EnvironmentId.make("c"), mate("fen", "Fen", "Atlas")],
    [EnvironmentId.make("d"), mate("sol", "Sol", "Clinic intake")],
    [EnvironmentId.make("e"), mate("juno", "Juno", "Harbor")],
    [EnvironmentId.make("f"), null],
  ]);
  const found = codingAgentMates({
    isReady: true,
    directory,
    signIns: { wren: true },
    rows: {
      lark: own,
      wren: own,
      fen: own,
      sol: { ...own, mine: false },
      juno: { ...own, mine: false },
    },
    agents: { lark: ["codex"] },
    groups: [],
    connected: [{ environmentId: EnvironmentId.make("e"), label: "juno.example" }],
  });
  const names = (
    places: ReadonlyArray<{ readonly kind: string; readonly environmentId: string }>,
  ) => places.map(({ environmentId }) => environmentId);
  expect(
    found.kind === "found" ? [names(found.waiting), names(found.signedIn)] : found.kind,
  ).toEqual([["b"], ["c", "e", "a"]]);
});
