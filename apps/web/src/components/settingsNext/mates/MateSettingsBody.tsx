import { ChevronDownIcon } from "lucide-react";
import { useState, type ReactElement, type ReactNode } from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "~/components/ui/collapsible";
import { Loading } from "~/components/ui/loading";
import { Row } from "~/components/ui/row";
import { Text } from "~/components/ui/text";

import { SettingsPlatformLink } from "../SettingsPlatformLink";
import type { MateSubPage } from "../settingsNext.logic";
import type { MateServices } from "./mateSettingsBody.logic";
import { MateSettingRow, MateSettingsSection } from "./MatesView";

/** A Mate's pages below its own, as their rows and trails name them. */
export const MATE_SUB_PAGE_TITLES = {
  persona: "Persona",
  tools: "Tools",
  addresses: "Addresses",
  vault: "Vault",
} as const satisfies Record<MateSubPage, string>;
export type MateConfigurationPanel = "persona" | "tools";

export function MateSettingsBody({
  agents,
  howItWorks,
  workspace,
}: {
  /** The Agents section, whole: its head shares a row with How it works at a wide body. */
  readonly agents: ReactNode;
  readonly howItWorks?: ReactNode;
  readonly workspace?: ReactNode;
}) {
  return (
    <div className="min-w-0 @container" data-mate-settings-body>
      <div className="grid min-w-0 items-start gap-8 @2xl:grid-cols-2 @2xl:gap-x-6">
        {agents}
        {(howItWorks || workspace) && (
          <div className="grid min-w-0 content-start gap-8">
            {howItWorks}
            {workspace}
          </div>
        )}
      </div>
    </div>
  );
}

function nameList(names: ReadonlyArray<string>, limit: number, empty: string): string {
  if (names.length === 0) return empty;
  if (names.length <= limit) return names.join(", ");
  return `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`;
}

export function MateHowItWorks({
  persona,
  tools,
  connected,
  open,
}: {
  readonly persona: string | null | undefined;
  readonly tools: ReadonlyArray<string> | "failed" | undefined;
  readonly connected: boolean;
  /** The link to the page, which a Mate not connected has none of. */
  readonly open: (page: MateConfigurationPanel) => ReactElement;
}) {
  const notRead = (label: string) =>
    connected ? <Loading shape="line" label={label} /> : "Not read";
  const lines = {
    persona: persona === undefined ? notRead("Reading persona") : (persona ?? "No persona"),
    tools:
      tools === undefined ? (
        notRead("Reading tools")
      ) : tools === "failed" ? (
        <Badge dot tone="danger">
          Couldn’t read the tools
        </Badge>
      ) : (
        nameList(tools, 4, "None added")
      ),
  };
  return (
    <MateSettingsSection title="How it works">
      {(["persona", "tools"] as const).map((id) => (
        <MateSettingRow
          key={id}
          title={MATE_SUB_PAGE_TITLES[id]}
          line={lines[id]}
          render={connected ? open(id) : undefined}
        />
      ))}
    </MateSettingsSection>
  );
}

export function MateWorkspace({
  name,
  platformUrl,
  addresses,
  vault,
  services,
  again,
  access,
}: {
  readonly name: string;
  readonly platformUrl?: string | undefined;
  readonly addresses?: ReactNode;
  readonly vault?: ReactNode;
  readonly services: MateServices;
  readonly again: () => void;
  /** The stage and production access line. */
  readonly access?: ReactNode;
}) {
  return (
    <MateSettingsSection
      title="Workspace"
      line={`${name}’s own Zerops project, where its Draft and Preview run`}
      action={platformUrl === undefined ? undefined : <SettingsPlatformLink href={platformUrl} />}
    >
      {addresses}
      {vault}
      <MateServicesRow reading={services} again={again} />
      {access !== undefined && <MateSettingRow title="Stage and production access" line={access} />}
    </MateSettingsSection>
  );
}

function MateServicesRow({
  reading,
  again,
}: {
  readonly reading: MateServices;
  readonly again: () => void;
}) {
  const [open, setOpen] = useState(false);
  const rows = reading.kind === "ready" || reading.kind === "failed" ? reading.rows : [];
  const canFold = reading.kind === "ready" && rows.length > 0;
  const failed = reading.kind === "failed";
  const expanded = open && (canFold || (failed && rows.length > 0));
  let line: ReactNode;
  switch (reading.kind) {
    case "reading":
      line = <Loading shape="line" label="Reading services" />;
      break;
    case "unavailable":
      line = reading.names === undefined ? "Not read" : nameList(reading.names, 5, "No services");
      break;
    case "failed":
      line = (
        <Badge dot tone="danger" role="status">
          Couldn’t read the services
        </Badge>
      );
      break;
    case "ready": {
      const trouble = rows.flatMap(({ name, notice }) =>
        notice === undefined || notice.tone === "neutral" ? [] : [{ name, ...notice }],
      );
      line = expanded ? undefined : trouble.length > 0 ? (
        <Badge dot tone={trouble.some(({ tone }) => tone === "danger") ? "danger" : "warning"}>
          {trouble.map(({ name, word }) => `${name}: ${word}`).join(" · ")}
        </Badge>
      ) : (
        nameList(
          rows.map(({ name }) => name),
          5,
          "No services",
        )
      );
      break;
    }
  }
  return (
    <Collapsible open={expanded} onOpenChange={setOpen}>
      <Row
        holdLine
        size="sm"
        title={<Text variant="heading">Services</Text>}
        line={line}
        controlStays
        control={
          failed ? (
            <Button onClick={again} size="sm" variant="secondary">
              Try again
            </Button>
          ) : canFold ? (
            <ChevronDownIcon
              aria-hidden="true"
              className="size-4 text-muted-foreground in-data-panel-open:rotate-180"
            />
          ) : undefined
        }
        {...(canFold && {
          render: <CollapsibleTrigger data-mate-services-toggle />,
          pressable: true,
        })}
      />
      <CollapsiblePanel>
        <div data-mate-services-list className={failed ? "ps-3 opacity-60" : "ps-3"}>
          {rows.map(({ id, name, type, notice, href }) => {
            const slots = {
              title: (
                <>
                  {name}
                  {type && (
                    <Text variant="meta" className="ms-1.5">
                      {type}
                    </Text>
                  )}
                </>
              ),
              meta: notice && (
                <Badge dot tone={notice.tone} hollow={notice.tone === "neutral"}>
                  {notice.word}
                </Badge>
              ),
            };
            return href === undefined ? (
              <Row key={id} {...slots} size="sm" />
            ) : (
              <Row key={id} {...slots} size="sm" externalHref={href} />
            );
          })}
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}
