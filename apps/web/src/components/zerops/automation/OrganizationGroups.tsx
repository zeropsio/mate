/**
 * What a project's automated Mates run on and may spend, on its Automation page: the organization's
 * own rows, the very ones its Settings › Automation draws (`RunsOnRows`, `MaySpendRows`), under the
 * organization's name and "every project", so nobody takes them for this project's alone. An Owner
 * or Admin changes them in place; anyone else reads what HQ tells them, with no press and no amount.
 */
import type { ComponentProps, ReactNode } from "react";

import {
  MaySpendRows,
  RunsOnRows,
  type OrgRunAdmin,
} from "~/components/settings/AutomationSettings";
import { SettingsLines } from "~/components/settings/settingsLayout";
import { Section } from "~/components/ui/section";
import { SectionHelp } from "~/components/ui/section-help";
import { Text } from "~/components/ui/text";
import { PROJECT_DOCS } from "~/zerops/zeropsDocs";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";

import { OrganizationMark } from "../OrganizationMark";
import { AUTOMATION_WORDS } from "./automationWords";

type LimitControls = ComponentProps<typeof RunsOnRows>["limits"];

/** The organization the rows are, at a group's end; nothing while none is chosen. */
export interface RowsOwner {
  readonly name: string;
  readonly picture: string | null;
}

export function useRowsOwner(): RowsOwner | null {
  const { activeOrganization } = useZeropsSession();
  return activeOrganization === null
    ? null
    : { name: activeOrganization.name, picture: activeOrganization.picture ?? null };
}

/** "Fernhill · every project", with its mark: whose a group's rows are. */
function Whose({ owner }: { readonly owner: RowsOwner | null }) {
  if (owner === null) return null;
  return (
    <span className="flex min-w-0 items-center gap-2">
      <OrganizationMark name={owner.name} picture={owner.picture} />
      <Text render={<span />} truncate variant="remark">
        {AUTOMATION_WORDS.everyProject(owner.name)}
      </Text>
    </span>
  );
}

export function OrganizationGroupsView({
  owner,
  admin,
  limits,
  keyStops,
}: {
  readonly owner: RowsOwner | null;
  /** No key yet: what every automated Mate waits for, so what comes first. */
  readonly keyStops: boolean;
  /** The key's read and writes; `null` for anyone but the Owner or an Admin. */
  readonly admin: OrgRunAdmin | null;
  readonly limits: LimitControls;
}) {
  return (
    <>
      <Section
        action={<Whose owner={owner} />}
        data-zerops-surface="automation-runs-on"
        help={<RunsOnHelp />}
        title={AUTOMATION_WORDS.runsOn}
      >
        <SettingsLines>
          <RunsOnRows admin={admin} keyStops={keyStops} limits={limits} />
        </SettingsLines>
      </Section>
      <Section
        action={<Whose owner={owner} />}
        data-zerops-surface="automation-may-spend"
        help={<MaySpendHelp />}
        title={AUTOMATION_WORDS.maySpend}
      >
        <SettingsLines>
          <MaySpendRows limits={limits} />
        </SettingsLines>
      </Section>
    </>
  );
}

function RunsOnHelp(): ReactNode {
  return (
    <SectionHelp
      about={AUTOMATION_WORDS.runsOn}
      more={{ label: "Subscriptions, keys and models", href: PROJECT_DOCS.models }}
      words={[
        {
          name: AUTOMATION_WORDS.runsOn,
          line: "The model every automated Mate of the organization runs, and the API key that pays for it.",
        },
      ]}
    />
  );
}

function MaySpendHelp(): ReactNode {
  return (
    <SectionHelp
      about={AUTOMATION_WORDS.maySpend}
      words={[
        {
          name: AUTOMATION_WORDS.maySpend,
          line: "What stops one task, and the organization's month.",
        },
      ]}
    />
  );
}
