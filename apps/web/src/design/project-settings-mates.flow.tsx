import type { ComponentProps } from "react";

import { SettingsPlatformLink } from "~/components/settingsNext/SettingsPlatformLink";
import {
  AutomatedMates,
  AutomationSettingsLink,
} from "~/components/settingsNext/mates/AutomatedMates";
import type { MateChip } from "~/components/settingsNext/mates/mates.logic";
import {
  AddMateButton,
  MateSettingRow,
  MateSettingsSection,
  MatesView,
  SettingsMateRow,
  type MateFaceReading,
  type MatesViewProps,
} from "~/components/settingsNext/mates/MatesView";
import { ValuesDoor, ValuesVault } from "~/components/settingsNext/values/ValuesVault";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Page } from "~/components/ui/page";
import { Section } from "~/components/ui/section";
import { AgentSettingsRow } from "~/components/zerops/AgentSettingsRow";
import { OpenCodeAgentRow } from "~/components/zerops/OpenCodeAgentKeys";
import {
  ZeropsAgentAuthCard,
  type AgentSettingsActions,
} from "~/components/zerops/ZeropsAgentAuthCard";
import { Crumbs } from "~/components/zerops/system/Crumbs";

import { defineFlow } from "./mount";
import {
  agentColleague,
  agentRowStates,
  agentViewer,
  amosAgents,
  automatedKey,
  automatedMateRow,
  mateAgents,
  stoppedWork,
} from "./project-settings-mates.fixtures";
import states from "./project-settings-mates.states";

const amos: MateFaceReading = { tint: "rose", state: "idle" };
const ready = {
  label: "ready to accept",
  tone: "warning",
  changeLine: "#20 Show a heart button",
} as const satisfies MateChip;
const running: MateChip = { label: "Running", tone: "success" };
const signIn: MateChip = { label: "Needs sign-in", tone: "warning" };
const coming: MateChip = { label: "Being made", tone: "info" };
const moveStopped = {
  label: "Move stopped",
  tone: "warning",
  stoppedReason: "Moving stopped: your Zerops sign-in ran out",
} satisfies MateChip;
const noop = () => {};
const press = (label: string) => (
  <Button size="sm" variant="secondary">
    {label}
  </Button>
);
const restart = { label: "Restart…", onSelect: noop } as const;
const add = <AddMateButton onSelect={noop} />;
const automationLink = <AutomationSettingsLink render={<a href="/settings/automation" />} />;
const agentActions: AgentSettingsActions = {
  available: true,
  signIn: noop,
  cancel: noop,
  recheck: noop,
  signOut: noop,
};
const agentName = (id: string) => (id === agentColleague ? "Jonah" : undefined);
const nav = <Button variant="bare" render={<a href="?state=mate-page" />} />;
const trail = (
  <Crumbs
    trail={[
      { label: "Projects", onClick: noop },
      { label: "Orchard", onClick: noop },
      { label: "Mates", onClick: noop },
    ]}
  />
);
const act = (id: string, label: string) => ({ id, label, onSelect: noop });
const offers = {
  rename: act("rename-agent", "Rename Mate"),
  face: act("face", "Change face"),
  mute: act("mute", "Mute notifications"),
  stop: act("stop", "Stop"),
  handOver: act("assign", "Hand over this Mate"),
  move: act("move", "Move"),
  delete: { ...act("delete", "Delete"), variant: "destructive" },
} as const;

function row({
  state = "mate-page",
  ...props
}: Omit<ComponentProps<typeof SettingsMateRow>, "render"> & { readonly state?: string }) {
  return <SettingsMateRow {...props} render={<a href={`?state=${state}`} />} />;
}

const amosRow = {
  name: "Amos",
  face: amos,
  chip: ready,
  line: amosAgents,
  time: "2d",
};
const pax = { tint: "coral", state: "idle" } as const;
const emptyAutomated = (
  <AutomatedMates
    count={0}
    add={noop}
    rows={null}
    organization={automatedKey.organization}
    automationLink={automationLink}
  />
);

function vault(name: string, tint: MateFaceReading["tint"]) {
  return (
    <ValuesDoor name={name} title="Vault" line="4 values">
      <ValuesVault
        actor="mate"
        who={{ kind: "mate", name, tint }}
        view={{ status: "unread", complete: false, scopes: [], notLive: [] }}
        pending={new Map()}
        restarting={new Set()}
        impactOf={() => ({ restart: [], unread: false, literal: [] })}
        onWrite={async () => ({ ok: false, code: null, message: null })}
        onRestart={async () => {}}
      />
    </ValuesDoor>
  );
}

