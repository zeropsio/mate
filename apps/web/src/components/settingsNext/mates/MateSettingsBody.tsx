import type { ReactElement, ReactNode } from "react";

import { Badge } from "~/components/ui/badge";
import { Loading } from "~/components/ui/loading";

import type { MateSubPage } from "../settingsNext.logic";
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

/**
 * What the Mate keeps of its own Zerops project: its Vault, where it runs, which is its block in
 * Places › Dev with its computer, Draft and Preview (`DevMateLink`), and its Stage and Production
 * access.
 */
export function MateWorkspace({
  vault,
  runs,
  access,
}: {
  readonly vault?: ReactNode;
  readonly runs: ReactElement;
  /** The stage and production access line. */
  readonly access?: ReactNode;
}) {
  return (
    <MateSettingsSection title="Workspace">
      {vault}
      <MateSettingRow
        title="Where it runs"
        line="Its computer, Draft and Preview · Places › Dev"
        render={runs}
      />
      {access !== undefined && <MateSettingRow title="Stage and production access" line={access} />}
    </MateSettingsSection>
  );
}
