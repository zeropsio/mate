import { EnvironmentId, type ZeropsAgentId } from "@t3tools/contracts";
import type { MateTintId } from "@t3tools/shared/brand";

import type {
  CodingAgentMate,
  CodingAgentMates,
} from "~/components/settings/codingAgentMates.logic";

/** As the agents' own names stand. */
const AGENT_NAMES: Readonly<Record<ZeropsAgentId, string>> = {
  "claude-code": "Claude Code",
  codex: "Codex",
  antigravity: "Antigravity",
  grok: "Grok Build",
};

const mate = (
  key: string,
  project: string | undefined,
  name: string,
  tint: MateTintId,
  agent: ZeropsAgentId | undefined = "claude-code",
): CodingAgentMate => ({
  kind: "mate",
  environmentId: EnvironmentId.make(`environment-${key}`),
  projectId: key,
  project,
  name,
  tint,
  shape: "squircle",
  chief: false,
  agent: agent === undefined ? undefined : { id: agent, name: AGENT_NAMES[agent] },
  moreAgents: 0,
  asleep: false,
  automated: false,
  signIn: null,
});

const waiting = (mate: CodingAgentMate): CodingAgentMate => ({
  ...mate,
  agent: undefined,
  signIn: {
    to: "/group/$groupId/settings",
    params: { groupId: "northwind" },
    search: { tab: "mates", mate: mate.projectId },
  },
});

const WAITING = [
  waiting(mate("museum", "Museum guide", "Pip", "olive")),
  waiting(mate("tea", "Tea room", "Wren", "violet")),
];

const SIGNED_IN: ReadonlyArray<CodingAgentMate> = [
  { ...mate("chief", undefined, "Chief", "slate"), chief: true },
  { ...mate("atlas", "Atlas", "Fen", "slate"), moreAgents: 1 },
  mate("choir", "Choir site", "Ada", "rose"),
  mate("ferry", "Ferry times", "Odin", "amber", "codex"),
  mate("plant", "Plant shop", "Lark", "sky", "grok"),
  { ...mate("recipe", "Recipe box", "Moss", "coral"), asleep: true },
  {
    ...mate("bike", "Bike rental", "Bo", "sand", undefined),
    agent: { id: "opencode", name: "OpenCode" },
    automated: true,
  },
];

export const SOME_WAITING: CodingAgentMates = {
  kind: "found",
  waiting: WAITING,
  signedIn: SIGNED_IN,
};

export const NONE_WAITING: CodingAgentMates = {
  kind: "found",
  waiting: [],
  signedIn: SIGNED_IN,
};

export const ONE_MATE: CodingAgentMates = {
  kind: "found",
  waiting: [],
  signedIn: [mate("plant", "Plant shop", "Lark", "sky")],
};

export const LONG_MATE_NAMES: CodingAgentMates = {
  kind: "found",
  waiting: [
    waiting(
      mate(
        "garden",
        "The Northwind community allotment garden and seed exchange",
        "Bartholomew",
        "olive",
      ),
    ),
  ],
  signedIn: [
    mate(
      "ferry",
      "Ferry times and harbour crossings for the whole archipelago",
      "Odin",
      "amber",
      "antigravity",
    ),
  ],
};

/** A computer of the person's own, in development, beside a Mate. */
export const WITH_DEVICE: CodingAgentMates = {
  kind: "found",
  waiting: [],
  signedIn: [
    mate("plant", "Plant shop", "Lark", "sky"),
    { kind: "device", environmentId: EnvironmentId.make("environment-local"), label: "This Mac" },
  ],
};

export const EMPTY: CodingAgentMates = { kind: "found", waiting: [], signedIn: [] };

export const FINDING: CodingAgentMates = { kind: "finding" };

/** A Mate's coding agents while the app dials it. */
export const DIALED = EnvironmentId.make("environment-ferry");