function Sections({
  name = "Amos",
  automated = false,
  reader = false,
  needsSignIn = false,
}: {
  readonly name?: string;
  readonly automated?: boolean;
  readonly reader?: boolean;
  readonly needsSignIn?: boolean;
}) {
  const door = reader ? undefined : nav;
  return (
    <>
      <Section title="Agents">
        {automated ? (
          <Card size="rows">
            <AgentSettingsRow
              agentId="opencode"
              line={`${automatedKey.organization}’s API key · ${automatedMateRow.spent}`}
            />
          </Card>
        ) : (
          <ZeropsAgentAuthCard
            snapshot={mateAgents}
            actions={reader ? undefined : agentActions}
            nameOf={agentName}
            signInDemanded={needsSignIn}
            viewer={agentViewer}
          >
            {!reader && <MateSettingRow title="Models and usage in Settings" link={door} />}
          </ZeropsAgentAuthCard>
        )}
      </Section>
      {!reader && (
        <MateSettingsSection title="How it works">
          <MateSettingRow title="Persona" line="Default" control={press("Open")} />
          <MateSettingRow title="Tools" line="3 MCP servers" control={press("Open")} />
          {vault(name, automated ? pax.tint : amos.tint)}
        </MateSettingsSection>
      )}
      <MateSettingsSection title="Workspace">
        <MateSettingRow
          title="Addresses"
          line="2 open to the web"
          control={reader ? undefined : press("Open")}
        />
        <MateSettingRow
          title="Zerops"
          line="2 services"
          control={reader ? undefined : <SettingsPlatformLink href="?state=mate-page" />}
        />
      </MateSettingsSection>
      <MateSettingsSection title={`Who reaches ${name}`}>
        <MateSettingRow title="Project access" line="16 people" link={door} />
      </MateSettingsSection>
    </>
  );
}

const detail = {
  kind: "detail",
  name: "Amos",
  trail,
  face: amos,
  chip: running,
  openConversation: noop,
  power: restart,
  offers,
  children: <Sections />,
} as const satisfies MatesViewProps;

const show = (reading: MatesViewProps) => ({ reading });

export default defineFlow<
  (typeof states.states)[number],
  ReturnType<typeof show>,
  MatesViewProps["kind"]
