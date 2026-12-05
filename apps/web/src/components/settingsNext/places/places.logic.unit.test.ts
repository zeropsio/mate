import { placeLine } from "@t3tools/client-runtime/zerops/work/placeLine";
import { expect, it } from "vite-plus/test";

import type { PlaceLine } from "~/components/zerops/projects/projectCard.logic";
import { settingsPlaceRow } from "./places.logic";

const reader = { kind: "settings", canAdd: false } as const;

const production: PlaceLine = {
  kind: "production",
  name: "prod",
  projectId: "production",
  dot: "running",
  words: ["Running"],
  trouble: false,
  addresses: [],
};

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | withheld ?? standing?.text ?? line.words.join(" · ") → withheld ?? line.words.join(" · ")
it("SNL1: Settings renders Production and Stage standing in the place owner's words.", () => {
  const running = placeLine(
    {
      kind: "production",
      addresses: [],
      standing: { chip: { state: "ok", version: "v1.2.0" }, since: "5 Dec, 16:00" },
    },
    reader,
  );
  expect(
    settingsPlaceRow(production, { projectId: "zerops-production", standing: running }).text,
  ).toBe("runs v1.2.0 · since 5 Dec, 16:00");

  const recovering = placeLine(
    {
      kind: "production",
      addresses: [],
      standing: { chip: { state: "down" }, inFlight: "v1.3.0", progress: "step 1 of 2" },
    },
    reader,
  );
  expect(
    settingsPlaceRow(production, { projectId: "zerops-production", standing: recovering }),
  ).toMatchObject({ text: "Down", reason: "v1.3.0 goes live · step 1 of 2" });

  const staged = placeLine({ kind: "stage", addresses: [], standing: { kind: "setup" } }, reader);
  const stage = { ...production, kind: "stage", words: ["Not deployed yet"] } as const;
  expect(settingsPlaceRow(stage, { projectId: undefined, standing: staged }).text).toBe(
    "being set up",
  );
});
