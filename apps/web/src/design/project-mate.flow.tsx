import type { ComponentProps, ReactNode } from "react";

import { ObserveNoticeBody } from "~/components/settingsNext/mates/ObserveCredentialControl";
import {
  MateNeeds,
  MatePageView,
  MateVersion,
  versionNeedsYou,
  type MateDoorEntry,
} from "~/components/settingsNext/mates/MatePageView";
import { PageRow, PageRows } from "~/components/settingsNext/pageRows";
import { backToProject, PageTop } from "~/components/settingsNext/PageTop";
import { MateServicesSection } from "~/components/settingsNext/mates/MateServices";
import { MatePageLink } from "~/components/settingsNext/SettingsSubPage";
import { Page, PageBody } from "~/components/ui/page";
import { Section } from "~/components/ui/section";
import { MateAppTile, MateWorkRowView } from "~/components/zerops/place/MateMainPreview";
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
} from "./project-mate.fixtures";
import {
  agentColleague,
  agentViewer,
  signOutLeft,
  tokenLeftOut,
} from "./project-settings-mates.fixtures";
import states from "./project-mate.states";

const noop = () => undefined;
const GROUP = "design-project";
const signOutLeftActions: AgentSettingsActions = {
  available: true,
  signIn: noop,
  cancel: noop,
  recheck: noop,
  signOut: noop,
  signOutStatus: (agentId) =>
    agentId === "claude-code" ? signOutLeft.own : { pending: false, error: undefined },
  addLogin: () => Promise.resolve(true),
  signOutLogin: noop,
  removeLogin: noop,
  loginStatus: () => signOutLeft.further,
};

/** A Mate's page as its answers draw it; its Agents page where its logins' sign-outs failed or its token is left out. */
export function MateFlowView({
  record,
  voice,
}: {
  readonly record: MatePageRecord;
  /** Its voice, where it stands: on its Persona page. */
  readonly voice?: ReactNode;
}) {
  const { state, name } = record;
  const back = <MatePageLink groupId={GROUP} mate="mate" sub="settings" />;
  if (voice !== undefined)
    return (
      <Page>
        <PageBody>
          <PageTop back={back} name={`${name}’s persona`} />
          <Section help={null} title="Voice">
            <PageRows>
              <PageRow end={voice} title="How it sounds" />
            </PageRows>
          </Section>
        </PageBody>
      </Page>
    );
  if (record.signOutLeft || record.tokenLeftOut)
    return (
      <Page>
        <PageBody>
          <ZeropsAgentAuthCard
            actions={
              record.signOutLeft
                ? signOutLeftActions
                : {
                    ...signOutLeftActions,
                    signOutStatus: () => ({ pending: false, error: undefined }),
                  }
            }
            logins={record.signOutLeft ? signOutLeft.logins : []}
            nameOf={(id) => (id === agentColleague ? "Jonah" : undefined)}
            snapshot={record.signOutLeft ? signOutLeft.snapshot : tokenLeftOut}
            top={(press) => <PageTop back={back} name={`${name}’s agents`} press={press} />}
            viewer={agentViewer}
          />
        </PageBody>
      </Page>
    );
  const fix = state.fix?.offered === true && state.cause !== undefined ? state.fix : undefined;
  const mine = record.whose === "Yours";
  const doors: ReadonlyArray<MateDoorEntry> = [
    ...(record.readsConversation ? [] : [{ id: "agents" as const, what: "38% left this week" }]),
    ...(record.reached ? [{ id: "persona" as const, what: "Teacher" }] : []),
    ...(record.reached ? [{ id: "vault" as const, what: "4 values" }] : []),
    ...(mine ? [{ id: "entries" as const }] : []),
    { id: "settings" as const },
  ];
  const version = (
    <MateVersion
      onCheck={noop}
      onOpenHeld={noop}
      onUpdate={noop}
      primary={fix === undefined}
      version={record.version}
    />
  );
  return (
    <Page>
      <MatePageView
        app={
          <PageRow
            lead={<MateAppTile />}
            line="Kanboard with everything merged so far"
            title={`${name}'s app`}
          />
        }
        back={backToProject(GROUP)}
        doors={doors}
        name={name}
        needs={
          <MateNeeds
            access={
              record.access === undefined ? undefined : (
                <ObserveNoticeBody
                  name={name}
                  onAllow={noop}
                  ownerChanged={record.access.ownerChanged}
                  press={null}
                />
              )
            }
            fix={fix === undefined ? undefined : { label: fix.label, onSelect: noop }}
            fixedBy={state.fix?.offered === false ? state.fix.who : undefined}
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
            state={state}
            version={versionNeedsYou(record.version) ? version : undefined}
          />
        }
        open={(page) => <MatePageLink groupId={GROUP} mate="mate" sub={page} />}
        openConversation={noop}
        owner={
          mine || record.whose === undefined || record.automated
            ? undefined
            : { name: record.whose.replace(/[’']s$/u, "") }
        }
        services={
          record.services === undefined ? undefined : (
            <MateServicesSection services={record.services} />
          )
        }
        work={<MateWorkRowView line="1 in review" name={name} onPress={noop} />}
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
