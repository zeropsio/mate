import { Link, useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { SettingsFrame, SettingsSectionRow } from "~/components/settings/SettingsFrame";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { List } from "~/components/ui/list";
import { SectionHeader } from "~/components/ui/section";
import { useNarrowSettings } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";
import {
  agentSettingsInstanceLabel,
  mateSettingsLocation,
  type AgentSettingsTarget,
} from "../../settings/agentSettingsLocation";
import { PageTrail, usePageTrail, type Crumb } from "../system";
import {
  DEFAULT_PROJECT_SETTINGS_SECTION,
  projectSettingsSections,
  type ProjectSettingsSection,
  type SettingsAttention,
} from "./projectSettings.logic";

export function ProjectSettingsFrame({
  groupId,
  name,
  section,
  item,
  attention,
  entryNotice,
  mates,
  selectedMate,
  agentSettings,
  summary,
  children,
}: {
  readonly groupId: string;
  readonly name: string | undefined;
  readonly section: ProjectSettingsSection | undefined;
  readonly item?: string | undefined;
  readonly attention: SettingsAttention;
  readonly entryNotice?: ReactNode;
  readonly mates?: ReadonlyArray<{ readonly projectId: string; readonly name: string }> | undefined;
  readonly selectedMate?: string | undefined;
  readonly agentSettings?: AgentSettingsTarget | undefined;
  readonly summary?: Parameters<typeof projectSettingsSections>[1];
  readonly children: (section: ProjectSettingsSection) => ReactNode;
}) {
  const navigate = useNavigate();
  const narrow = useNarrowSettings();
  const projectTrail = usePageTrail({ project: { groupId, name }, here: "Settings" });
  const sections = projectSettingsSections(attention, summary);
  const activeId = section ?? (narrow ? undefined : DEFAULT_PROJECT_SETTINGS_SECTION);
  const active = sections.find(({ id }) => id === activeId);
  const sectionLocation = (search: { setup?: ProjectSettingsSection; mate?: string } = {}) =>
    ({
      hash: "",
      params: { groupId },
      search,
      to: "/group/$groupId/flow",
    }) as const;
  const agentDetailLabel =
    agentSettings?.agents === "usage"
      ? "Usage sources"
      : agentSettingsInstanceLabel(agentSettings?.instanceId);
  const mateTrail: ReadonlyArray<Crumb> =
    agentSettings === undefined || selectedMate === undefined || item === undefined
      ? []
      : [
          {
            label: item,
            onClick: () => void navigate(mateSettingsLocation(groupId, selectedMate)),
          },
          {
            label: "Agents",
            onClick:
              agentDetailLabel === undefined
                ? undefined
                : () =>
                    void navigate(
                      mateSettingsLocation(groupId, selectedMate, { agents: "providers" }),
                    ),
          },
          ...(agentDetailLabel === undefined ? [] : [{ label: agentDetailLabel }]),
        ];
  const trail: ReadonlyArray<Crumb> =
    section === undefined || active === undefined
      ? projectTrail
      : [
          ...projectTrail.filter(({ onClick }) => onClick !== undefined),
          {
            label: "Settings",
            onClick: () => {
              void navigate(sectionLocation());
            },
          },
          {
            label: active.label,
            onClick:
              item === undefined
                ? undefined
                : () => {
                    void navigate(sectionLocation({ setup: active.id }));
                  },
          },
          ...(mateTrail.length > 0 ? mateTrail : item === undefined ? [] : [{ label: item }]),
        ];
  return (
    <SettingsFrame
      actions={
        narrow ? undefined : (
          <Button
            render={<Link params={{ groupId }} to="/group/$groupId/board" />}
            size="sm"
            variant="secondary"
          >
            Back to Board
          </Button>
        )
      }
      data-zerops-surface="project-settings"
      title={
        narrow && item !== undefined
          ? undefined
          : narrow
            ? (active?.label ?? "Settings")
            : "Settings"
      }
      trail={<PageTrail trail={trail} />}
    >
      <div
        className={cn(
          "grid min-w-0 items-start gap-6",
          narrow ? "grid-cols-1" : "grid-cols-[180px_minmax(0,1fr)]",
        )}
      >
        {narrow ? (
          active === undefined ? (
            (entryNotice ?? (
              <nav aria-label="Project settings">
                <List edges render={<ul />}>
                  {sections.map(({ id, label, summary, attention }) => (
                    <SettingsSectionRow
                      attention={attention}
                      key={id}
                      render={<Link {...sectionLocation({ setup: id })} />}
                      summary={summary}
                      title={label}
                    />
                  ))}
                </List>
              </nav>
            ))
          ) : null
        ) : (
          <nav aria-label="Project settings">
            <ul className="grid gap-1">
              {sections.map(({ id, label, attention: marked }) => (
                <li className="grid min-w-0 gap-1" key={id}>
                  <Button
                    className="min-w-0 justify-start gap-1.5 whitespace-normal text-start"
                    render={
                      <Link
                        {...sectionLocation({ setup: id })}
                        aria-current={activeId === id && item === undefined ? "page" : undefined}
                      />
                    }
                    variant={activeId === id ? "secondary" : "ghost"}
                  >
                    {label}
                    {marked && <Badge aria-label="Needs attention" dot role="img" tone="warning" />}
                  </Button>
                  {id === "mates" && activeId === id && mates !== undefined && mates.length > 0 ? (
                    <ul aria-label="Project Mates" className="ms-3 grid gap-1 border-s ps-1.5">
                      {mates.map(({ projectId, name }) => (
                        <li className="min-w-0" key={projectId}>
                          <Button
                            className="w-full min-w-0 justify-start gap-1.5 text-start font-normal"
                            render={
                              <Link
                                {...mateSettingsLocation(groupId, projectId)}
                                aria-current={
                                  projectId === selectedMate && agentSettings === undefined
                                    ? "page"
                                    : undefined
                                }
                                title={name}
                              />
                            }
                            size="sm"
                            variant={projectId === selectedMate ? "secondary" : "ghost"}
                          >
                            <span className="truncate">{name}</span>
                            {attention.mateOperations?.includes(projectId) === true && (
                              <Badge aria-label="Needs attention" dot role="img" tone="warning" />
                            )}
                          </Button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ul>
          </nav>
        )}
        {active === undefined ? null : (
          <section
            aria-label={active.label}
            className="grid w-full min-w-0 max-w-[720px] grid-cols-1 gap-4"
            data-settings-section={active.id}
            key={active.id}
          >
            {narrow ? null : <SectionHeader title={active.label} />}
            {children(active.id)}
          </section>
        )}
      </div>
    </SettingsFrame>
  );
}
