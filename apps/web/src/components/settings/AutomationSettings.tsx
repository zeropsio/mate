/**
 * Settings › Automation, the organization's side of it, set once for every project: its
 * Connections (GitHub, Slack, Discord), what its automated Mates run on (the model and the key that
 * pays for it), what they may spend (one task's limits, a month's budget against what is spent),
 * and the Projects that use it, each opening its own Automation page, where everything of a
 * project is set. Runs on and May spend are the same rows a project's Automation page draws
 * (`RunsOnRows`, `MaySpendRows`).
 *
 * The Owner and Admins see each part's state and its controls; anyone else sees the GitHub
 * accounts, what HQ tells them of the model and the limits, and that the rest is theirs to set.
 */
import { OPENCODE_KEY_PROVIDERS } from "@t3tools/shared/openCodeKeyProviders";
import { Link } from "@tanstack/react-router";
import { FolderIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { PageRow, PageRows, RowOpens } from "~/components/settingsNext/pageRows";
import { automationLocation } from "~/components/settingsNext/settingsNext.logic";
import { LogoTile } from "~/components/ui/logo-tile";
import { AUTOMATION_WORDS } from "~/components/zerops/automation/automationWords";
import {
  useAutomatedProjects,
  useOrgRunAdmin,
  type AutomatedProject,
} from "~/components/zerops/automation/useProjectAutomation";
import { MateFace } from "~/components/zerops/primitives";

import { useOrgTaskSource } from "~/zerops/useTaskSourceSettings";
import { useOrgRight } from "~/zerops/useHqOffers";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";

import { EmptyState } from "../ui/empty";
import { MemberModelKeyRow, OrganizationKeyView } from "./AutomatedMatesSettings";
import { type GithubReturn, type NameOf, NOBODY_NAMED } from "./automationSettings.logic";
import { GithubAppSettings } from "./GithubAppSettings";
import { DiscordMark, IntegrationRow, SlackMark } from "./IntegrationRow";
import { SettingsGroup, SettingsLines, SettingsPageContainer } from "./settingsLayout";
import { AUTOMATION_ROWS, type AutomationRow } from "./settingsSearch";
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
  const admin = useOrgRight("structure");
  const github =
    activeOrganization === null ? null : (
      <GithubAppSettings admin={admin} returned={returned} returnedApp={returnedApp} />
    );
  const limits = useOrgTaskSource("hqTaskLimits");
  const projects = <AutomatedProjects />;
  return admin && github !== null ? (
    <AdminAutomation github={github} limits={limits} projects={projects} />
  ) : (
    <AutomationPageView admin={null} github={github} limits={limits} projects={projects} />
  );
}

function AdminAutomation({
  github,
  limits,
  projects,
}: {
  readonly github: ReactNode;
  readonly limits: LimitControls;
  readonly projects: ReactNode;
}) {
  const slack = useOrgTaskSource("hqSlack");
  const discord = useOrgTaskSource("hqDiscord");
  return (
    <AutomationPageView
      admin={{ ...useOrgRunAdmin(true), slack, discord }}
      github={github}
      limits={limits}
      projects={projects}
    />
  );
}

type SlackProps = ComponentProps<typeof SlackSettingsView>;
type LimitControls = ComponentProps<typeof TaskLimitsView>["controls"];

/** What the Owner or an Admin sets of what automated Mates run on: the key, and who set it. */
export interface OrgRunAdmin {
  readonly key: Pick<
    ComponentProps<typeof OrganizationKeyView>,
    "read" | "onSet" | "onRemove" | "onAgain"
  >;
  readonly nameOf?: NameOf;
  /** A part's press opened from the start: the flow's. */
  readonly opened?: "slack" | "discord" | "model" | undefined;
}

/** What the Owner or an Admin sets: every part's read and its writes. */
export interface AutomationAdminParts extends OrgRunAdmin {
  readonly slack: SlackProps["controls"];
  /** Slack's manifest and its bot's channels where the flow hands them; else read as they show. */
  readonly slackManifest?: SlackProps["manifest"];
  readonly slackChannels?: SlackProps["channels"];
  readonly discord: ComponentProps<typeof DiscordSettingsView>["controls"];
}

/**
 * What the organization's automated Mates run on: the model, and the key that pays for it. An
 * Owner or Admin changes both here; anyone else reads the model HQ tells them, and whose the key is.
 */
