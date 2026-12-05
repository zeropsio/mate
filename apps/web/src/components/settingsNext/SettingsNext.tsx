import { Link } from "@tanstack/react-router";
import { ChevronLeftIcon, ChevronRightIcon, FolderIcon } from "lucide-react";
import { Fragment, type ComponentType } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { PageHeader } from "~/components/ui/page-header";
import { Row } from "~/components/ui/row";
import { SectionHeader } from "~/components/ui/section";
import { ZeropsHostedFrame } from "~/components/zerops/landing/ZeropsHostedFrame";
import { BoardDoor } from "~/components/zerops/projectAutomation/BoardDoor";
import { cn } from "~/lib/utils";

import { AccessSection } from "./access/AccessSection";
import { AutomationSection } from "./automation/AutomationSection";
import { GeneralSection } from "./automation/GeneralSection";
import { MatesSection } from "./mates/MatesSection";
import { PeopleSection } from "./people/PeopleSection";
import { PlacesSection } from "./places/PlacesSection";
import { ValuesSection } from "./values/ValuesSection";
import {
  defaultSettingsSection,
  organizationSettingsSections,
  projectSettingsSections,
  settingsSections,
  type SettingsSectionId,
} from "./settingsNext.logic";

const sections: Record<
  SettingsSectionId,
  ComponentType<{ readonly groupId: string; readonly projectName: string | undefined }>
> = {
  places: PlacesSection,
  values: ValuesSection,
  mates: MatesSection,
  access: AccessSection,
  automation: AutomationSection,
  general: GeneralSection,
  people: PeopleSection,
};

interface SettingsNextProps {
  readonly groupId: string;
  readonly projectName: string | undefined;
  readonly organizationName: string | undefined;
  readonly setup: SettingsSectionId | undefined;
  readonly place?: string | undefined;
  readonly domain?: string | undefined;
}

export function SettingsNext({
  groupId,
  projectName,
  organizationName,
  setup,
  place,
  domain,
}: SettingsNextProps) {
  const isIndex = setup === undefined;
  const sectionId = setup ?? defaultSettingsSection;
  const Section = sections[sectionId];

  return (
    <ZeropsHostedFrame
      actions={
        <>
          <Button
            render={<Link params={{ groupId }} to="/group/$groupId/flow" />}
            size="sm"
            variant="secondary"
          >
            <FolderIcon aria-hidden="true" />
            Project
          </Button>
          <BoardDoor count={undefined} groupId={groupId} place="page" />
        </>
      }
      width="wide"
    >
      <div className="@container min-w-0" data-zerops-surface="project-settings-next">
        <div className={isIndex ? "mb-3 @2xl:sr-only" : "sr-only"}>
          <PageHeader title="Settings" />
        </div>
        <div className="flex min-w-0 items-start gap-8">
          <nav
            aria-label="Settings sections"
            className={cn(
              "w-full min-w-0 space-y-4 @2xl:w-58 @2xl:shrink-0",
              !isIndex && "hidden @2xl:block",
            )}
          >
            <SettingsSectionList
              groupId={groupId}
              heading={projectName ?? "Project"}
              ids={projectSettingsSections}
              isIndex={isIndex}
              sectionId={sectionId}
            />
            <SettingsSectionList
              groupId={groupId}
              heading={
                organizationName === undefined
                  ? "Organization"
                  : `Organization · ${organizationName}`
              }
              ids={organizationSettingsSections}
              isIndex={isIndex}
              sectionId={sectionId}
            />
          </nav>
          <section
            aria-label={settingsSections[sectionId].title}
            className={cn("min-w-0 max-w-3xl flex-1", isIndex && "hidden @2xl:block")}
          >
            {place === undefined || sectionId !== "places" ? (
              <div className="mb-4 @2xl:hidden">
                <Button
                  render={<Link params={{ groupId }} search={{}} to="/group/$groupId/settings" />}
                  size="sm"
                  variant="sidebar"
                >
                  <ChevronLeftIcon aria-hidden="true" />
                  Settings
                </Button>
              </div>
            ) : null}
            {sectionId === "places" ? (
              <PlacesSection domain={domain} groupId={groupId} place={place} />
            ) : (
              <Section groupId={groupId} key={groupId} projectName={projectName} />
            )}
          </section>
        </div>
      </div>
    </ZeropsHostedFrame>
  );
}

function SettingsSectionList({
  groupId,
  heading,
  ids,
  isIndex,
  sectionId,
}: {
  readonly groupId: string;
  readonly heading: string;
  readonly ids: ReadonlyArray<SettingsSectionId>;
  readonly isIndex: boolean;
  readonly sectionId: SettingsSectionId;
}) {
  return (
    <div className="grid min-w-0 gap-2">
      <SectionHeader size="panel" title={heading} />
      <Card className="@2xl:contents" size="rows" variant="flat">
        {ids.map((id) => {
          const picked = sectionId === id;
          const pickedOnlyBesidePane = picked && isIndex;
          return (
            <Fragment key={id}>
              {pickedOnlyBesidePane && (
                <SettingsSectionRow
                  className="@2xl:hidden"
                  groupId={groupId}
                  id={id}
                  picked={false}
                />
              )}
              <SettingsSectionRow
                className={pickedOnlyBesidePane ? "hidden @2xl:flex" : undefined}
                groupId={groupId}
                id={id}
                picked={picked}
              />
            </Fragment>
          );
        })}
      </Card>
    </div>
  );
}

function SettingsSectionRow({
  className,
  groupId,
  id,
  picked,
}: {
  readonly className: string | undefined;
  readonly groupId: string;
  readonly id: SettingsSectionId;
  readonly picked: boolean;
}) {
  const { title, line } = settingsSections[id];
  return (
    <Row
      aria-current={picked ? "page" : undefined}
      className={className}
      line={<span className="@2xl:hidden">{line}</span>}
      meta={<ChevronRightIcon aria-hidden="true" className="size-4 @2xl:hidden" />}
      picked={picked}
      pressable
      render={<Link params={{ groupId }} search={{ setup: id }} to="/group/$groupId/settings" />}
      size="sm"
      title={title}
    />
  );
}
