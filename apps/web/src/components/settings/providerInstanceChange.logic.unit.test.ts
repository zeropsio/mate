import {
  DEFAULT_SERVER_SETTINGS,
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerSettings,
} from "@t3tools/contracts";
import { applyServerSettingsWrite } from "@t3tools/shared/serverSettingsEdits";
import * as Result from "effect/Result";
import { expect, it } from "vite-plus/test";

import {
  editedRow,
  environmentToPublish,
  type EnvironmentDraftRow,
} from "./providerEnvironment.logic";
import {
  configChange,
  customModelsChange,
  environmentChange,
} from "./providerInstanceChange.logic";

const key = { name: "API_KEY", value: "", sensitive: true, valueRedacted: true };
const region = { name: "REGION", value: "eu", sensitive: false };

// witness: apps/web/src/components/settings/providerInstanceChange.logic.ts | .filter((variable) => variable.valueRedacted !== true && !unchanged(variable)) → .filter((variable) => !unchanged(variable))
it("TI-ENVCHANGE: The variables editor sends only what the person changed: never a stored secret it cannot see, a renamed variable as one gone and one new, and a value taken back before the settings answered; breaks: saving one variable empties a stored key or drops one added in another tab", () => {
  const kept = ["API_KEY"];
  expect(environmentChange([key, region], [key, region])).toBeNull();
  expect(environmentChange([key, { ...region, value: "us" }], [key, region])).toEqual({
    environment: [{ ...region, value: "us" }],
    environmentKept: kept,
  });
  expect(environmentChange([key, { ...region, name: "ZONE" }], [key, region])).toEqual({
    environment: [
      { name: "REGION", remove: true },
      { ...region, name: "ZONE" },
    ],
    environmentKept: kept,
  });
  const sent = [key, { ...region, value: "us" }, { name: "NEW", value: "x", sensitive: false }];
  expect(environmentChange([key, region], [key, region], sent)).toEqual({
    environment: [{ name: "NEW", remove: true }, region],
    environmentKept: kept,
  });
});

/** The variables stored once the editor's rows were saved over `stored`. */
const saved = (
  stored: ReadonlyArray<typeof key | typeof region>,
  rows: ReadonlyArray<EnvironmentDraftRow>,
) => {
  const driver = ProviderDriverKind.make("claudeAgent");
  const instanceId = ProviderInstanceId.make("claude_work");
  const settings: ServerSettings = {
    ...DEFAULT_SERVER_SETTINGS,
    providerInstances: { [instanceId]: { driver, environment: stored } },
  };
  const published = environmentToPublish(rows);
  const change = published === null ? null : environmentChange(published, stored);
  if (change === null) return stored;
  const write = { providerInstance: { kind: "change", instanceId, driver, change } } as const;
  const result = applyServerSettingsWrite(settings, write);
  return Result.isFailure(result)
    ? result.failure.detail
    : result.success.providerInstances[instanceId]?.environment;
};

// witness: apps/web/src/components/settings/providerEnvironment.logic.ts | if (sharedEnvironmentName(rows, elsewhere) !== null) return null; →
it("TI-ENVSECRETKEPT: A stored secret stays through every edit of another variable, also one given the secret's own name; breaks: naming a new variable like a provider's key deletes the key at once", () => {
  const secret = { id: "a", ...key };
  const plain = { id: "b", ...region };
  const added = { id: "c", name: "", value: "", sensitive: true };
  const stored = [key, region];
  for (const rows of [
    [secret, plain, editedRow(added, { name: "MODE" })],
    [secret, editedRow(plain, { name: "ZONE" })],
    [secret],
    [plain, secret],
    [secret, plain, editedRow(added, { name: "API_KEY" })],
    [secret, editedRow(plain, { name: "API_KEY" })],
  ]) {
    expect(saved(stored, rows)).toContainEqual(key);
  }
  expect(environmentToPublish([editedRow(added, { name: "API_KEY" })], ["API_KEY"])).toBeNull();
});

// witness: apps/web/src/components/settings/providerInstanceChange.logic.ts | (secrets.has(name) ? { replaces: true as const } : {}); → ({});
it("TI-ENVREPLACE: A value typed over a stored secret, or its removal, says it is meant for it, and an edit of a variable whose secret the editor has not seen does not; breaks: a provider's key can no longer be changed, or one stored in another tab is overwritten", () => {
  const typed = { name: "API_KEY", value: "new", sensitive: true };
  expect(environmentChange([typed, region], [key, region])).toEqual({
    environment: [{ ...typed, replaces: true }],
    environmentKept: [],
  });
  expect(environmentChange([typed, region], [region])).toEqual({
    environment: [typed],
    environmentKept: [],
  });
  expect(environmentChange([region], [key, region])).toEqual({
    environment: [{ name: "API_KEY", remove: true, replaces: true }],
    environmentKept: [],
  });
  expect(environmentChange([region], [{ ...typed, value: "" }, region])).toEqual({
    environment: [{ name: "API_KEY", remove: true }],
    environmentKept: [],
  });
  expect(
    saved(
      [key, region],
      [
        { id: "a", ...typed },
        { id: "b", ...region },
      ],
    ),
  ).toEqual([typed, region]);
});

// witness: apps/web/src/components/settings/providerInstanceChange.logic.ts | if (environment.length === 0 && !kept.some((name) => sharedNames.has(name))) return null; → if (environment.length === 0) return null;
it("TI-ENVTWINS: Of a stored secret and a plain variable of one name, removing either leaves the other alone; breaks: the removed one comes back or takes the secret with it", () => {
  const twin = { ...region, name: "API_KEY" };
  expect(saved([key, twin], [{ id: "a", ...key }])).toEqual([key]);
  expect(saved([twin, key], [{ id: "a", ...key }])).toEqual([key]);
  expect(saved([key, twin], [{ id: "b", ...twin }])).toEqual([twin]);
});

// witness: apps/web/src/components/settings/providerInstanceChange.logic.ts | .map((key) => [key, after[key] ?? null]), → .map((key) => [key, after[key]]),
it("TI-FORMCHANGE: A coding agent's form sends only the settings and models that changed, one returned to its default as null; breaks: a stale form puts back a setting changed elsewhere", () => {
  expect(
    configChange(
      { homePath: "/a", serverPassword: "••••••", customModels: ["m"] },
      { serverPassword: "••••••", binaryPath: "/bin/x", customModels: ["m"] },
    ),
  ).toEqual({ homePath: null, binaryPath: "/bin/x" });
  const model = (slug: string, name = slug) => ({ slug, name, capabilities: null });
  expect(
    customModelsChange(
      [model("a"), model("b"), model("c")],
      [model("a"), model("c", "See"), model("d")],
    ),
  ).toEqual([
    { slug: "b", model: null },
    { slug: "c", model: { slug: "c", name: "See" } },
    { slug: "d", model: "d" },
  ]);
});