export function RunsOnRows({
  admin,
  limits,
  keyStops = false,
}: {
  /** `null` for anyone but the Owner or an Admin. */
  readonly admin: OrgRunAdmin | null;
  /** No key is what stops the automated Mates here: its row says so, *Add key* the one way on. */
  readonly keyStops?: boolean;
  /** The limits record, which names the model. */
  readonly limits: LimitControls;
}) {
  return (
    <>
      <AutomatedModelView controls={limits} defaultOpen={admin?.opened === "model"} />
      {admin === null ? (
        <MemberModelKeyRow />
      ) : NEBIUS === undefined ? null : (
        <OrganizationKeyView
          nameOf={admin.nameOf ?? NOBODY_NAMED}
          onAgain={admin.key.onAgain}
          onRemove={admin.key.onRemove}
          onSet={admin.key.onSet}
          provider={NEBIUS}
          read={admin.key.read}
          stops={keyStops}
        />
      )}
    </>
  );
}

/**
 * What the organization's automated Mates may spend: one task's limits and the month's budget. A
 * member reads the minutes and whether the month is spent, never an amount.
 */
export function MaySpendRows({ limits }: { readonly limits: LimitControls }) {
  return (
    <>
      <TaskLimitsView controls={limits} />
      <MonthlyBudgetView controls={limits} />
    </>
  );
}

/**
 * The page: Connections, Runs on, May spend, each a card of rows, then the projects that use it.
 * `admin` is `null` for a member, who sees each row with whose it is to set.
 */
export function AutomationPageView({
  github,
  admin,
  limits,
  projects,
}: {
  /** GitHub's rows (`GithubAppView`); `null` while no organization is chosen. */
  readonly github: ReactNode;
  readonly admin: AutomationAdminParts | null;
  /** The limits record: the model, one task's limits and the month's budget. */
  readonly limits: LimitControls;
  /** The projects that use it (`AutomatedProjectsView`). */
  readonly projects: ReactNode;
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
      <SettingsGroup title={ORG_AUTOMATION_WORDS.connections}>
        {github}
        {admin === null ? (
          <>
            <WithheldRow mark={<SlackMark />} setting={AUTOMATION_ROWS.slack} />
            <WithheldRow mark={<DiscordMark />} setting={AUTOMATION_ROWS.discord} />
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
      <SettingsGroup title={AUTOMATION_WORDS.runsOn}>
        <RunsOnRows admin={admin} limits={limits} />
      </SettingsGroup>
      <SettingsGroup title={AUTOMATION_WORDS.maySpend}>
        <MaySpendRows limits={limits} />
      </SettingsGroup>
      {projects}
    </SettingsPageContainer>
  );
}

const ORG_AUTOMATION_WORDS = { connections: "Connections", projects: "Projects" } as const;

/** A part HQ shows its Owner and Admins alone, as a member sees it: whose it is to set. */
function WithheldRow({
  mark,
  setting,
}: {
  readonly mark: ReactNode;
  readonly setting: AutomationRow;
}) {
  return (
    <IntegrationRow
      line={ADMINS_ONLY}
      mark={mark}
      open={false}
      state={{ kind: "none" }}
      setting={setting}
    />
  );
}

/** The projects that use Automation, as the account's lists name them. */
function AutomatedProjects() {
  return <AutomatedProjectsView projects={useAutomatedProjects()} />;
}

/**
 * The projects that use Automation: each with an automated Mate or a source HQ names, its name,
 * its automated Mates' faces, opening its Automation page. Nothing while none does.
 */
export function AutomatedProjectsView({
  projects,
}: {
  /** `undefined` while HQ's navigation is unread. */
  readonly projects: ReadonlyArray<AutomatedProject> | undefined;
}) {
  if (projects === undefined || projects.length === 0) return null;
  return (
    <SettingsGroup bare title={ORG_AUTOMATION_WORDS.projects}>
      <PageRows aria-label={ORG_AUTOMATION_WORDS.projects}>
        {projects.map((project) => (
          <PageRow
            end={
              <>
                <span className="flex items-center -space-x-1">
                  {project.faces.slice(0, PROJECT_FACES).map((face) => (
                    <MateFace
                      key={face.projectId}
                      shape={face.shape}
                      size={20}
                      state="idle"
                      tint={face.tint}
                    />
                  ))}
                </span>
                <RowOpens />
              </>
            }
            key={project.groupId}
            lead={
              <LogoTile>
                <FolderIcon />
              </LogoTile>
            }
            render={<Link {...automationLocation(project.groupId)} />}
            title={project.name}
          />
        ))}
      </PageRows>
    </SettingsGroup>
  );
}

/** How many of a project's automated Mates its row shows. */
const PROJECT_FACES = 5;
