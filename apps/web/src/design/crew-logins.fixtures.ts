/**
 * Signed-in logins a crewmate may run on, as a Mate's config lists its coding agents: the crew
 * harnesses' agent list, so a face wears its agent's mark and Runs on names the agent, its model
 * and its effort. Fixtures only.
 */
import {
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
  type ServerProviderModel,
} from "@t3tools/contracts";

/** A signed-in login with its models, each offering an effort. */
export function crewLogin(
  id: string,
  driver: string,
  name: string,
  models: ReadonlyArray<readonly [string, string]>,
): ServerProvider {
  return {
    instanceId: ProviderInstanceId.make(id),
    driver: ProviderDriverKind.make(driver),
    displayName: name,
    enabled: true,
    installed: true,
    version: null,
    status: "ready",
    auth: { status: "authenticated" },
    checkedAt: "2026-11-25T07:00:00.000Z",
    threadProfile: { tools: true, reportsSpend: true },
    models: models.map(([slug, model]): ServerProviderModel => ({
      slug,
      name: model,
      isCustom: false,
      capabilities: {
        optionDescriptors: [
          {
            id: "effort",
            label: "Reasoning",
            type: "select",
            options: [
              { id: "medium", label: "Medium", isDefault: true },
              { id: "high", label: "High" },
              { id: "max", label: "Max" },
            ],
          },
        ],
      },
    })),
    slashCommands: [],
    skills: [],
  };
}

/** Claude Code and Codex, as the final prototype names their models. */
export const CREW_AGENTS: ReadonlyArray<ServerProvider> = [
  crewLogin("claudeAgent", "claudeAgent", "Claude Code", [
    ["claude-opus-5-5", "Opus 5.5"],
    ["claude-sonnet-5-5", "Sonnet 5.5"],
  ]),
  crewLogin("codex", "codex", "Codex", [["gpt-6", "GPT-6"]]),
];
