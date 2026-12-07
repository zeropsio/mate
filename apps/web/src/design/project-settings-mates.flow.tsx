import type { ComponentProps } from "react";

import { AutomatedMates } from "~/components/settingsNext/mates/AutomatedMates";
import { MateLeadCard } from "~/components/settingsNext/mates/MateLeadCard";
import type { MateChip } from "~/components/settingsNext/mates/mates.logic";
import {
  MateHowItWorks,
  MateSettingsBody,
  MateWorkspace,
} from "~/components/settingsNext/mates/MateSettingsBody";
import type { MateServices } from "~/components/settingsNext/mates/mateSettingsBody.logic";
import {
  AddMateButton,
  MateSettingRow,
  MatesView,
  SettingsMateRow,
  type MateFaceReading,
  type MatesViewProps,
} from "~/components/settingsNext/mates/MatesView";
import { ObserveLineBody } from "~/components/settingsNext/mates/ObserveCredentialControl";
import { ValuesSheet, ValuesVault } from "~/components/settingsNext/values/ValuesVault";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Page } from "~/components/ui/page";
import { Section } from "~/components/ui/section";
import { SheetTrigger } from "~/components/ui/sheet";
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
  automatedKey,
  automatedSpend,
  failedDeployWorkspaceServices,
  mateAgents,
  mateComputer,
  mateListLines,
  mateWorkspaceServices,
  stoppedWork,
} from "./project-settings-mates.fixtures";
import states from "./project-settings-mates.states";

