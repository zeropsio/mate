import type { ComponentProps } from "react";

import { SettingsPlatformLink } from "~/components/settingsNext/SettingsPlatformLink";
import {
  AutomatedMates,
  AutomationSettingsLink,
} from "~/components/settingsNext/mates/AutomatedMates";
import type { MateChip } from "~/components/settingsNext/mates/mates.logic";
import {
  AddMateButton,
  MatePageMenu,
  MateSettingRow,
  MateSettingsSection,
  MatesBack,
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
  press: "open-change",
  change: { repo: "app", number: 20, line: "#20 Show a heart button" },
} as const satisfies MateChip;
const running: MateChip = { label: "Running", tone: "success" };
const signIn: MateChip = { label: "Sign in", tone: "warning", press: "sign-in" };
const coming: MateChip = { label: "Setting up", tone: "info" };
const moveStopped = {
  label: "Move stopped",
  tone: "warning",
  stoppedReason: "Moving stopped: your Zerops sign-in ran out",
} satisfies MateChip;
const noop = () => {};
const press = (label: string, variant: "secondary" | "primary" = "secondary") => (
  <Button size="sm" variant={variant}>
    {label}
  </Button>
);
const restart = press("Restart");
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
const back = <MatesBack render={<a href="?state=one" />} />;
const act = (id: string, label: string) => ({ id, label, onSelect: noop });
const menu = (
  <MatePageMenu
    name="Amos"
    offers={{
      rename: act("rename-agent", "Rename Mate"),
      face: act("face", "Change face"),
      move: act("move", "Move"),
      delete: act("delete", "Delete"),
      recovery: [],
    }}
  />
);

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
        <MateSettingRow title="Project access" line="16 people · Jonah can write" link={door} />
        {!reader && !automated && (
          <MateSettingRow title="Ownership" control={press("Hand over…")} />
        )}
      </MateSettingsSection>
    </>
  );
}

const detail = {
  kind: "detail",
  name: "Amos",
  back,
  face: amos,
  line: "#20 Show a heart button · Jonah accepts next · Jonah’s",
  chip: ready,
  actions: (
    <>
      {press("Open #20", "primary")}
      {press("Open conversation")}
      {restart}
    </>
  ),
  menu,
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
    "ready-to-merge": show({
      ...detail,
      chip: { change: ready.change, label: "ready to merge", tone: "warning" },
      line: "#20 Show a heart button · Jonah’s",
      actions: press("Open conversation"),
    }),
    live: show({
      ...detail,
      chip: { change: ready.change, label: "live in v1.2.0", tone: "neutral" },
      line: "#20 Show a heart button · Jonah’s",
      actions: press("Open conversation"),
    }),
    coming: show({
      kind: "detail",
      name: "Orin",
      back,
      face: { tint: "slate", state: "waking" },
      chip: coming,
      line: "Creating its workspace",
      actions: press("View setup"),
    }),
    empty: show({ kind: "list", count: 0, rows: null, add, automated: emptyAutomated }),
    reading: show({ kind: "loading" }),
    "hq-unavailable": show({ kind: "failure", cause: "HQ couldn’t read the Mates list." }),
    restarting: show({
      ...detail,
      chip: { label: "Restarting…", tone: "info" },
      actions: press("Open conversation"),
    }),
    "restart-failed": show({
      ...detail,
      chip: { label: "Restart failed", tone: "danger" },
      actions: restart,
      trouble: "Zerops couldn’t restart Amos’s container.",
    }),
    stopped: show({
      ...detail,
      chip: { label: "Stopped", tone: "neutral" },
      actions: press("Start"),
    }),
    "sign-in-needed": show({
      ...detail,
      chip: signIn,
      actions: press("Open conversation"),
      children: <Sections needsSignIn />,
    }),
    "read-only": show({
      ...detail,
      line: detail.line + " · You can read the conversation",
      menu: undefined,
      actions: (
        <>
          {press("Open #20", "primary")}
          {press("Open conversation")}
        </>
      ),
      children: <Sections reader />,
    }),
    automated: show({
      ...detail,
      name: "Pax",
      face: pax,
      chip: running,
      line: undefined,
      menu: undefined,
      actions: (
        <>
          {press("Open conversation")}
          {restart}
        </>
      ),
      children: <Sections name="Pax" automated />,
    }),
    "deletion-stopped": show({
      ...detail,
      chip: { label: "Deleting stopped", tone: "danger" },
      line: "Sign in again to continue",
      actions: undefined,
      menu: (
        <MatePageMenu
          name="Amos"
          offers={{
            rename: undefined,
            face: undefined,
            move: undefined,
            delete: undefined,
            recovery: [
              act("continue-operation", "Continue deletion"),
              act("end-deletion", "End deletion"),
            ],
          }}
        />
      ),
      children: undefined,
    }),
    "move-stopped-detail": show({
      ...detail,
      back: <MatesBack render={<a href="?state=move-stopped" />} />,
      chip: moveStopped,
      line: `${moveStopped.stoppedReason} · Yours`,
      actions: press("Open conversation"),
      menu: (
        <MatePageMenu
          name="Amos"
          offers={{
            rename: undefined,
            face: undefined,
            move: undefined,
            delete: undefined,
            recovery: [act("continue-move", "Continue")],
          }}
        />
      ),
    }),
    "work-stopped-detail": show({
      ...detail,
      back: <MatesBack render={<a href="?state=work-stopped" />} />,
      name: stoppedWork.name,
      face: pax,
      chip: stoppedWork.chip,
      line: stoppedWork.detailLine,
      actions: press("Open conversation"),
      menu: undefined,
      children: <Sections name={stoppedWork.name} automated />,
    }),
  },
});