>(states, {
  view: ({ reading }) => (
    <Page>
      <MatesView {...reading} />
    </Page>
  ),
  frame: "page",
  states: {
    one: show({ kind: "list", count: 1, rows: row(amosRow), add, automated: emptyAutomated }),
    "reading-agents": show({
      kind: "list",
      count: 1,
      rows: row({ ...amosRow, line: { ...amosAgents, signIn: { kind: "unknown" } } }),
      add,
      automated: emptyAutomated,
    }),
    "many-automated": show({
      kind: "list",
      count: 5,
      rows: (
        <>
          {row({
            name: "Juno",
            face: { tint: "sky", state: "idle" },
            chip: { label: "Needs you", tone: "warning" },
            line: "Yours · Claude Code signed in",
            time: "now",
          })}
          {row({
            name: "Finch",
            face: { tint: "amber", state: "idle" },
            chip: { label: "Working", tone: "info" },
            line: "Alex’s · Agent ready without sign-in",
            time: "4m",
          })}
          {row({
            name: "Lark",
            face: { tint: "violet", state: "idle" },
            chip: ready,
            line: "Jan’s · Codex signed in · v0.16.477",
            time: "1h",
          })}
          {row({
            name: "Wren",
            face: { tint: "olive", state: "idle" },
            chip: signIn,
            line: "Pat’s · v0.16.470",
            time: "3d",
            state: "sign-in-needed",
          })}
          {row({
            name: "Orin",
            face: { tint: "slate", state: "waking" },
            chip: coming,
            line: "Creating its workspace",
            time: "now",
            state: "coming",
          })}
        </>
      ),
      add,
      automated: (
        <AutomatedMates
          count={2}
          add={noop}
          organization={automatedKey.organization}
          automationLink={automationLink}
          rows={
            <>
              {row({
                name: "Pax",
                face: pax,
                chip: running,
                automated: true,
                line: automatedMateRow,
                time: "12m",
                state: "automated",
              })}
              {row({
                name: "Edda",
                face: { tint: "sand", state: "idle" },
                chip: running,
                automated: true,
                line: automatedMateRow,
                time: "2h",
                state: "automated",
              })}
            </>
          }
        />
      ),
    }),
    "move-stopped": show({
      kind: "list",
      count: 1,
      rows: row({
        ...amosRow,
        chip: moveStopped,
        line: `Yours · ${moveStopped.stoppedReason}`,
        state: "move-stopped-detail",
      }),
      add,
      automated: emptyAutomated,
    }),
    "work-stopped": show({
      kind: "list",
      count: 1,
      rows: row(amosRow),
      add,
      automated: (
        <AutomatedMates
          count={1}
          add={noop}
          organization={automatedKey.organization}
          automationLink={automationLink}
          rows={row({
            name: stoppedWork.name,
            face: pax,
            chip: stoppedWork.chip,
            automated: true,
            line: stoppedWork.rowLine,
            time: "12m",
            state: "work-stopped-detail",
          })}
        />
      ),
    }),
    reader: show({ kind: "list", count: 1, rows: row({ ...amosRow, state: "read-only" }) }),
    "mate-page": show(detail),
    "agent-states": show({
      ...detail,
      children: (
        <Section title="Agents">
          <ZeropsAgentAuthCard
            snapshot={agentRowStates}
            actions={agentActions}
            nameOf={agentName}
            viewer={agentViewer}
          >
            <OpenCodeAgentRow
              keyNames={["Anthropic"]}
              manage={
                <Button size="sm" variant="ghost">
                  Add a key…
                </Button>
              }
            />
          </ZeropsAgentAuthCard>
        </Section>
      ),
    }),
    working: show({
      ...detail,
      chip: { label: "Working", tone: "info" },
    }),
    "needs-you": show({
      ...detail,
      chip: { label: "Needs you", kind: "needs-you", tone: "warning" },
    }),
    "waits-on": show({
      ...detail,
      chip: { label: "Waits on Jonah", kind: "waits-on", tone: "neutral" },
      owner: "Jonah",
      readOnly: true,
      power: undefined,
      offers: { mute: offers.mute },
      children: <Sections reader />,
    }),
    updating: show({
      ...detail,
      chip: { label: "Updating…", tone: "info", powerDisabled: true },
    }),
    connecting: show({
      ...detail,
      chip: { label: "Connecting…", tone: "info" },
    }),
    "not-answering": show({
      ...detail,
      chip: { label: "Not answering", kind: "not-answering", tone: "warning" },
    }),
    paused: show({
      ...detail,
      chip: { label: "Paused until 15:00", tone: "warning" },
    }),
    deleting: show({
      ...detail,
      chip: { label: "Deleting…", tone: "info", powerDisabled: true },
      openConversation: undefined,
      offers: {},
      children: undefined,
    }),
    coming: show({
      kind: "detail",
      name: "Orin",
      trail,
      face: { tint: "slate", state: "waking" },
      chip: coming,
      openConversation: noop,
      power: { ...restart, onSelect: undefined },
      operationLine: "Creating its workspace",
    }),
    empty: show({ kind: "list", count: 0, rows: null, add, automated: emptyAutomated }),
    reading: show({ kind: "loading" }),
    "hq-unavailable": show({ kind: "failure", cause: "HQ couldn’t read the Mates list." }),
    "mate-loading": show({ kind: "mate-loading", trail }),
    "mate-missing": show({
      kind: "mate-unavailable",
      title: "This Mate is not here",
      line: "It was deleted, or moved to a project you do not reach",
      trail,
    }),
    "mate-no-access": show({
      kind: "mate-unavailable",
      title: "You have no access to this Mate",
      line: "An Owner or Admin of Orchard can give it to you",
      trail,
    }),
    "mate-unavailable": show({
      kind: "mate-unavailable",
      title: "Mate settings are unavailable",
      cause: "HQ couldn’t read the Mates list.",
      trail,
    }),
    restarting: show({
      ...detail,
      chip: { label: "Restarting…", tone: "info", powerDisabled: true },
    }),
    "restart-failed": show({
      ...detail,
      chip: { label: "Restart failed", kind: "restart-failed", tone: "danger" },
      trouble: "Zerops couldn’t restart Amos’s container.",
    }),
    stopped: show({
      ...detail,
      chip: { label: "Stopped", kind: "stopped", tone: "neutral" },
      power: { label: "Start", onSelect: noop },
      offers: { ...offers, stop: undefined },
    }),
    "sign-in-needed": show({
      ...detail,
      chip: signIn,
      children: <Sections needsSignIn />,
    }),
    "read-only": show({
      ...detail,
      owner: "Jonah",
      readOnly: true,
      power: undefined,
      offers: { mute: offers.mute },
      children: <Sections reader />,
    }),
    automated: show({
      ...detail,
      name: "Pax",
      face: pax,
      chip: running,
      automated: true,
      offers: { ...offers, handOver: undefined },
      children: <Sections name="Pax" automated />,
    }),
    "deletion-stopped": show({
      ...detail,
      chip: { label: "Delete failed", tone: "danger" },
      operationLine: "Sign in again to continue",
      openConversation: undefined,
      power: { ...restart, onSelect: undefined },
      offers: {},
      recovery: [
        act("end-deletion", "End deletion"),
        act("continue-operation", "Continue deletion"),
      ],
      children: undefined,
    }),
    "move-stopped-detail": show({
      ...detail,
      chip: { ...moveStopped, powerDisabled: true },
      operationLine: moveStopped.stoppedReason,
      offers: { mute: offers.mute },
      recovery: [act("end-move", "End move"), act("continue-move", "Continue")],
    }),
    "work-stopped-detail": show({
      ...detail,
      name: stoppedWork.name,
      face: pax,
      chip: stoppedWork.chip,
      automated: true,
      operationLine: stoppedWork.errorLine,
      offers: { ...offers, handOver: undefined },
      children: <Sections name={stoppedWork.name} automated />,
    }),
  },
});
