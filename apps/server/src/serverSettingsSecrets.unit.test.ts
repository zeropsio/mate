import { PROVIDER_DRIVER_SETTINGS, ServerSettings } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import type * as SchemaAST from "effect/SchemaAST";
import { expect, it } from "@effect/vitest";

import { redactServerSettingsForClient } from "./serverSettings.ts";
import { restoreSecretSettings } from "./serverSettingsSecrets.ts";

const decodeSettings = Schema.decodeUnknownSync(ServerSettings);

const stored = decodeSettings({
  providerInstances: {
    opencode_work: {
      driver: "opencode",
      config: { binaryPath: "/opt/opencode", serverPassword: "instance-pass" },
    },
    opencode_open: { driver: "opencode", config: { binaryPath: "/opt/opencode" } },
  },
});

// witness: apps/server/src/serverSettingsSecrets.ts | providerDriverSettingsSchema(driver)?.ast → providerDriverSettingsSchema("codex")?.ast
it("AW2: The settings copy every client receives, operator or watcher alike, shows a set OpenCode server password only as the mask", () => {
  const client = redactServerSettingsForClient(stored);

  expect(Object.values(client.providerInstances).map((instance) => instance.config)).toEqual([
    { binaryPath: "/opt/opencode", serverPassword: "••••••" },
    { binaryPath: "/opt/opencode" },
  ]);
});

// witness: apps/server/src/serverSettingsSecrets.ts | value !== SECRET_SETTING_MASK ? value : → true ? value :
it("AW3: A client that saves the masked OpenCode server password back keeps the stored password, and one that empties it clears it", () => {
  const sent = decodeSettings({
    providerInstances: {
      opencode_work: {
        driver: "opencode",
        config: { binaryPath: "/usr/bin/opencode", serverPassword: "••••••" },
      },
      opencode_open: { driver: "opencode", config: { binaryPath: "/opt/opencode" } },
    },
  });

  const saved = restoreSecretSettings(sent, stored);

  expect(Object.values(saved.providerInstances).map((instance) => instance.config)).toEqual([
    { binaryPath: "/usr/bin/opencode", serverPassword: "instance-pass" },
    { binaryPath: "/opt/opencode" },
  ]);
  const emptied = restoreSecretSettings(
    decodeSettings({
      providerInstances: { opencode_work: { driver: "opencode", config: { serverPassword: "" } } },
    }),
    stored,
  );
  expect(Object.values(emptied.providerInstances).map((instance) => instance.config)).toEqual([
    { serverPassword: "" },
  ]);
});

const CREDENTIAL_NAME =
  /password|passphrase|secret|token|credential|apikey|api_key|privatekey|key$/i;

const holdsText = (ast: SchemaAST.AST): boolean =>
  ast._tag === "String" || (ast._tag === "Union" && ast.types.some(holdsText));

/** Paths of text fields named like a credential that lack the schema's `secret` mark. */
function unmarkedCredentialFields(ast: SchemaAST.AST, path: string): string[] {
  switch (ast._tag) {
    case "Suspend":
      return unmarkedCredentialFields(ast.thunk(), path);
    case "Union":
      return ast.types.flatMap((member) => unmarkedCredentialFields(member, path));
    case "Arrays":
      return [...ast.elements, ...ast.rest].flatMap((item) =>
        unmarkedCredentialFields(item, `${path}[]`),
      );
    case "Objects":
      return [
        ...ast.propertySignatures.flatMap((property) => {
          const name = String(property.name);
          const fieldPath = path ? `${path}.${name}` : name;
          if (holdsText(property.type)) {
            return CREDENTIAL_NAME.test(name) && property.type.context?.annotations?.secret !== true
              ? [fieldPath]
              : [];
          }
          return unmarkedCredentialFields(property.type, fieldPath);
        }),
        ...ast.indexSignatures.flatMap((index) =>
          unmarkedCredentialFields(index.type, `${path}[*]`),
        ),
      ];
    default:
      return [];
  }
}

// witness: packages/contracts/src/settings.ts | Schema.annotateKey({ secret: true }), → Schema.annotateKey({}),
it("AW4: Every server settings field named like a credential, a coding agent's config included, carries the schema's secret mark, and a field added without it is refused", () => {
  expect(unmarkedCredentialFields(ServerSettings.ast, "")).toEqual([]);
  for (const [driver, schema] of Object.entries(PROVIDER_DRIVER_SETTINGS))
    expect(unmarkedCredentialFields(schema.ast, driver)).toEqual([]);

  const withNewField = Schema.Struct({
    ...ServerSettings.fields,
    observability: Schema.Struct({ ingestToken: Schema.String }),
  });
  expect(unmarkedCredentialFields(withNewField.ast, "")).toEqual(["observability.ingestToken"]);
});

const withUnknownDriver = decodeSettings({
  providerInstances: {
    future_work: {
      driver: "futurecode",
      config: { endpoint: "https://x.test", apiToken: "tok-123" },
    },
    claude_env: {
      driver: "claudeAgent",
      environment: [{ name: "ANTHROPIC_API_KEY", value: "sk-dummy-456" }],
    },
  },
});

// witness: apps/server/src/serverSettingsSecrets.ts | if (instance.config === undefined || driverConfigAst(instance.driver) !== undefined) continue; → if (true) continue;
it("AW-WITHHELD: The settings copy a client receives carries no config of a driver this build does not know and no value of an environment variable saved without its sensitive flag, and a save without that config keeps it; breaks: a Read-only colleague reads a provider credential from the settings feed", () => {
  const client = redactServerSettingsForClient(withUnknownDriver);
  const instances = Object.values(client.providerInstances);
  expect(instances.map((instance) => instance.config)).toEqual([undefined, undefined]);
  expect(JSON.stringify(client)).not.toContain("tok-123");
  expect(JSON.stringify(client)).not.toContain("sk-dummy-456");

  const saved = restoreSecretSettings(client, withUnknownDriver);
  expect(Object.values(saved.providerInstances)[0]?.config).toEqual({
    endpoint: "https://x.test",
    apiToken: "tok-123",
  });
});
