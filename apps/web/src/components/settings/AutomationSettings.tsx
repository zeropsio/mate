/**
 * Settings › Automation: what the organization's automated Mates run on, set once for every
 * project, in three questions — where their tasks come from (GitHub, Slack, Discord), what works on
 * them (the model and the key that pays for it), and what it may spend (one task's limits, a
 * month's budget against what is spent). Which sources feed a project's automated Mates is set on
 * that project's page.
 *
 * The Owner and Admins see each part's state and its controls; anyone else sees the GitHub
 * accounts, and that the rest is theirs to set.
 */
import { OPENCODE_KEY_PROVIDERS } from "@t3tools/shared/openCodeKeyProviders";
import { roleAtLeast } from "@t3tools/shared/zeropsRoles";
import { CpuIcon, TimerIcon, WalletIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { useOrgAiKeys } from "~/zerops/useAutomationSettings";
import { useOrgTaskSource } from "~/zerops/useTaskSourceSettings";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";

import { EmptyState } from "../ui/empty";
import { MemberModelKeyRow, OrganizationKeyView } from "./AutomatedMatesSettings";
import { type GithubReturn, type NameOf, NOBODY_NAMED } from "./automationSettings.logic";
import { GithubAppSettings } from "./GithubAppSettings";
import { DiscordMark, IntegrationRow, SlackMark } from "./IntegrationRow";
import { SettingsGroup, SettingsLines, SettingsPageContainer } from "./settingsLayout";
import {
  AutomatedModelView,
  DiscordSettingsView,
  MonthlyBudgetView,
  SlackSettingsView,
  TaskLimitsView,
} from "./TaskSourcesSettings";

const NEBIUS = OPENCODE_KEY_PROVIDERS.find((provider) => provider.id === "nebius");
const ADMINS_ONLY = "Only the organization's Owner and Admins see and change this.";

export function AutomationSettings({
  returned = null,
  returnedApp = null,
}: {
  /** How GitHub brought the person back here, if it did. */
  readonly returned?: GithubReturn;
  /** The app whose install trip brought the person back, if one did. */
  readonly returnedApp?: number | null;
}) {
  const { activeOrganization } = useZeropsSession();
  const admin = roleAtLeast(activeOrganization?.roleCode, "ADMIN");
  const github =
    activeOrganization === null ? null : (
      <GithubAppSettings admin={admin} returned={returned} returnedApp={returnedApp} />
    );
  return admin && github !== null ? (
    <AdminAutomation github={github} />
  ) : (
    <AutomationPageView admin={null} github={github} />
  );
}

function AdminAutomation({ github }: { readonly github: ReactNode }) {
  const { read, setKey, removeKey, again } = useOrgAiKeys(true);
  const { activeOrganization } = useZeropsSession();
  const nameOf = useHqPersonNames(activeOrganization?.id);
  const slack = useOrgTaskSource("hqSlack");
  const discord = useOrgTaskSource("hqDiscord");
  const limits = useOrgTaskSource("hqTaskLimits");
  return (
    <AutomationPageView
      admin={{
        key: { read, onSet: setKey, onRemove: removeKey, onAgain: again },
        slack,
        discord,
        limits,
        nameOf,
      }}
      github={github}
    />
  );
}

type SlackProps = ComponentProps<typeof SlackSettingsView>;

/** What the Owner or an Admin sets: every part's read and its writes. */
export interface AutomationAdminParts {
  readonly key: Pick<
    ComponentProps<typeof OrganizationKeyView>,
    "read" | "onSet" | "onRemove" | "onAgain"
  >;
  readonly slack: SlackProps["controls"];
  /** Slack's manifest and its bot's channels where the flow hands them; else read as they show. */
  readonly slackManifest?: SlackProps["manifest"];
  readonly slackChannels?: SlackProps["channels"];
  readonly discord: ComponentProps<typeof DiscordSettingsView>["controls"];
  /** The limits record: the model, one task's limits and the month's budget. */
  readonly limits: ComponentProps<typeof TaskLimitsView>["controls"];
  readonly nameOf?: NameOf;
  /** A part's press opened from the start: the flow's. */
  readonly opened?: "slack" | "discord" | "model" | undefined;
}

/**
 * The page: the three questions, each a card of rows. `admin` is `null` for a member, who sees
 * each row with whose it is to set.
 */
export function AutomationPageView({
  github,
  admin,
}: {
  /** GitHub's rows (`GithubAppView`); `null` while no organization is chosen. */
  readonly github: ReactNode;
  readonly admin: AutomationAdminParts | null;
}) {
  if (github === null)
    return (
      <SettingsPageContainer>
        <SettingsLines>
          <EmptyState size="row">Choose an organization to set up automated Mates.</EmptyState>
        </SettingsLines>
      </SettingsPageContainer>
    );
  const nameOf = admin?.nameOf ?? NOBODY_NAMED;
  return (
    <SettingsPageContainer>
      <SettingsGroup title="Where tasks come from">
        {github}
        {admin === null ? (
          <>
            <WithheldRow mark={<SlackMark />} name="Slack" surface="settings-slack" />
            <WithheldRow mark={<DiscordMark />} name="Discord" surface="settings-discord" />
          </>
        ) : (
          <>
            <SlackSettingsView
              controls={admin.slack}
              defaultOpen={admin.opened === "slack"}
              nameOf={nameOf}
              {...(admin.slackManifest === undefined ? {} : { manifest: admin.slackManifest })}
              {...(admin.slackChannels === undefined ? {} : { channels: admin.slackChannels })}
            />
            <DiscordSettingsView
              controls={admin.discord}
              defaultOpen={admin.opened === "discord"}
              nameOf={nameOf}
            />
          </>
        )}
      </SettingsGroup>
      <SettingsGroup title="What works on them">
        {admin === null ? (
          <>
            <WithheldRow mark={<CpuIcon />} name="Model" surface="settings-automated-model" />
            <MemberModelKeyRow />
          </>
        ) : (
          <>
            <AutomatedModelView controls={admin.limits} defaultOpen={admin.opened === "model"} />
            {NEBIUS === undefined ? null : (
              <OrganizationKeyView
                nameOf={nameOf}
                onAgain={admin.key.onAgain}
                onRemove={admin.key.onRemove}
                onSet={admin.key.onSet}
                provider={NEBIUS}
                read={admin.key.read}
              />
            )}
          </>
        )}
      </SettingsGroup>
      <SettingsGroup title="How much it may spend">
        {admin === null ? (
          <>
            <WithheldRow
              mark={<TimerIcon />}
              name="One task stops after"
              surface="settings-task-limits"
            />
            <WithheldRow mark={<WalletIcon />} name="A month" surface="settings-monthly-budget" />
          </>
        ) : (
          <>
            <TaskLimitsView controls={admin.limits} />
            <MonthlyBudgetView controls={admin.limits} />
          </>
        )}
      </SettingsGroup>
    </SettingsPageContainer>
  );
}

/** A part HQ shows its Owner and Admins alone, as a member sees it: whose it is to set. */
function WithheldRow({
  mark,
  name,
  surface,
}: {
  readonly mark: ReactNode;
  readonly name: string;
  readonly surface: string;
}) {
  return (
    <IntegrationRow
      line={ADMINS_ONLY}
      mark={mark}
      name={name}
      open={false}
      state={{ kind: "none" }}
      surface={surface}
    />
  );
}
