import {
  ProviderDriverKind,
  type ServerProvider,
  type ServerProviderModel,
} from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { crewRunsAt, crewRunsSaid, type CrewRunsOnMark } from "./crewRunsOn.ts";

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

// witness: packages/client-runtime/src/zerops/crew/crewRunsOn.ts |     const apart = underNames && efforts.length > 1; →     const apart = models.length > 1;
it("CA-RUNSSAID: A crew's line names each of its agents once with every model it runs, and with how hard they think where all on it think alike; where they don't, that stands under their names, or beside the models where names have no room; breaks: a card says one crewmate's model or effort for everybody, or leaves out that they differ", () => {
  const on = (agent: string, name: string, effort: string | null): CrewRunsOnMark => ({
    driver: ProviderDriverKind.make(agent),
    words: name,
    name,
    model: name,
    note: name,
    effort,
  });
  const said = (underNames: boolean, ...marks: ReadonlyArray<CrewRunsOnMark | undefined>) =>
    crewRunsSaid(marks, underNames).map(({ words, apart }) => [words, apart]);
  const high = on("codex", "Astra", "High");
  const low = on("codex", "Astra", "Low");
  const opus = on("claudeAgent", "Opus", "High");
  const sonnet = on("claudeAgent", "Sonnet", "High");
  const deep = on("claudeAgent", "Opus", "Max");
  const plain = on("grok", "Fast", null);
  expect({
    alike: said(true, high, high),
    efforts: said(true, high, low),
    noRoom: said(false, high, low, high),
    models: said(true, opus, sonnet),
    modelsApart: said(true, deep, sonnet),
    modelsNoRoom: said(false, deep, sonnet),
    agents: said(true, plain, high, plain, high),
    unknown: said(true, undefined, high),
    nobody: said(true),
  }).toEqual({
    alike: [["Astra · High", false]],
    efforts: [["Astra", true]],
    noRoom: [["Astra · High, Low", false]],
    models: [["Opus, Sonnet · High", false]],
    modelsApart: [["Opus, Sonnet", true]],
    modelsNoRoom: [["Opus, Sonnet · Max, High", false]],
    agents: [
      ["Fast", false],
      ["Astra · High", false],
    ],
    unknown: [["Astra · High", false]],
    nobody: [],
  });
});
