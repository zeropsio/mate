import type { ComponentProps } from "react";

import { MateHowItWorks, MatePageView } from "~/components/settingsNext/mates/MatePageView";
import { ObserveLineBody } from "~/components/settingsNext/mates/ObserveCredentialControl";
import { MatePageLink } from "~/components/settingsNext/SettingsSubPage";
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
import { agentColleague, agentViewer, mateAgents } from "./project-settings-mates.fixtures";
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
const LABELS = {
  stop: "Stop…",
  rename: "Rename…",
  face: "Change face…",
  handOver: "Hand over…",
  delete: "Delete…",
} as const satisfies Record<MenuVerb, string>;
const GROUPS: ReadonlyArray<ReadonlyArray<MenuVerb>> = [
  ["stop"],
  ["rename", "face", "handOver"],
  ["delete"],
];

export function MateFlowView({ record }: { readonly record: MatePageRecord }) {
  const { state } = record;
  const fix = state.fix?.offered === true && state.cause !== undefined ? state.fix : undefined;
  return (
    <Page>
      <MatePageView
        agents={
          <Section title="Agents">
            <ZeropsAgentAuthCard
              actions={record.reached ? agentActions : undefined}
              nameOf={(id) => (id === agentColleague ? "Jonah" : undefined)}
              signInDemanded={false}
              snapshot={mateAgents}
              viewer={agentViewer}
            />
          </Section>
        }
        automated={record.automated}
        face={{ ...record.face, state: "idle" }}
        fix={fix === undefined ? undefined : { label: fix.label, onSelect: noop }}
        fixedBy={state.fix?.offered === false ? state.fix.who : undefined}
        groupId={GROUP}
        howItWorks={
          <MateHowItWorks
            connected={record.reached}
            name={record.name}
            open={(page) => <MatePageLink groupId={GROUP} mate="mate" sub={page} />}
            backup={
              record.backup === undefined
                ? undefined
                : {
                    on: record.backup.on,
                    disabled: false,
                    onChange: noop,
                    status:
                      record.backup.status === undefined
                        ? undefined
                        : { value: record.backup.status, clock: "24-hour" },
                  }
            }
            persona={record.reached ? "Teacher" : undefined}
            tools={record.reached ? ["GitHub", "Linear", "Sentry"] : undefined}
            vault={record.reached ? "4 values" : undefined}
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
        whereItRuns={{
          costCents: record.costCents,
          services: undefined,
          reach: (
            <ObserveLineBody
              authorize={noop}
              available={record.reached}
              personName={() => "Jonah"}
              press={null}
              state={{
                metadata: {
                  state: "known",
                  value: record.observe ?? {
                    authorized: true,
                    userId: "jonah",
                    expiresAt: "2026-12-19T10:00:00Z",
                  },
                  stale: false,
                },
              }}
            />
          ),
          version: record.version,
          primary: fix === undefined,
          onCheck: noop,
          onUpdate: noop,
          onStopHeld: noop,
        }}
        whose={record.whose}
        work={record.work}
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
