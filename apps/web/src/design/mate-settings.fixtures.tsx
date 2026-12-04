import type { ZeropsMateFace } from "@t3tools/client-runtime/zerops";
import type { ZeropsAgentAuthSnapshot } from "@t3tools/contracts";
import type { ComponentProps } from "react";

import { McpPanelBody } from "~/components/mcp/McpPanel";
import { PersonaPanelBody } from "~/components/persona/PersonaPanel";
import { Button } from "~/components/ui/button";
import { Row } from "~/components/ui/row";
import { MateAutomatedMark } from "~/components/zerops/MateAutomatedMark";
import { ZeropsAgentAuthCard } from "~/components/zerops/ZeropsAgentAuthCard";
import { MateFace } from "~/components/zerops/primitives/MateFace";
import { MateIdentitySheet } from "~/components/zerops/project/MateIdentitySheet";
import { MateSettingsLink, type MateSettings } from "~/components/zerops/project/MateSettings";
import { MateSettingsPanel } from "~/components/zerops/project/MateSettingsConfiguration";
import { MateCard } from "~/components/zerops/system/MateCard";
import { mcpFixtures } from "./mcp.fixtures";
import { personaFixtures } from "./persona.fixtures";

type Props = ComponentProps<typeof MateSettings>;
const name = "Wren";
const face: ZeropsMateFace = { tint: "sky", shape: "pick" };
const ignore = () => {};
const projectId = "field-notes-wren";
const connectedAgents: ZeropsAgentAuthSnapshot = {
  available: true,
  agents: [
    {
      agentId: "claude-code",
      credPresent: true,
      flagOAuth: true,
      flagToken: false,
      providerAuth: "unknown",
      state: "authorized",
    },
    ...(["codex", "antigravity", "grok", "cursor"] as const).map((agentId) => ({
      agentId,
      credPresent: false,
      flagOAuth: false,
      flagToken: false,
      providerAuth: "unknown" as const,
      state: "not-authorized" as const,
    })),
  ],
};
const toolList = mcpFixtures.list.state.list;
const mateTools = {
  ...mcpFixtures.list,
  driver: null,
  mateName: name,
  state: {
    ...mcpFixtures.list.state,
    list: {
      ...toolList,
      // The Mate-wide list has configuration state without a conversation's live status.
      servers: toolList.servers.map((server) => ({
        ...server,
        agents: server.agents.map(({ driver, state }) => ({
          driver,
          state: state === "disabled" ? ("disabled" as const) : ("configured" as const),
        })),
      })),
    },
  },
} satisfies ComponentProps<typeof McpPanelBody>;

function mateFixture({
  automated = false,
  waiting = false,
  connecting = false,
  restartFailure,
}: {
  readonly automated?: boolean;
  readonly waiting?: boolean;
  readonly connecting?: boolean;
  readonly restartFailure?: string;
} = {}): Props {
  const status = waiting
    ? "Restarting stopped: waiting for you to continue"
    : connecting
      ? `Connecting to ${name}…`
      : "Ready";
  return {
    actions: {
      lifecycle: waiting
        ? [
            { id: "continue-restart", label: "Continue", onSelect: ignore },
            { id: "end-restart", label: "End", onSelect: ignore, variant: "destructive" },
          ]
        : [
            { id: "restart", label: "Restart", onSelect: ignore },
            { id: "stop", label: "Stop", onSelect: ignore },
          ],
      identity: { id: "identity", label: "Name and face", onSelect: ignore },
      projectChange: {
        id: "move",
        label: "Change project or role",
        onSelect: ignore,
        ...(waiting ? { disabled: true, why: "Finish or end the current restart first." } : {}),
      },
      handOver: automated
        ? undefined
        : { id: "assign", label: "Hand over this Mate", onSelect: ignore },
      access: true,
      platform: false,
      leave: { id: "leave", label: "Leave the project", onSelect: ignore },
      deletion: {
        id: "delete",
        label: `Delete ${name}…`,
        variant: "destructive",
        onSelect: ignore,
      },
      notifications: automated ? undefined : { enabled: true, toggle: ignore },
    },
    agents: automated ? (
      <MateSettingsLink
        line={`${name} runs on your organization's API key. Nobody signs in to it.`}
        render={<a href="?setup=automation" />}
        title="Automation settings"
      />
    ) : connecting ? (
      <Row line={status} lineWraps setting size="sm" title="Sign-ins" />
    ) : (
      <ZeropsAgentAuthCard
        density="compact"
        onCancel={ignore}
        onSignIn={ignore}
        snapshot={connectedAgents}
      />
    ),
    configuration: (
      <>
        <MateSettingsPanel kind="persona" line={connecting ? status : "Default"} name={name}>
          {connecting ? null : <PersonaPanelBody {...personaFixtures.default} mate={name} />}
        </MateSettingsPanel>
        <MateSettingsPanel
          kind="mcp"
          line={connecting ? status : `${mateTools.state.list.servers.length} tools`}
          name={name}
        >
          {connecting ? null : <McpPanelBody {...mateTools} />}
        </MateSettingsPanel>
      </>
    ),
    project: { name: "Field Notes", role: "Dev" },
    access: (
      <MateSettingsLink
        line="3 people · In People and access"
        render={<a href={`?setup=people#access-${projectId}`} />}
        title="Who has access"
      />
    ),
    renderHeader: (actions) => (
      <MateCard
        actions={actions}
        face={<MateFace {...face} size={64} state={connecting ? "waking" : "idle"} />}
        mark={automated ? <MateAutomatedMark /> : undefined}
        name={name}
        onOpen={undefined}
        reading={{ text: status, tone: waiting ? "failed" : "muted", lift: undefined }}
        time={null}
        wrapLine
      />
    ),
    workspace: {
      ...(restartFailure === undefined ? {} : { restartFailure }),
      server: connecting
        ? { title: "Server", line: status }
        : {
            title: "Server 0.16.456",
            line: waiting || automated ? "Up to date" : "0.16.457 is available",
            control:
              waiting || automated ? undefined : (
                <Button size="sm" variant="secondary">
                  Update
                </Button>
              ),
          },
      addresses: ignore,
      vault: { open: ignore, count: 4 },
      platformUrl: "https://example.test/field-notes-wren",
      services: 2,
    },
  };
}

const own = mateFixture();
export const mateSettingsFixtures = {
  "own-mate": { kind: "arrival", initial: mateFixture({ connecting: true }), props: own } as const,
  "automated-mate": mateFixture({ automated: true }),
  "operation-waiting": mateFixture({ waiting: true }),
  "restart-failed": mateFixture({ restartFailure: "The container did not come back." }),
  "not-connected": mateFixture({ connecting: true }),
  "name-and-face": {
    ...own,
    dialogs: (
      <MateIdentitySheet
        face={{ value: face, change: ignore, error: null }}
        name={name}
        onClose={ignore}
        pending={false}
        rename={{
          validate: (value) => (value === "" ? "Enter a name." : undefined),
          change: ignore,
          error: null,
        }}
      />
    ),
  },
};