const amos: MateFaceReading = { tint: "rose", state: "idle" };
const running: MateChip = { label: "Running", tone: "success" };
const signIn: MateChip = { label: "Needs sign-in", tone: "warning" };
const coming: MateChip = { label: "Being made", tone: "info" };
const moveStopped = {
  label: "Move stopped",
  tone: "warning",
  stoppedReason: "Moving stopped: your Zerops sign-in ran out",
} satisfies MateChip;
const noop = () => {};
const restart = { label: "Restart…", onSelect: noop } as const;
const add = <AddMateButton onSelect={noop} />;
const agentActions: AgentSettingsActions = {
  available: true,
  signIn: noop,
  cancel: noop,
  recheck: noop,
  signOut: noop,
};
const agentName = (id: string) => (id === agentColleague ? "Jonah" : undefined);
const trail = (
  <Crumbs
    trail={[
      { label: "Overview", onClick: noop },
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
  facts = { kind: "personal" },
  state = "mate-page",
  ...props
}: Omit<ComponentProps<typeof SettingsMateRow>, "render" | "facts"> & {
  readonly facts?: ComponentProps<typeof SettingsMateRow>["facts"];
  readonly state?: string | null;
}) {
  return state === null ? (
    <SettingsMateRow {...props} key={props.name} facts={facts} />
  ) : (
    <SettingsMateRow
      {...props}
      key={props.name}
      facts={facts}
      render={<a href={`?state=${state}`} />}
    />
  );
}

const amosRow = {
  name: "Amos",
  face: amos,
  line: mateListLines.ready,
};
const pax = { tint: "coral", state: "idle" } as const;
const emptyAutomated = (
  <AutomatedMates add={noop} rows={[]} organization={automatedKey.organization} />
);

function vault(name: string, tint: MateFaceReading["tint"]) {
  return (
    <ValuesSheet
      name={name}
      verb="edit"
      trigger={<MateSettingRow title="Vault" line="4 values" render={<SheetTrigger />} />}
    >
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
    </ValuesSheet>
  );
}

function Sections({
  name = "Amos",
  automated = false,
  reader = false,
  needsSignIn = false,
  connected = true,
  services = mateWorkspaceServices,
}: {
  readonly name?: string;
  readonly automated?: boolean;
  readonly reader?: boolean;
  readonly needsSignIn?: boolean;
  readonly connected?: boolean;
  readonly services?: MateServices;
}) {
  return (
    <MateSettingsBody
      agents={
        <Section title="Agents">
          {automated ? (
            <Card size="rows">
              <AgentSettingsRow
                agentId="opencode"
                line={`${automatedKey.organization}’s API key · ${automatedSpend}`}
              />
            </Card>
          ) : (
            <ZeropsAgentAuthCard
              snapshot={mateAgents}
              actions={reader ? undefined : agentActions}
              nameOf={agentName}
              signInDemanded={needsSignIn}
              viewer={agentViewer}
            />
          )}
        </Section>
      }
      howItWorks={
        !reader && (
          <MateHowItWorks
            persona="Teacher"
            tools={["GitHub", "Linear", "Sentry"]}
            connected={connected}
            onOpen={noop}
          />
        )
      }
      workspace={
        !reader && (
          <MateWorkspace
            name={name}
            platformUrl="https://app.zerops.io/project/workspace"
            addresses={
              <MateSettingRow
                title="Addresses"
                line="2 open to the web"
                render={<button aria-haspopup="dialog" type="button" />}
              />
            }
            vault={vault(name, automated ? pax.tint : amos.tint)}
            services={services}
            again={noop}
            access={
              <ObserveLineBody
                authorize={() => undefined}
                available
                personName={() => "Jonah"}
                press={null}
                state={{
                  metadata: {
                    state: "known",
                    value: { authorized: true, userId: "jonah", expiresAt: "2026-12-19T10:00:00Z" },
                    stale: false,
                  },
                }}
              />
            }
          />
        )
      }
    />
  );
}

const version = (line: string, press: "check" | "update" | "retry-check" | "retry-update") => ({
  title: "Mate 0.16.111",
  line,
  press,
});
const readyVersion = version("Up to date", "check");
const updateVersion = version("0.16.112 available", "update");
const heldVersion = { ...readyVersion, tone: "muted", disabled: true } as const;
const readerVersion = { title: "Mate 0.16.111", compact: true } as const;

function lead({
  version = readyVersion,
  computer = { kind: "live", usage: mateComputer },
  ...props
}: Partial<ComponentProps<typeof MateLeadCard>> = {}) {
  return (
    <MateLeadCard
      computerUrl="https://app.zerops.io/service/example"
      computer={computer}
      version={version}
      {...props}
    />
  );
}

function body(props?: Parameters<typeof lead>[0], sections?: ComponentProps<typeof Sections>) {
  return (
    <>
      {lead(props)}
      <Sections {...sections} />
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
  children: body(),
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
    one: show({ kind: "list", rows: [row(amosRow)], add, automated: emptyAutomated }),
    "many-automated": show({
      kind: "list",
      rows: [
        row({
          name: "Wren",
          face: { tint: "olive", state: "closed" },
          line: mateListLines.offline,
        }),
        row(amosRow),
        row({
          name: "Juno",
          face: { tint: "sky", state: "idle" },
          line: mateListLines.needsYou,
        }),
        row({
          name: "Finch",
          face: { tint: "amber", state: "idle" },
          line: mateListLines.working,
          facts: { kind: "personal", owner: "Jonah’s", version: "0.16.470" },
        }),
        row({
          name: "Lark",
          face: { tint: "violet", state: "idle" },
          line: mateListLines.waitsOnOwner,
          facts: { kind: "personal", owner: "Jan’s" },
        }),
        row({
          name: "Orin",
          face: { tint: "slate", state: "waking" },
          line: { text: "Being made" },
          state: "coming",
        }),
      ],
      add,
      automated: (
        <AutomatedMates
          add={noop}
          organization={automatedKey.organization}
          rows={[
            row({
              name: "Pax",
              face: pax,
              facts: { kind: "automated", spent: automatedSpend },
              state: "automated",
            }),
            row({
              name: "Edda",
              face: { tint: "sand", state: "idle" },
              facts: { kind: "automated", spent: automatedSpend },
              state: "automated",
            }),
          ]}
        />
      ),
    }),
    "move-stopped": show({
      kind: "list",
      rows: [
        row({
          ...amosRow,
          line: mateListLines.moveStopped,
          state: "move-stopped-detail",
        }),
      ],
      add,
      automated: emptyAutomated,
    }),
    "work-stopped": show({
      kind: "list",
      rows: [row(amosRow)],
      add,
      automated: (
        <AutomatedMates
          add={noop}
          organization={automatedKey.organization}
          rows={[
            row({
              name: stoppedWork.name,
              face: pax,
              line: mateListLines.workStopped,
              facts: { kind: "automated", spent: automatedSpend },
              state: "work-stopped-detail",
            }),
          ]}
        />
      ),
    }),
    reader: show({
      kind: "list",
      rows: [
        row({ ...amosRow, state: "read-only" }),
        row({
          name: "Wren",
          face: { tint: "olive", state: "idle" },
          line: mateListLines.listed,
          state: null,
        }),
        row({ name: "Finch", face: { tint: "amber", state: "idle" } }),
      ],
    }),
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
      children: body({ version: readerVersion }, { reader: true }),
    }),
    updating: show({
      ...detail,
      chip: { label: "Updating…", tone: "info", powerDisabled: true },
      children: body({
        version: { ...version("Updating to 0.16.112…", "update"), busy: true },
        computer: { kind: "last", usage: mateComputer },
      }),
    }),
    connecting: show({
      ...detail,
      chip: { label: "Connecting…", tone: "info" },
      children: body({
        version: { ...heldVersion, line: undefined },
        computer: { kind: "waiting" },
      }),
    }),
    "not-answering": show({
      ...detail,
      chip: { label: "Not answering", kind: "not-answering", tone: "warning" },
      children: body({
        version: { ...heldVersion, line: undefined },
        computer: { kind: "unread" },
      }),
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
      children: lead({ version: heldVersion, computer: { kind: "last", usage: mateComputer } }),
    }),
    coming: show({
      kind: "detail",
      name: "Orin",
      trail,
      face: { tint: "slate", state: "waking" },
      chip: coming,
      openConversation: noop,
      power: { ...restart, onSelect: undefined },
      children: lead({
        version: { title: "Mate", line: "Creating its workspace" },
        computer: { kind: "waiting" },
      }),
    }),
    empty: show({ kind: "list", rows: [], add, automated: emptyAutomated }),
    reading: show({ kind: "loading", add }),
    "hq-unavailable": show({
      kind: "failure",
      cause: "HQ couldn’t read the Mates list.",
      retry: noop,
      add,
    }),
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
      children: body({ version: heldVersion, computer: { kind: "last", usage: mateComputer } }),
    }),
    "restart-failed": show({
      ...detail,
      chip: { label: "Restart failed", kind: "restart-failed", tone: "danger" },
      children: body({
        version: {
          ...readyVersion,
          line: "Zerops couldn’t restart Amos’s container.",
          tone: "failed",
          disabled: true,
        },
        computer: { kind: "unread" },
      }),
    }),
    stopped: show({
      ...detail,
      chip: { label: "Stopped", kind: "stopped", tone: "neutral" },
      power: { label: "Start", onSelect: noop },
      offers: { ...offers, stop: undefined },
      children: body(
        { version: heldVersion, computer: { kind: "off" } },
        {
          connected: false,
          services: { kind: "unavailable", names: ["app", "db", "storage", "cache", "queue"] },
        },
      ),
    }),
    "workspace-services-reading": show({
      ...detail,
      children: body(undefined, { services: { kind: "reading" } }),
    }),
    "workspace-services-empty": show({
      ...detail,
      children: body(undefined, { services: { kind: "ready", rows: [] } }),
    }),
    "workspace-services-failed": show({
      ...detail,
      children: body(undefined, { services: { kind: "failed", rows: [] } }),
    }),
    "workspace-services-trouble": show({
      ...detail,
      children: body(undefined, { services: failedDeployWorkspaceServices }),
    }),
    "sign-in-needed": show({
      ...detail,
      chip: signIn,
      children: body(undefined, { needsSignIn: true }),
    }),
    "read-only": show({
      ...detail,
      owner: "Jonah",
      readOnly: true,
      power: undefined,
      offers: { mute: offers.mute },
      children: body({ version: readerVersion }, { reader: true }),
    }),
    automated: show({
      ...detail,
      name: "Pax",
      face: pax,
      chip: running,
      automated: true,
      offers: { ...offers, handOver: undefined },
      children: body(undefined, { name: "Pax", automated: true }),
    }),
    "deletion-stopped": show({
      ...detail,
      chip: { label: "Delete failed", tone: "danger" },
      openConversation: undefined,
      power: { ...restart, onSelect: undefined },
      offers: {},
      recovering: true,
      children: lead({
        version: { title: "Mate 0.16.111", line: "Sign in again to continue", tone: "failed" },
        computer: { kind: "last", usage: mateComputer },
        recovery: [
          act("end-deletion", "End deletion"),
          act("continue-operation", "Continue deletion"),
        ],
      }),
    }),
    "move-stopped-detail": show({
      ...detail,
      chip: { ...moveStopped, powerDisabled: true },
      offers: { mute: offers.mute },
      recovering: true,
      children: body({
        version: { title: "Mate 0.16.111", line: moveStopped.stoppedReason, tone: "failed" },
        computer: { kind: "last", usage: mateComputer },
        recovery: [act("end-move", "End move"), act("continue-move", "Continue move")],
      }),
    }),
    "work-stopped-detail": show({
      ...detail,
      name: stoppedWork.name,
      face: pax,
      chip: stoppedWork.chip,
      automated: true,
      offers: { ...offers, handOver: undefined },
      children: body(undefined, { name: stoppedWork.name, automated: true }),
    }),
    "lead-calm": show(detail),
    "lead-checking": show({
      ...detail,
      children: body({ version: { ...version("Checking for updates…", "check"), busy: true } }),
    }),
    "lead-checked": show({
      ...detail,
      children: body({ version: version("Up to date · just checked", "check") }),
    }),
    "lead-check-failed": show({
      ...detail,
      children: body({
        primary: "version",
        version: {
          ...version("Couldn't check: The release source didn't answer.", "retry-check"),
          tone: "failed",
          dot: true,
        },
      }),
    }),
    "lead-update-waits": show({
      ...detail,
      children: body({ version: { ...updateVersion, tone: "update" }, primary: "version" }),
    }),
    "lead-update-together": show({
      ...detail,
      children: body({
        primary: "version",
        version: {
          ...version("0.16.112 and Zerops Control Plane 1.4 available · needs a restart", "update"),
          tone: "update",
        },
      }),
    }),
    "lead-updated": show({
      ...detail,
      children: body({
        version: { ...version("Up to date · just updated", "check"), title: "Mate 0.16.112" },
      }),
    }),
    "lead-update-failed": show({
      ...detail,
      children: body({
        primary: "version",
        version: {
          ...version(
            "Update failed: The new Mate couldn't start. · 0.16.112 available",
            "retry-update",
          ),
          tone: "failed",
          dot: true,
        },
      }),
    }),
    "lead-computer-failed": show({
      ...detail,
      children: body({ computer: { kind: "failed" }, primary: "computer" }),
    }),
    "lead-start-failed": show({
      ...detail,
      chip: { label: "Stopped", kind: "stopped", tone: "neutral" },
      power: { label: "Start", onSelect: noop },
      offers: { ...offers, stop: undefined },
      children: body({
        version: {
          ...readyVersion,
          line: "Start failed: Zerops refused to start the project.",
          tone: "failed",
          dot: true,
          disabled: true,
        },
        computer: { kind: "off" },
      }),
    }),
  },
});
