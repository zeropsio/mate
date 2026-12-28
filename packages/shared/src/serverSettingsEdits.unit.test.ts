import {
  DEFAULT_SERVER_SETTINGS,
  ProjectId,
  type ProjectScript,
  ProviderDriverKind,
  type ProviderInstanceConfig,
  type ProviderInstanceEdit,
  ProviderInstanceId,
  type ServerSettings,
  type ServerSettingsWrite,
} from "@t3tools/contracts";
import * as Result from "effect/Result";
import { expect, it } from "vite-plus/test";

import { applyServerSettingsWrite } from "./serverSettingsEdits.ts";

const CODEX = ProviderDriverKind.make("codex");
const CLAUDE = ProviderDriverKind.make("claudeAgent");
const id = (value: string) => ProviderInstanceId.make(value);

const holding = (providerInstances: Record<string, ProviderInstanceConfig>): ServerSettings => ({
  ...DEFAULT_SERVER_SETTINGS,
  providerInstances: providerInstances as ServerSettings["providerInstances"],
});

const refusal = (settings: ServerSettings, write: ServerSettingsWrite) => {
  const result = applyServerSettingsWrite(settings, write);
  return Result.isFailure(result) ? result.failure.detail : null;
};

const written = (settings: ServerSettings, ...writes: ReadonlyArray<ServerSettingsWrite>) =>
  writes.reduce((current, write) => {
    expect(refusal(current, write)).toBeNull();
    return Result.getOrThrow(applyServerSettingsWrite(current, write));
  }, settings);

const agents = (settings: ServerSettings, ...edits: ReadonlyArray<ProviderInstanceEdit>) =>
  written(settings, ...edits.map((providerInstance) => ({ providerInstance }))).providerInstances;

const work: ProviderInstanceConfig = {
  driver: CLAUDE,
  displayName: "Work",
  environment: [
    { name: "ANTHROPIC_API_KEY", value: "", sensitive: true, valueRedacted: true },
    { name: "REGION", value: "eu", sensitive: false },
  ],
  config: { homePath: "/work", customModels: ["mine"] },
};

// witness: packages/shared/src/serverSettingsEdits.ts | return Result.succeed({ ...instances, [instanceId]: edit.instance }); → return Result.succeed({ [instanceId]: edit.instance });
it("SH-ADD: Adding a coding agent keeps every one the settings hold; breaks: an agent added in another tab or by a sign-in disappears with its key", () => {
  const added = agents(
    holding({ claude_work: work }),
    { kind: "add", instanceId: id("codex_a"), instance: { driver: CODEX } },
    { kind: "add", instanceId: id("codex_b"), instance: { driver: CODEX } },
  );
  expect(added).toEqual({
    claude_work: work,
    codex_a: { driver: CODEX },
    codex_b: { driver: CODEX },
  });
});

// witness: packages/shared/src/serverSettingsEdits.ts | if (change === undefined) return [variable]; → if (change === undefined) return [];
it("SH-CHANGE: A change of one field, variable, setting or model keeps the agent's others, and a renamed variable keeps its place; breaks: two people editing one agent drop each other's key or model", () => {
  const change = (value: Extract<ProviderInstanceEdit, { kind: "change" }>["change"]) =>
    ({ kind: "change", instanceId: id("claude_work"), driver: CLAUDE, change: value }) as const;
  const changed = agents(
    holding({ claude_work: work }),
    change({ displayName: null }),
    change({ accentColor: "#ff0000" }),
    change({ config: { homePath: null, launchArgs: "--x" } }),
    change({ customModels: [{ slug: "other", model: "other" }] }),
    change({
      environment: [
        { name: "ANTHROPIC_API_KEY", remove: true },
        { name: "ANTHROPIC_AUTH_TOKEN", value: "new", sensitive: true },
      ],
    }),
  );
  expect(changed).toEqual({
    claude_work: {
      driver: CLAUDE,
      accentColor: "#ff0000",
      environment: [
        { name: "ANTHROPIC_AUTH_TOKEN", value: "new", sensitive: true },
        { name: "REGION", value: "eu", sensitive: false },
      ],
      config: { launchArgs: "--x", customModels: ["mine", "other"] },
    },
  });
});

// witness: packages/shared/src/serverSettingsEdits.ts | kept.has(entry.name) || unseen(entry) → unseen(entry)
it("SH-KEPT: A secret an edit says it kept is refused a new value or a removal, stands alone under its name, and is not brought back once gone; breaks: an edit of another variable replaces a key its editor never saw", () => {
  const [secret, region] = work.environment!;
  const change = (value: Extract<ProviderInstanceEdit, { kind: "change" }>["change"]) =>
    ({
      kind: "change",
      instanceId: id("claude_work"),
      driver: CLAUDE,
      change: { environmentKept: [secret!.name], ...value },
    }) as const;
  const settings = holding({ claude_work: work });
  for (const taken of [
    { name: secret!.name, value: "", sensitive: true, replaces: true as const },
    { name: secret!.name, remove: true as const, replaces: true as const },
  ]) {
    expect(refusal(settings, { providerInstance: change({ environment: [taken] }) })).toBe(
      "ANTHROPIC_API_KEY is already stored as a secret. Use another name.",
    );
  }
  const after = (environment: ProviderInstanceConfig["environment"]) =>
    agents(holding({ claude_work: { ...work, environment: environment! } }), change({}))[
      id("claude_work")
    ]?.environment;
  expect(after([{ ...region!, name: secret!.name }, secret!, region!])).toEqual([secret, region]);
  expect(after([region!])).toEqual([region]);
});

