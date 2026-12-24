import type { ServerProvider, ServerProviderModel } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { crewRunsAt } from "./crewRunsOn.ts";

const model = (
  slug: string,
  levels: ReadonlyArray<string>,
  startsOn: string | null,
  isDefault: boolean,
): ServerProviderModel => ({
  slug,
  name: slug,
  isCustom: false,
  isDefault,
  capabilities: {
    optionDescriptors: [
      {
        id: "effort",
        label: "Effort",
        type: "select",
        options: levels.map((id) => ({
          id,
          label: id,
          ...(id === startsOn ? { isDefault: true } : {}),
        })),
      },
    ],
  },
});

const LOGIN = "claude";
const providers = [
  {
    instanceId: LOGIN,
    models: [
      model("small", ["low", "medium"], "medium", false),
      model("large", ["medium", "high"], "high", true),
      model("plain", [], null, false),
    ],
  },
] as unknown as ReadonlyArray<ServerProvider>;

// witness: packages/client-runtime/src/zerops/crew/crewRunsOn.ts |     crewEffortOptions(providers, runsOn.login, model).find((option) => option.isDefault)?.id ?? →     crewEffortOptions(providers, runsOn.login, model)[0]?.id ??
it("CA-RUNSAT: A crewmate runs at its own model and level, else at its login's default model and the level that model starts on, and at no level where its model has none; breaks: a crew left on its defaults says no level or a wrong one, under its names and on hover", () => {
  const at = (own: string | null, effort: string | null) => {
    const runs = crewRunsAt(providers, { login: LOGIN, model: own, effort });
    return [runs.model, runs.effort];
  };
  expect([at("small", "low"), at("small", null), at(null, null), at("plain", null)]).toEqual([
    ["small", "low"],
    ["small", "medium"],
    ["large", "high"],
    ["plain", null],
  ]);
});
