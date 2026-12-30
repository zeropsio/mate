import { type ComponentProps, type ReactNode, useState } from "react";

import { AccessPick } from "~/components/chat/ComposerModelControl";
import { MateHowItWorks, MatePageView } from "~/components/settingsNext/mates/MatePageView";
import { ObserveNoticeBody } from "~/components/settingsNext/mates/ObserveCredentialControl";
import { MatePageLink } from "~/components/settingsNext/SettingsSubPage";
import { MateServiceList } from "~/components/settingsNext/mates/MateServices";
import { MateEntriesView } from "~/components/settingsNext/mates/MateEntries";
import { mateEntriesFixtures } from "./mate-entries.fixtures";
import { MateAsksSettingView } from "~/components/settingsNext/mates/MateAsksSetting";
import { Page } from "~/components/ui/page";
import { Section } from "~/components/ui/section";
import {
  ZeropsAgentAuthCard,
  type AgentSettingsActions,
} from "~/components/zerops/ZeropsAgentAuthCard";

import { organizationEvidence } from "./add-mate.fixtures";
import { defineFlow } from "./mount";
import {
  projectMateFixtures,
  type MatePageRecord,
  type MatePageRecordKey,
  type MenuVerb,
} from "./project-mate.fixtures";
import {
  agentColleague,
  agentViewer,
  mateAgents,
  signOutLeft,
} from "./project-settings-mates.fixtures";
import states from "./project-mate.states";

const noop = () => undefined;
const GROUP = "design-project";
const agentActions: AgentSettingsActions = {
  available: true,
  signIn: noop,
  cancel: noop,
  recheck: noop,
  signOut: noop,
};
const signOutLeftActions: AgentSettingsActions = {
  ...agentActions,
  signOutStatus: (agentId) =>
    agentId === "claude-code" ? signOutLeft.own : { pending: false, error: undefined },
  addLogin: () => Promise.resolve(true),
  signOutLogin: noop,
  removeLogin: noop,
  loginStatus: () => signOutLeft.further,
};
const LABELS = {
  restart: "Restart…",
  stop: "Stop…",
  rename: "Rename…",
  face: "Change face…",
  handOver: "Hand over…",
  delete: "Delete…",
} as const satisfies Record<MenuVerb, string>;
const GROUPS: ReadonlyArray<ReadonlyArray<MenuVerb>> = [
  ["restart", "stop"],
  ["rename", "face", "handOver"],
  ["delete"],
];

/** The access as its page picks it: Full access until it is changed here. */
function AccessPicked({ name }: { readonly name: string }) {
  const [mode, setMode] = useState<ComponentProps<typeof AccessPick>["value"]>("full-access");
  return <AccessPick name={`${name}’s access`} onPick={setMode} value={mode} />;
}

export function MateFlowView({
  record,
  voice,
}: {
  readonly record: MatePageRecord;
  readonly voice?: ReactNode;
}) {
  const { state } = record;
  const fix = state.fix?.offered === true && state.cause !== undefined ? state.fix : undefined;
  return (
    <Page>
      <MatePageView
        agents={
          <Section title="Agents">
            <ZeropsAgentAuthCard
              actions={
                record.signOutLeft ? signOutLeftActions : record.reached ? agentActions : undefined
              }
              {...(record.signOutLeft ? { logins: signOutLeft.logins } : {})}
              nameOf={(id) => (id === agentColleague ? "Jonah" : undefined)}
              signInDemanded={false}
              snapshot={record.signOutLeft ? signOutLeft.snapshot : mateAgents}
              viewer={agentViewer}
            />
          </Section>
        }
        automated={record.automated}
        face={{ ...record.face, state: "idle" }}
        fix={fix === undefined ? undefined : { label: fix.label, onSelect: noop }}
        fixedBy={state.fix?.offered === false ? state.fix.who : undefined}
        access={
          record.access === undefined ? undefined : (
            <ObserveNoticeBody
              name={record.name}
              onAllow={noop}
              ownerChanged={record.access.ownerChanged}
              press={null}
            />
          )
        }
        howItWorks={
          <MateHowItWorks
            access={record.reached ? <AccessPicked name={record.name} /> : undefined}
            connected={record.reached}
            open={(page) => <MatePageLink groupId={GROUP} mate="mate" sub={page} />}
            persona={record.reached ? "Teacher" : undefined}
            tools={record.reached ? ["GitHub", "Linear", "Sentry"] : undefined}
            vault={record.reached ? "4 values" : undefined}
            voice={voice}
          />
        }
        menu={GROUPS.map((group) =>
          group
            .filter((verb) => record.menu.includes(verb))
            .map((verb) => ({
              action: { id: verb, label: LABELS[verb], onSelect: noop },
              label: LABELS[verb],
              pressable: !record.held.includes(verb),
              destructive: verb === "delete",
            })),
        ).filter((group) => group.length > 0)}
        name={record.name}
        operation={
          record.operation === undefined
            ? undefined
            : {
                cause: record.operation.cause,
                presses: record.operation.presses.map((press) => ({
                  ...press,
                  label: press.word,
                  onSelect: noop,
                })),
              }
        }
        openConversation={noop}
        readsConversation={record.readsConversation}
        state={state}
        costAndVersion={{
          costCents: record.costCents,
          version: record.version,
          primary: fix === undefined,
          onCheck: noop,
          onUpdate: noop,
          onOpenHeld: noop,
        }}
        services={
          record.services === undefined ? undefined : (
            <MateServiceList
              services={{
                ...record.services,
                mate: record.name,
                projectUrl: "https://app.zerops.io/project/harness",
              }}
            />
          )
        }
        whose={record.whose}
        entries={
          record.whose === "Yours" ? (
            <MateEntriesView {...mateEntriesFixtures.full} section />
          ) : undefined
        }
        asks={
          !record.automated ? (
            <MateAsksSettingView
              asks={record.whose === "Yours" ? "people" : "owner"}
              mine={record.whose === "Yours"}
              name={record.name}
              onPick={noop}
              project={record.whose === "Yours" ? "Kanboard" : undefined}
              saving={false}
              trouble={null}
            />
          ) : undefined
        }
      />
    </Page>
  );
}

type Props = ComponentProps<typeof MateFlowView>;

export default defineFlow<(typeof states.states)[number], Props>(states, {
  frame: "page",
  states: Object.fromEntries(
    (Object.keys(projectMateFixtures) as ReadonlyArray<MatePageRecordKey>).map((key) => [
      key,
      {
        kind: "evidence" as const,
        evidence: organizationEvidence,
        props: { record: projectMateFixtures[key] },
      },
    ]),
  ) as Record<
    (typeof states.states)[number]["id"],
    {
      readonly kind: "evidence";
      readonly evidence: typeof organizationEvidence;
      readonly props: Props;
    }
  >,
  view: MateFlowView,
});