// witness: packages/shared/src/serverSettingsEdits.ts | "remove" in entry || !entry.sensitive || entry.value !== "" || !unseen(entry) → "remove" in entry || true
it("SH-UNSEEN: A new variable named like a secret stored meanwhile, or a removal of its blank row, leaves it: refused from an editor that says what it kept, passed over from an older one, while a value said to replace it does; breaks: a key saved in another tab is deleted by naming a variable", () => {
  const [secret, region] = work.environment!;
  const change = (
    value: Partial<NonNullable<ProviderInstanceEdit & { kind: "change" }>["change"]>,
  ) => ({ kind: "change", instanceId: id("claude_work"), driver: CLAUDE, change: value }) as const;
  const settings = holding({ claude_work: work });
  const blank = { name: secret!.name, value: "", sensitive: true };
  const moved = { ...region!, value: "us" };
  expect(
    refusal(settings, { providerInstance: change({ environment: [blank], environmentKept: [] }) }),
  ).toBe("ANTHROPIC_API_KEY is already stored as a secret. Use another name.");
  expect(
    agents(settings, change({ environment: [blank, moved] }))[id("claude_work")]?.environment,
  ).toEqual([secret, moved]);
  expect(
    refusal(settings, {
      providerInstance: change({
        environment: [{ name: secret!.name, remove: true }],
        environmentKept: [],
      }),
    }),
  ).toBe("ANTHROPIC_API_KEY was stored as a secret meanwhile, so it was not removed.");
  const typed = { ...blank, value: "new" };
  expect(
    agents(settings, change({ environment: [{ ...typed, replaces: true }], environmentKept: [] }))[
      id("claude_work")
    ]?.environment,
  ).toEqual([typed, region]);
});

// witness: packages/shared/src/serverSettingsEdits.ts | ? defaultProviderInstanceConfig(edit.driver) → ? undefined
it("SH-DEFAULT: A built-in agent with no entry takes its first change, and a driver this build does not know keeps its settings; breaks: turning off a built-in agent is refused, or a fork's agent loses its settings", () => {
  const future = {
    driver: ProviderDriverKind.make("futurecode"),
    config: { endpoint: "https://x.test", apiToken: "tok" },
  };
  const changed = agents(
    holding({ future_work: future }),
    { kind: "change", instanceId: id("codex"), driver: CODEX, change: { enabled: false } },
    {
      kind: "change",
      instanceId: id("future_work"),
      driver: future.driver,
      change: { enabled: false },
    },
  );
  expect(changed[id("codex")]).toMatchObject({ driver: "codex", enabled: false });
  expect(changed[id("future_work")]).toEqual({ ...future, enabled: false });
});

// witness: packages/shared/src/serverSettingsEdits.ts | if (isOtherDriversDefaultId(instanceId, edit.instance.driver)) → if (false)
it("SH-REFUSED: An ID that is taken or another agent's own, and an edit of an agent removed or replaced meanwhile, are refused, while removing a removed one is done; breaks: a stale page overwrites, revives or deletes somebody else's agent", () => {
  const settings = holding({ team: work });
  const refused = (providerInstance: ProviderInstanceEdit) =>
    refusal(settings, { providerInstance });
  const codex = { driver: CODEX };
  expect([
    refused({ kind: "add", instanceId: id("team"), instance: codex }),
    refused({ kind: "add", instanceId: id("claudeAgent"), instance: codex }),
    refused({ kind: "change", instanceId: id("gone"), driver: CODEX, change: { enabled: true } }),
    refused({ kind: "change", instanceId: id("team"), driver: CODEX, change: { enabled: true } }),
    refused({ kind: "remove", instanceId: id("team"), driver: CODEX }),
    refused({ kind: "remove", instanceId: id("gone"), driver: CODEX }),
  ]).toEqual([
    "A coding agent with the ID 'team' already exists.",
    "The ID 'claudeAgent' belongs to another coding agent.",
    "This coding agent was removed.",
    "Another coding agent has the ID 'team' now.",
    "Another coding agent has the ID 'team' now.",
    null,
  ]);
});

// witness: packages/shared/src/serverSettingsEdits.ts | : Result.succeed([...scripts, script]); → : Result.succeed([...projectScripts, script]);
it("SH-ACTION: Adding, changing or deleting a project's action keeps the others the settings hold, and starts from the project's own while they hold none; breaks: an action added in another tab disappears", () => {
  const projectId = ProjectId.make("project-1");
  const script = (scriptId: string, command = scriptId): ProjectScript => ({
    id: scriptId,
    name: scriptId,
    command,
    icon: "play",
  });
  const edit = (
    value: Extract<ServerSettingsWrite, { projectScript: unknown }>["projectScript"]["edit"],
  ) => ({ projectScript: { projectId, projectScripts: [script("own")], edit: value } });
  const settings = written(
    DEFAULT_SERVER_SETTINGS,
    edit({ kind: "add", script: script("test") }),
    edit({ kind: "add", script: script("lint") }),
    edit({ kind: "change", script: script("test", "vp test") }),
    edit({ kind: "remove", scriptId: "own" }),
  );
  expect(settings.projectScriptOverrides[projectId]).toEqual([
    script("test", "vp test"),
    script("lint"),
  ]);
  expect(refusal(settings, edit({ kind: "add", script: script("lint") }))).toContain("just added");
  expect(refusal(settings, edit({ kind: "change", script: script("own") }))).toBe(
    "This action was deleted.",
  );
});
