import { expect, it } from "vite-plus/test";

import { environmentChange } from "./providerEnvironment.logic";
import { configChange, customModelsChange } from "./providerInstanceChange.logic";

const key = { name: "API_KEY", value: "", sensitive: true, valueRedacted: true };
const region = { name: "REGION", value: "eu", sensitive: false };

// witness: apps/web/src/components/settings/providerEnvironment.logic.ts | .filter((variable) => variable.valueRedacted !== true && !unchanged(variable)) → .filter((variable) => !unchanged(variable))
it("SE-ENVCHANGE: The variables editor sends only what the person changed: never a stored secret it cannot see, a renamed variable as one gone and one new, and a value taken back before the settings answered; breaks: saving one variable empties a stored key or drops one added in another tab", () => {
  expect(environmentChange([key, { ...region, value: "us" }], [key, region])).toEqual([
    { ...region, value: "us" },
  ]);
  expect(environmentChange([key, { ...region, name: "ZONE" }], [key, region])).toEqual([
    { name: "REGION", remove: true },
    { ...region, name: "ZONE" },
  ]);
  const sent = [key, { ...region, value: "us" }, { name: "NEW", value: "x", sensitive: false }];
  expect(environmentChange([key, region], [key, region], sent)).toEqual([
    { name: "NEW", remove: true },
    region,
  ]);
});

// witness: apps/web/src/components/settings/providerInstanceChange.logic.ts | .map((key) => [key, after[key] ?? null]), → .map((key) => [key, after[key]]),
it("SE-FORMCHANGE: A coding agent's form sends only the settings and models that changed, one returned to its default as null; breaks: a stale form puts back a setting changed elsewhere", () => {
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
